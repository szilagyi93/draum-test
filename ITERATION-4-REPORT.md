# Iteration 4 — Embodied AI and interactive NPCs: report

Goal: turn the five plasma wanderers of the iteration-3 neighbourhood into **embodied agents** —
persistent identities that perceive the real world, decide for themselves, converse with the player
through a local Qwen4 model, and **physically** go where asked (indoors, up stairs, onto roofs, to
charging posts), refusing or failing honestly when they cannot.

Baseline preserved at `/home/gergo/projects/draum-test.baseline-iter3/` (full copy of iteration-3).
The original Neon District project was inspected **read-only**; nothing in it, in the shared Draum/Skap
install, or in the gameplay database was modified. Basalt was not restarted.

---

## 1. Architecture — eight layers, kept apart

The LLM never touches the scene. It proposes; the game validates and executes.

| # | Layer | Where | What it does |
|---|-------|-------|--------------|
| 1 | Physical embodiment | `scripts/npc.js` (CharacterBody3D + plasma mesh/light) | moves with real physics (`moveAndSlide`), collides with the world |
| 2 | Environmental perception | `scripts/ai/perception.js` + `locations.js` | compact observations of **real** state only |
| 3 | Internal state | `scripts/ai/memory.js` + needs on the NPC | bounded short-term memory, energy/stress/social/curiosity |
| 4 | Utility decisions | `scripts/ai/utility.js` | deterministic routine autonomy — **no LLM** |
| 5 | LLM reasoning | `scripts/ai/prompt.js` + `brain.js` queue + `llm-client.js` | conversation, intent interpretation, unusual situations |
| 6 | Action validation | `scripts/ai/llm-contract.js` + `actions.js` | structural + semantic validation against live state |
| 7 | Physical execution | `scripts/ai/navigator.js` + nav-graph + the NPC | walks the route; reports success only on real arrival |
| 8 | Feedback / observability | `scripts/ai/observatory.js` + `observatory-ui.js` + visuals | event timeline, per-NPC state, state-driven visuals |

Shared systems live on one **Brain** node (`scripts/brain.js`): the LLM client, the bounded inference
queue and the Observatory event log. Every NPC, the dialogue UI and the Observatory reach them through
`tree.find('Brain')`, so the district has **one** inference pipeline (one generation at a time, player
requests first) and **one** timeline.

## 2. Reused from Neon District (patterns, not code — it is TypeScript/Godot; this is plain JS/Draum)

- **LLM contract boundary** (`src/ai/LlmContract.ts` → `scripts/ai/llm-contract.js`): the model emits a
  structured proposal validated before anything executes; JSON extraction with fenced-block handling and
  truncated-JSON repair; speech salvage when a token limit cuts the output. Reshaped to this project's
  schema (`speech / intent / accepted / actions[] / reason / memory`).
- **Observatory evidence discipline** (`src/observatory/types.ts`): every event carries a *source*
  (`observation / statement_player / statement_npc / belief / plan / execution / failure`) so a statement
  is never recorded as an executed action and a plan never as a completion. Hidden CoT is never stored.
- **Identity shape** (`src/identity/NpcIdentity.ts`): personality traits, communication style, goals,
  values, fears, background — adapted to five hand-written citizens.
- **Request evaluation** (`src/ai/NpcCommands.ts`): the idea that every player request is judged against
  personality/needs/circumstances and refusals carry an in-character reason. Here the *model* makes that
  judgement (it has the personality); the game only validates feasibility.
- **Hierarchical navigation** (`src/nav/CityNavigator.ts` + `PathFinder.ts`): the concept of routing
  across levels via explicit transitions (stairs/ramps) with A* within a level. Re-implemented as a
  3D semantic waypoint graph because Draum has no tile grid or navmesh.
- **Fault-tolerant backend client** (`src/net/BackendClient.ts`): the game stays playable when the backend
  is down; failures surface as typed results, never thrown into the sim.

## 3. Newly implemented

- `proxy/llm-proxy.mjs` (in `.tools/`): project-local OpenAI-compatible bridge to Basalt (Node built-ins
  only, no npm deps, no shared-install changes). Streams Basalt SSE, **strips `reasoning_content`** at the
  boundary, health endpoint, model discovery, cancellation, timeouts.
- `scripts/ai/*`: config, llm-contract, npc-profiles, locations, nav-graph, navigator, perception, memory,
  utility, prompt, mock-llm, llm-client, inference-queue, observatory.
- `scripts/brain.js`, `scripts/dialogue-ui.js`, `scripts/observatory-ui.js`, `scripts/charging-station.js`,
  rewritten `scripts/npc.js`.
- `.tools/llm-integration-test.mjs`: real-model scenario harness (below).

## 4. NPC profiles (`scripts/ai/npc-profiles.js`)

Five distinguishable citizens; roles are starting points, not dialogue scripts. Colours match the
iteration-3 plasma visuals (two shifted so the five read distinctly).

| id | name | node | role | colour | personality in one line |
|----|------|------|------|--------|--------------------------|
| vireo | Vireo | NPCCafe | Charge Café barista | cyan `#19e3ff` | warm, proud of the café, busy on shift, patient |
| marlow | Marlow | NPCEast | FAB-7 workshop technician | orange `#ffb347` | gruff, terse, absorbed in work, short with interruptions |
| ash | Ash | NPCGarden | urban resident | green `#54ff9e` | laid-back, curious, knows the streets, happy to show things |
| sable | Sable | NPCWest | security-oriented citizen (retired beat officer) | violet `#7a5cff` | watchful, cautious, values order, asks your business |
| quill | Quill | NPCMarket | curious visitor from up-core | magenta `#ff4fd8` | enthusiastic, asks everything, unsure often, eager to follow |

Each carries personality traits, preferences, background, communication style, goals, knowledge topics,
initial needs and behaviour flags (shift hours, follow willingness, refusal tendency). They disagree,
refuse, ask questions and admit uncertainty in distinctly different ways (see transcripts H, C, E, G).

## 5. Environmental perception schema (`scripts/ai/perception.js`)

`buildObservation(input)` assembles **only** gathered state — an NPC can never claim to see something that
is not here. Output (compact, ~15 lines) distinguishes observed facts from beliefs (beliefs come from
memory/personality in the prompt, labelled separately):

```
self { id, name, pos[x,y,z], location, locationName, indoor }
time 'night'|'day', hour
activity, goal
needs { energy, stress, social, curiosity }        // 0..1
nearbyNpcs [ { id, name, distance, direction } ]   // within 14 m
player { distance, direction, nearby, inSight } | null
nearbyPlaces [ { id, name, distance } ]            // within 16 m
destinations [ locationId... ]                     // accessible places
obstacles [ string ]                               // recently bumped
outcomes [ string ]                                // recent action results
```

The **semantic location registry** (`locations.js`, 18 places) maps names to real scene coordinates +
accessibility + a nav node: Charge Café entrance/interior/counter/rooftop, Helix Tower entrance/rooftop,
Workshop entrance/interior/rooftop, clinic, noodle bar, market, public garden, west/east street, central
intersection, two charging posts. `resolveLocation(text)` fuzzy-maps free text ("the cafe roof") to a real
id — the only place free text becomes a place; the model still chooses whether to act.

## 6. LLM integration

- **Proxy** (`.tools/llm-proxy.mjs`): `GET /health` (probes Basalt, discovers the model from `/v1/models`
  — never hardcoded), `POST /chat` (forwards to Basalt `stream:true`, relays simplified SSE, **drops
  `reasoning_content`**, aborts upstream on client disconnect/timeout). Configurable via env
  (`LLM_PROXY_PORT/BASALT/MODEL/MAX_TOKENS/TIMEOUT_MS`).
- **Client** (`scripts/ai/llm-client.js`): talks to the proxy over **XMLHttpRequest**, not fetch — the
  Draum harness patches `fetch` (buffers the whole body + a 10 s watchdog), which would kill token
  streaming; XHR is untouched, runs on real time, streams via `onprogress`. Cancellation = `xhr.abort()`.
  Health monitoring sets the provider name (`basalt` / `mock` / `unavailable`).
- **Inference queue** (`scripts/ai/inference-queue.js`): bounded (`queueMax`), **one active generation**,
  player requests preempt background, per-NPC background cooldowns, stale/superseded requests cancelled,
  stats. The sim never blocks: `submit()` returns immediately, `pump()` starts the next when free.
- **Contract** (`llm-contract.js`): validates the proposal envelope; optional metadata (`accepted`,
  `reason`) is coerced rather than rejected so a slightly malformed field never discards a good reply.

**Provider is always shown** (dialogue header badge + Observatory): `LLM: <model>` / `LLM: MOCK (test)` /
`LLM: offline`. A mock is never presented as the real model.

## 7. Action registry and validation (`scripts/ai/actions.js`)

15 actions: `speak, wait, look_at, move_to, approach_player, approach_npc, follow_player, stop_following,
enter_building, exit_building, use_stairs, go_to_rooftop, use_charging_station, rest, resume_activity`.

Two validation layers: `validateShape` (known type, params typed/bounded) and `validateSemantics` (live
state: target resolves to a real **accessible, reachable** place via the nav graph; the NPC can do it now;
no conflict; within bounds). Conflicting actions are rejected. An action is reported successful **only when
it physically completes** (arrival / charge finished), never on a timer or because the model asked.

## 8. Navigation (`scripts/ai/nav-graph.js` + `navigator.js`)

Draum has no navmesh, so: a **semantic waypoint graph** (58 nodes, 65 edges) traced from the scene geometry
and the routes the existing playtests already prove walkable — street spine, sidewalks, doors, interiors,
stair/ramp transitions, rooftops, charging posts — with A* over it. Indoor↔outdoor and floor↔floor routes
work in both directions (stairs/ramps are edges).

The **navigator** is pure: it turns a route into a desired horizontal velocity the NPC applies with
`moveAndSlide` (collisions, slopes, floors respected — no teleporting). **Arrival is physical, never a
waypoint identity**: snapping start and goal to the same waypoint does *not* mean arrival; arrival is
decided by real horizontal distance to the destination **and** a vertical tolerance (so a body on the
street never "arrives" at a rooftop node above it). When the waypoint route ends the NPC walks the
remaining leg straight to the destination. Stuck is detected from lack of progress → one repath → give up
(honestly reported). Verified: street, café interior through the door, café rooftop over the west stairs.

## 9. Autonomy and utility (`scripts/ai/utility.js`)

Needs drift on a fixed clock (energy, social, curiosity, stress). Every staggered decision tick the brain
scores candidates (idle-wander, rest, charge, work, explore, socialize) against needs + personality +
distance; **idle-wander is the strong default** so healthy citizens keep to their beat. Routine navigation,
scheduling, obstacle avoidance and need management are **rule-based — no LLM**. Active player commitments
hold unless a need turns critical. The LLM is reserved for conversation, intent and unusual situations
(rare background reflection, long cooldown, low priority).

## 10. Short-term memory (`scripts/ai/memory.js`)

Per-NPC bounded ring buffers: recent conversation (10 turns), active commitments, recent action outcomes
(6), notable observations (6). `toContext()` feeds the prompt. **Isolated by identity** (one instance per
NPC — a test asserts one citizen's conversation never leaks into another's). A follow commitment survives
closing the panel until completed/cancelled. Full PostgreSQL/vector/RAG persistence is deferred.

## 11. Observatory (`scripts/ai/observatory.js` + `observatory-ui.js`, key **O**)

Per-NPC: identity, position, location, personality, needs bars, goal, activity, mode, nav target,
commitment, recent observations, provider, model, inference latency, last validated action + outcome,
pending queue. Plus a chronological timeline distinguishing system / conversation / llm-proposal /
decision / movement / action events with source + outcome. It shows concise decision summaries and
observable evidence — never hidden CoT.

## 12. Real LLM interaction transcripts (scenarios A–H)

`.tools/llm-integration-test.mjs` drives the **actual local Qwen4-35B-A3B** (via the proxy) through the
game's own pure modules and validates the proposals. Full transcript: `.draum/iteration-4/llm-integration-transcript.txt`.
**9/9 scenarios passed.** Excerpts (real model output):

- **A identity** (Vireo): *"Vireo, friend — I've poured behind that counter since the café first opened…
  Tonight I'm on shift, keeping the lights on and the kettle warm."* → intent `inform`, no action.
- **B recharge knowledge** (Ash): points at the East Charging Post, offers to walk over.
- **C movement** (Sable): *"Sure, I can walk over — but before I do, what's your business there?"* →
  `enter_building charge_cafe_entrance` (VALID, reachable) — asks first, in character.
- **D1 follow** (Quill): agrees, `follow_player`. **D2 stop**: `stop_following` (game safely validates
  "not following" if already stopped).
- **E vertical** (Sable): agrees to the rooftop (valid navigation proposal).
- **F charge** (Marlow): *"Fine. East post, right here. Don't stand on my cable."* → `use_charging_station` (VALID).
- **G impossible** (Ash, "fly to the moon"): *refuses* — *"no wings on me, only boots"* — **no fabricated success**.
- **H personality refusal** (Marlow, ordered by a stranger): *"Press's mid-cycle… I don't take orders off
  people I can't name."* → `refuse`, in character.

Hard failures are only: invalid proposal, CoT leak, structurally-invalid action, or fabricated success on
an impossible request. Relevance is logged as an observation (the model is nondeterministic and may refuse).

## 13. Evidence of physical action completion

Headless playtests (mock decisions, **real physics**) prove the proposals become real movement:
street navigation, café interior through the door, café rooftop over the west stairs, follow + stop,
charge-at-post (post shows occupied, energy rises), charge completes and releases, interrupting charge
releases the post. The charging state machine enforces invariants verified by observed traces: charging
requires proximity; autonomy never overwrites an active charge; leaving/completing/interrupting releases
the post; mode/activity/commitment stay consistent.

## 14. Screenshots (`.draum/iteration-4/`)

`verify-street.png` (city + HUD), `verify-npc-label.png` (a citizen close up), `dialogue-panel.png`
(conversation open: name, role, honest `LLM: MOCK (test)` badge, log, input/Send/Cancel),
`observatory.png` (per-NPC state + timeline).

## 15. Regression test results

`draum check`: **ok**, `repeatable: yes`. `draum playtest`: **38 passed** — the 15 iteration-3 tests
unchanged (street/jump, mouse-look, wheel, café entry/exit, café roof, workshop ramp, tower roof, crates,
NPC wandering, day/night, counter/furniture/roof-down/camera/quality) **plus 23 new AI tests** (selection,
panel, input focus/gating, streaming-as-speech, cancellation, valid/invalid/unknown action handling,
identity isolation, commitment memory, queue preemption, background cooldown, honest backend-unavailable,
Observatory, street/café/rooftop navigation, follow+stop, charge+occupy+complete+interrupt, refusal,
focus hint). Mocked responses are labelled `mock` everywhere and never presented as real.

## 16. Real Basalt integration results

`.tools/llm-integration-test.mjs`: **9/9** scenarios against the live model (transcript above). The
in-game real-LLM path runs in **live mode** (`draum dev` + proxy). Headless runs are network-isolated by
Draum ("headless runs reach only the game folder"), so headless uses the mock provider; the proxy↔Basalt
path and the game's pure modules are what the integration test exercises with the real model.

## 17. Inference latency (measured, real model)

First visible token **2.0–6.0 s** (this is a reasoning model: it thinks before speaking), total
**3.4–8.1 s** per reply, Basalt prompt ~1.0–2.0 s warm, decode **50–81 tok/s**. The queue keeps one
generation active and the sim/render loop never waits on the model (tokens stream into a queue drained on
ticks; the player can cancel).

## 18. Performance

Headless SwiftShader (no physical GPU here): street view ~1,534 draw calls / ~142k triangles, render CPU
~6–10 ms/frame; "GPU wait" ~0.6–0.9 s is software rasterisation and says nothing about hardware. Sim
~1.6–2 ms/tick with 5 agents + Brain. On the target RTX 5060 Ti the triangle load is trivial; measure real
fps with `draum dev` + the `#perf` overlay.

## 19. Known limitations / deliberate trade-offs

- **Two Draum habit warnings are intentional and left visible** (not suppressed): `xhr` (streaming needs
  XHR because the harness buffers `fetch`) and `ui-text-input` (conversation typing is not recorded). Both
  are required by the feature set; neither is hidden.
- **Headless network isolation**: the real model is unreachable in headless runs; headless uses the mock.
  Real in-game conversation requires `draum dev` + the proxy.
- **Reasoning-model latency**: 2–6 s to first token is inherent to Qwen4-35B-A3B thinking; mitigated by
  streaming + a thinking indicator + cancellation, not eliminated.
- **No projected floating name labels**: per-NPC DOM labels proved fragile (camera-identity/matrix timing
  in headless); replaced by a robust distance-driven "F · talk to <name>" focus hint + the panel name.
- Autostep/flush-geometry limits from iteration 1 still govern stair design; NPCs use the same proven routes.
- Background LLM reflection is conservative (long cooldown, low priority) to avoid spamming the model.

## 20. Remaining defects

- The model sometimes proposes a slightly ambiguous target (e.g. "charge_cafe" instead of
  "charge_cafe_rooftop"); the game resolves it safely but the NPC may walk to the entrance rather than the
  roof. Prompting could enumerate exact ids more forcefully.
- No clock in the prototype, so "on shift" is a personality proxy rather than a real hour gate.
- NPCs pass through each other and low furniture by design (collision layers), as in iteration 3.

## 21. Startup

```bash
cd /home/gergo/projects/draum-test
node .tools/llm-proxy.mjs        # terminal 1: the LLM bridge (Basalt must be up on :8080)
draum dev                        # terminal 2: play it live  -> http://127.0.0.1:3090
# headless / automated (mock provider, no proxy needed):
draum check && draum playtest
# real-model integration (proxy must be running):
node .tools/llm-integration-test.mjs
```

## 22. Controls

| Input | Action |
| --- | --- |
| WASD / arrows / stick | move (gated while a conversation panel is open) |
| Mouse (click to capture) / drag · Wheel | look · camera distance |
| Space / Shift | jump · sprint |
| **F** | talk to the nearest citizen (focus hint shows who) |
| **Enter** / **Esc** (in panel) | send message · close + cancel generation |
| **O** | NPC Observatory |
| L / Q | day-night · quality |

## 23. Recommended next iteration

1. **Persistence**: PostgreSQL + embeddings for long-term NPC memory and identity across restarts (the
   interfaces here are shaped for it).
2. **Real clock + schedules**: hour-gated shifts, day/night routines, appointment behaviours.
3. **NPC↔NPC conversations** and eavesdropping (Neon District has patterns for both).
4. **Voice** in/out, and a mission/economy loop that gives the autonomy something to work toward.
5. **Navigation hardening**: auto-generated waypoint graphs from collision geometry, and dynamic obstacle
   repathing when the player blocks a route.