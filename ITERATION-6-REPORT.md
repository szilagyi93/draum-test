# Iteration 6 — report

An ~8 h autonomous window continued Iteration 6 from its first increment (the district clock
and hour-gated shifts, kept below as §0) through seven more work packages: inference profiles,
player-first scheduling, conversation/speech hardening, **geometry-aware navigation**,
**individual perception**, **individual spatial memory**, **multimodal capability + the NPC's
own camera**, Observatory depth, and a measured scalability benchmark. Every claim below is
labelled: **implemented / deterministically verified / verified against real services /
manually verified / unverified / blocked / not implemented**.

Window evidence lives in `OVERNIGHT-PROGRESS.md` (log, decisions, blockers); the source
baseline is `.baseline/baseline-iter6-start.tar.gz`. No commits were made (repo policy).

---

## §0. Increment 1 (start of window): the district clock and shifts — DONE (Iteration 6 earlier)

`scripts/ai/clock.js` (pure): game seconds → district hour, midnight-crossing shifts.
`config.clock` (start 17:00, 2 district-minutes/second). `npc.js _onShift()` is now the real
clock gate; every conversation request carries a `=== District clock ===` truth line (time,
ON/OFF SHIFT + post). Observatory shows clock + shift; the activity line shows `· 19:23 · off
shift`. Verified: `playtests/clock.test.js` 6/6; runtime evidence `draum run --seconds 32
--trace NPCCafe._onShift()`: Vireo (shift [8,18)) works from 17:00 and flips off-shift exactly
at t=30 s = 18:00 district time. Deliberate non-changes: visual day/night stays the manual L
toggle; social dynamics untouched (the Iteration-5 lesson: tuned decay rates broke 13 tests on
a hypothesis — schedule-aware social windows come after, on evidence).

## §1. Work package A — low-latency NPC inference: DONE

**Implemented.** Configurable inference profiles (`scripts/ai/profiles.js`, pure +
`config.inference`):

| profile | used for | reasoning | maxTokens | prompt |
|---|---|---|---|---|
| `instant` | greetings, ordinary questions, casual talk, NPC-to-NPC turns, background reflection | **off** | 240 | slim (history ≤4, observation ≤14 lines, memory ≤3 lines) |
| `simple` | everyday action decisions (follow me, stop, sit, go to X, wait, look at…) | **off** | 320 | full |
| `complex` | multi-step goals, ambiguity, conflicting commitments, long/sequenced requests | **on** (model default, bounded by maxTokens 600) | 600 | full |

- Classification is **deterministic, game-side, never the LLM** (`classifyTurn`), EN **and HU**
  directive patterns (the HU set was added after the benchmark measured an HU directive falling
  through to `instant` — see §2).
- The switch itself: `buildChatBody` (pure, exported) adds
  `chat_template_kwargs: { enable_thinking: false }` when reasoning is off. The project-local
  proxy (`.tools/llm-proxy.mjs`, restarted through its own PID-file scripts — project-owned)
  forwards that one key and nothing else. Reasoning-on simply omits it (the model default).
- Private reasoning never reaches the game: the proxy strips `reasoning_content` at the
  boundary (unchanged from Iteration 5), and no profile exposes it.
- Personality, conversational memory and the structured action schema are preserved in every
  profile (slim only trims history/observation bulk; identity + `describeActions` always stay).
- Public speech still streams immediately (clause-level TTS pumping unchanged).

**Verified against real services** (`.tools/llm-benchmark.mjs`, real Basalt, results
`.draum/benchmark-iteration6.json`, logs `.draum/benchmark-run*.log`) — see §2.
**Deterministically verified**: `playtests/inference.test.js` 7/7 (classification incl. HU,
profile resolution + runtime override, body construction, live wiring: greeting/casual →
reasoning off, `Follow me.` → simple (320 tok), complex multi-step → reasoning on (600 tok),
NPC-to-NPC turn → instant (240 tok)).

## §2. A4 benchmark — actual numbers (real Basalt, real voice service)

5 representative cases (EN/HU greeting, casual, directive, multi-step planning) built by the
game's own pure prompt modules; reasoning-off vs reasoning-on; interleaved rounds; warm medians
(round 0 pays cold prompt prefill and is reported separately):

| metric | reasoning OFF (instant/simple) | reasoning ON (complex/default) |
|---|---|---|
| time to first public token (warm) | **1.3–1.7 s** | 1.8–6.2 s (1.3–3.6× slower) |
| time to first speakable clause (warm) | 1.4–1.7 s | 2.1–5.4 s |
| total generation (warm) | **1.9–3.2 s** | 3.7–9.0 s |
| completion tokens | 48–149 | 137–480 |
| reasoning tokens (usage.completion_tokens_details) | **0 — verified** | 42–305 |
| structured-output validity | 10/10 cells valid JSON proposal | 10/10 |
| time to first synthesized audio (clause TTS, real voice svc) | 229–736 ms synthesis wall (CPU kokoro/piper) | — |
| action correctness | EN directives 4/4 correct; HU directives 0/4 (see defect) | planning: 1/2 committed the first step; directives 0/2 |

- **The reasoning switch is real, not assumed**: `reasoning_tokens: 0` in usage with the
  switch, 42–305 without — measured per request.
- Cold-start honesty: the very first request of a run pays prompt prefill regardless of
  profile (one 6.5 s outlier); profiles do not change that.
- Hungarian conversational quality: casual-HU turns produced valid in-character proposals in
  both modes (off: 149 tok/4.8 s; on: 297 tok/7.7 s). Quality is model-level and informal —
  no human evaluation was possible in this window (**unverified** by native speakers).
- **Known defect (model, documented)**: HU short directives ("Kövess engem, kérlek.") — the
  model proposed no action in 4/4 benchmark cells (run 1: one `approach_player`). EN was 4/4
  in both runs. The game stays safe: validation means "no action" = no commitment, honest
  speech only. The classifier fix (HU → `simple`) is in; the residual gap is the model's HU
  instruction-following.
- Evidence for keeping bounded reasoning for complex planning (A3): reasoning-on committed a
  physical first step (`move_to`) in 1/2 planning cells; reasoning-off never did. Reasoning
  tokens on planning prompts: 237–305.
- **Not measured**: perceived conversational quality by a human; TTS-to-speaker acoustic
  latency chain end-to-end this iteration (Iteration 5.1's live gate measured first audio at
  game t=1.48 s with clause streaming; the benchmark measured synthesis wall time only).

## §3. Work package B — player-first inference scheduling: DONE

**Implemented + deterministically verified** (`playtests/inference.test.js` queue tests):

- **P0 cancellation/interruption** — operations, not a tier: `cancelActive()`, `cancelNpc()`,
  barge-in, stall-cancel, supersede-on-submit. Pre-existing, re-verified.
- **P1 `player`** — direct player interaction (greeting, player messages).
- **P2** — *documented, reserved*: with one NPC per player conversation, its turns are P1
  already; a separate tier arrives with multi-NPC player conversations. (Implementing an
  unused tier would be dead code; the mapping is written into `inference-queue.js`.)
- **P3 `important`** — important autonomous decisions: critical-need background reflection
  (`commitmentYields`), deliberate view inspection (§7).
- **P4 `npc`** — NPC-to-NPC conversations. **P5 `background`** — nonessential cognition.
- **While a player conversation is active** (Brain polls the NPC group every tick):
  new background submissions are **skipped, not deferred** (stats.deferred — nothing piles up,
  nothing bursts when the conversation ends); queued background is **cancelled as obsolete** on
  the rising edge; `pump()` runs **only P1** — P3/P5 wait, never dropped; P1 always runs.
- Background cooldowns (90 s/NPC) and the overload guard (queue ≥ 3 → skip) unchanged.
- **Async handling vs parallel inference, distinguished**: the queue is deliberately SERIAL
  (`oneActive`) — one generation at a time, priority-ordered. Measured (real Basalt): 2
  simultaneous requests gave aggregate 1.2–1.5 req/s vs 0.65–0.74 serial (+64–105%) with
  comparable per-request latency — the backend does batch. **4-way was NOT tested**: measured
  VRAM headroom is 708 MiB free of 16311 MiB (nvidia-smi during the window) — no justification
  to add KV-cache pressure to the user's server. Decision: keep serial for predictable
  player-facing latency and VRAM safety; revisit if NPC-to-NPC throughput becomes the bottleneck.
- The user's Basalt server was not restarted or reconfigured; cancellation is genuine at the
  transport level (XHR abort → proxy destroys the upstream request). Server-side generation
  abort on client disconnect: **unverified** (not observable from outside; documented).

## §4. Work package C — conversation responsiveness and speech: DONE (audit + 2 fixes)

The Iteration 5.1 fixes were re-audited and held: connect buffers (first utterance survives
the socket), stall watchdog (10 s warn / 30 s honest cancel), epoch guards (stale tokens and
late responses), drop diagnostics, clause-level streaming TTS, barge-in (<150 ms measured in
5.1), duplicate window. Two real gaps found and fixed:

1. **Quiet overlap was lost.** While the NPC spoke, mic frames were echo-gated but kept in the
   pre-roll ring (~1 s) — flushed only on a confirmed barge-in. A quiet "um, excuse me…"
   overlapping the NPC's last sentence never reached barge-in energy, so its first syllables
   were dropped at resume. Fix: the ring **flushes to STT when the NPC stops talking**
   (`preroll-resume` diagnostic). Depth is configurable: `config.voice.prerollFrames` (12
   frames ≈ 1 s, covering the investigated 300–500 ms with margin) and
   `prerollFlushOnResume`.
2. **The cancel button didn't cancel speech.** `cancelGeneration()` stopped the LLM but left
   queued/playing NPC audio running. Fix: it cancels the NPC's speech too (same path the voice
   barge-in uses: pending synthesis dropped, playback stopped, streams marked ended).

- Hungarian Piper speech synthesis: unchanged and intact (voice service `piper hu_HU` voices;
  `config.voice` untouched except the pre-roll keys).
- Nearby speakers are identifiable (per-NPC voice profiles + spatial playback, Iteration 5);
  overheard speech is recorded WITH provenance and never as participation. Multiple-NPC
  player-conversation attribution: **not applicable yet** — the game has one NPC per player
  conversation; when that changes, the dialogue log's speaker attribution is the seam.
- NPC-to-NPC turns are kept short by design: instant profile + prompt guidance ("one short
  sentence per turn, roughly 10-30 spoken tokens").
- **Deterministically verified**: `playtests/voice.test.js` 22/22 (2 new: pre-roll resume
  flush; cancel-button speech invalidation). **Acoustic playback was NOT verified in this
  window** (headless null sink — `onended` never fires; the 5.1 live gate and run-#6 scenario
  H remain the acoustic evidence). Stated plainly, per the task's honesty rule.

## §5. Work package D — geometry-aware navigation: DONE

**Replaced the dependence on hand-authored edges with a derived representation**, keeping the
waypoint graph as the compatibility fallback (`config.navigation.mode: 'auto' | 'grid' |
'waypoints'`; auto = grid once built, waypoints until then).

**Architecture** (`scripts/ai/nav-grid.js` pure + `scripts/ai/grid-builder.js` game-side):

- A **multi-surface occupancy grid over the whole 84×84 m block** at 0.6 m columns, filled
  from the ACTUAL collision geometry with physics raycasts — no authored waypoints, no scene
  tracing: top ray per column (topmost surface), plus sub-rays from 5.0 m and 2.4 m where the
  top is high enough to hide a floor under it (ground floors under roofs, a lower flight
  stacked under an upper one, the street under a balcony). Surfaces are kept ≥0.9 m apart,
  sorted top-down into ≤3 slots per column.
- Walkability per surface: headroom ray (1.95 m), body-fit sphere (r 0.28 — deliberately a
  hair UNDER the NPC capsule 0.3: the grid is a planner, physics is the oracle; measured
  necessity: a stricter sphere sealed the real 0.3 m-wide café stair-to-roof wedge). Cliff
  edges need no special case (a neighbour with no floor is not walkable; a step taller than
  stepTol 0.4 has no edge).
- Connectivity: 8-neighbour steps **at any slot** with |Δh| ≤ stepTol (the slot is storage,
  not a wall — the street meets the floor under a door lintel at the same height); same-column
  slot links within vertTol (slope→landing hand-offs); **line-sampled "seam" skips** (cardinal
  and corner) across a TRUE void at walking height — designed junctions narrower than the body
  (measured: the tower stair platform meets the roof slab corner-to-corner across 0.35 m; a
  wall or a blocked door HAS a surface there and is never a seam). Diagonals may not cut
  corners. Bounded A* (binary heap, pop cap 80k) with honest `found:false` reasons.
- Stairs and ramps are slope collisions in this city — the grid derives them automatically
  (Δh ≈ 0.26–0.32 per column < stepTol); multiple floors, rooftops, interiors, doorways and
  furniture all come from the colliders.
- **Dynamic obstacles**: crates/barrels are scene-tagged `pushable`; the Brain re-probes their
  columns every 1.5 s (old∪new positions), so a crate pushed into a route blocks it and a crate
  pushed away frees it.
- NPC body radius/clearance: capsule r 0.3 + the sphere check; NPCs (layer 2) and the player
  (layer 4) never block the grid (ray/overlap mask = world layer 1 only).
- Semantic destinations stay explicit (`locations.js`); **paths are derived**. Physical
  execution is unchanged: `Navigator` follows route points with `moveAndSlide` — no teleports,
  no collision bypass, arrival still physical (xz distance + floor tolerance). Stuck → bounded
  replan (now grid-aware, reason recorded for the Observatory) → honest failure.
- The waypoint graph remains exported and used as the fallback until/unless the grid is
  trusted further; `_planMode()` reports which one actually serves each NPC.

**Verification — deterministically (`playtests/nav-grid.test.js` 8/8):**

- Pure synthetic grid: corridor walkable; 2 m cliff = no route; 0.35 m-step stair slope bridges;
  blocked columns → detour avoiding every blocked column; 1-wide blocked corridor → honest no-route.
- Derived-grid facts: 140×140 columns; street walkable; café interior is a floor UNDER the roof;
  the tower's stacked flights both exist; roofs are top surfaces.
- **Routes to every semantic destination exist without hand-authored edges**: café interior,
  counter, market, garden, noodle bar, workshop interior, charging post, café roof (climbs >5 m —
  via the west stairs), **tower roof (climbs >10 m — switchback + platform seam)**, workshop roof
  (climbs >4 m — the ramp).
- Floors stay distinct: café roof ↔ workshop roof connect only by descending to the street
  (route min height < 1.5 m — no high shortcut); a street body never snaps to a rooftop above it.
- Blocking the café door: honest no-route (pure + the production `move_to` action declines,
  records `failed`, never walks or pretends); unblocking restores the route.
- **Physical**: a citizen PHYSICALLY walks a derived grid route — counter → interior → door →
  west stairs → terrace (trail y 0.6→2.6→4.9→7.4, `_planMode()==='grid'` asserted, real
  moveAndSlide). A crate physically thrown into the street route (linearVelocity throw, landed
  at z=-0.2) forces a real detour: the NPC walked west→east and arrived (21.7 s), or would have
  had to fail honestly — it arrived.
- Regression: nav-cafe + cafe + prototype suites unchanged and green (they exercise the
  fallback path and the production action path); `draum check` ok, `repeatable: yes`.

**Not verified**: routes through EVERY doorway/furniture arrangement at 100-NPC crowd density
(no crowds exist); grid build correctness on modified geometry (the builder re-derives from
colliders, but only this city's geometry was tested).

## §6. Work packages E + F — individual perception and spatial memory: DONE

**Perception (E)** — every NPC sees from its own perspective (`config.perception`):

- Horizontal FOV 120°, range 30 m, same-floor gate (|Δy| ≤ 3 m), line of sight via world-layer
  raycasts with a budget of 8 per update (nearest first; staggered 0.5 s cadence), proximity
  sense ≤6 m for occluded/behind/unverified bodies ("sense someone close but cannot place
  them" — never presented as sight). Movement tracked between sightings ("moving" flag).
- The body turns where it faces: walk direction, the player during conversation, `look_at`;
  `rotation.y` is applied so visuals, perception and (future) camera agree.
- Physical collision sensing stays a separate system (`_noteObstacles`): an NPC that bumps into
  something knows it is solid, not what it is — unchanged, and the observation labels them
  "physical obstacles you recently hit".
- Action validation now judges against the perspective: `approach_npc` / `ask_for_directions`
  targets must be SEEN or SENSED ("I cannot see anyone called X to ask").
- **Deterministically verified** (`playtests/perception.test.js`): FOV/occlusion/floor
  separation with real geometry (café west wall occludes; behind = sensed only; rooftop body
  invisible from the street), body-follows-facing, movement tracking, observation text
  (sees/senses/known-places/honesty line).

**Spatial memory (F)** — independent knowledge per NPC (`scripts/ai/memory.js`):

- `places` entries: {id, x/y/z, floor, firstSeen, lastSeen, visits, source, confidence,
  toldBy, note} with sources ranked `inferred < told < initial/observed < visited`; re-
  observation refreshes time/position but never inflates confidence; a stronger source upgrades.
- Knowledge sources in play: profile `initialKnowledge` (who they are — Quill the visitor knows
  ONLY the market; Vireo knows her café and street), observed (places within perception range,
  floor-aware, throttled), visited (physical arrival records the visit), **told** (a place named
  in a partner's or the player's statement becomes a belief WITH the speaker as provenance and
  the sentence as note — never an observed fact).
- The observation lists the NPC's KNOWN places, never the registry; `validateSemantics`
  declines unfamiliar destinations honestly ("you do not know X — ask someone for directions");
  exploration and charging consider only known places; `recall_location` reports what the NPC
  personally knows and how.
- **Asking works end-to-end**: `ask_for_directions` (validated against the perspective) →
  approach → the question rides the social turn → the answerer replies from THEIR knowledge →
  the asker records it as a told belief → `familiar` gates navigation to it.
- No database dependency: `serialize()`/`hydrate()` + an optional `store` hook
  ({save(npcId,data), load(npcId)}) — the PostgreSQL/vector-retrieval integration point for a
  later iteration. NPCs share the computational navigation infrastructure but NOT personal
  knowledge (one Memory per NPC, isolated by identity — unchanged discipline).
- **Deterministically verified**: provenance/ranks/confidence/prune/round-trip/store-hook
  (pure), known-places gating (pure + production proposal path), told-belief extraction,
  ask_for_directions validation + execution + answer recording.

## §7. Work package G — multimodal capability + the NPC's own camera: DONE

**The previous report's "Basalt Qwen4 is text-only" was WRONG — corrected with measurements:**

- `/v1/models`: `input_modalities: ["text", "image"]`; `/health`: `images: true`.
- Controlled capability check (real Basalt, `.tools/live-vision-check.mjs` step 1): a generated
  red|green|blue stripe image + "which colours, left to right" → **"There are three stripes:
  red on the left, green in the middle, and blue on the right."** (prompt_tokens 111 vs 55
  control — image tokens processed). Text-only control: **"I cannot see an image. No image has
  been shared with me in this conversation."** — no confabulation. The answer cannot be derived
  from the text; the model genuinely read the pixels.

**G1 — the NPC-owned camera** (`scripts/ai/camera-capture.js`): a raw THREE camera at the
NPC's eye height, yaw = its facing, rendered through the ENGINE's renderer
(`tree.host.renderer` — the supported API; `tree.renderer` does not exist) and `tree.scene`
into a shared 512×512 `WebGLRenderTarget`, read back, row-flipped, encoded to a PNG data URL.
It is the NPC's own viewpoint — never the player's camera, never overhead, never fabricated.
HUD/overlays are DOM and structurally excluded. On-demand only (one render+readback per
capture), `config.view` {enabled, size 512, fov 70}.

**G2 — model-controlled inspection**: `capture_view` action (validated; **turns the body toward
the target FIRST**, then captures), `recall_location`, plus `ask_for_directions`/`explore`/
`look_at` from E+F. `get_local_perception` needs no action — the observation is always in the
prompt. Frames are never sent continuously: visual inference happens only when the model
proposes `capture_view` (or a player request rides a conversation turn).

**G3 — multimodal integration**: the captured image rides as a real `image_url` content part
through the game's OWN client and the SAME inference scheduler (player-tier during a
conversation, `important` otherwise), simple profile (reasoning off, measured). The proxy
needed no change for images (messages are transparent; only the reasoning switch was added).
Staleness: a capture epoch — a superseded capture's description is dropped; superseded
inspections are cancelled in the queue (P0). Cancellation integrates with the queue's
CancelToken. Descriptions are INTERNAL observations (memory + Observatory) — never invented
speech, never public TTS.

**Verified against real services** (`.tools/live-vision-check.mjs`, 11/11): real browser + real
proxy + real Basalt — the NPC camera rendered a real 56 KB PNG view in the live game; turning
the NPC changed its view; the captured view rode the scheduler to the real model; **the model
interpreted the NPC's actual captured garden view**: *"There's a nice glow on the water, isn't
there? Best time of day to be out here, just wandering."* (Ash, standing at the garden pond —
the description matches the scene, not the text prompt alone). No page errors.
**Deterministically verified**: `playtests/vision.test.js` 4/4 (real render, turn/position
changes the image, image part + reasoning-off observed in the request, supersede cancels,
stale id dropped).
**Blocked items**: none. **Not done**: continuous/per-neighborhood visual sharing (deliberately
out of scope), image down-scaling pipeline (512² direct), vision-token cost tuning.

## §8. Work package H — Observatory and debugging: DONE (depth added)

Per-NPC state now carries (rendered by the O-overlay): navigation mode actually in use
(`grid` / `waypoints(fallback)`), route point count, nav status, destination **with floor
level**, replan reason, facing degrees; the inference profile of the last request (name,
reasoning on/off, token cap, what it was for); what it SEES vs only SENSES; known/visited/told
places (told with the speaker); the last view capture (time, size, the model's interpretation);
queue depth + district deferred count; existing clock/shift, commitment, social, voice state,
proposal, outcomes. Cancellation/drop/stall reasons were already recorded events. **No private
model reasoning is stored or shown anywhere** (the proxy strips it at the boundary; the
Observatory records decision summaries only).
**Verification**: clock/npc-ai Observatory assertions still green; new fields exercised by the
navigation/grid/vision tests' state publishing; visual layout of the new rows is a
**manual-checklist** item (press O in the studio).

## §9. Work package I — performance and scalability: MEASURED

Headless ticks-only runs (this box: software WebGL, no rendering; the target machine's render
cost is separate and was not measured here): generated bench scenes (`.tools/gen-perf-scenes.mjs`
→ scenes/, run, deleted) nest the real city + N−5 extra NPCs mirroring the real NPC structure:

| NPCs | ms/tick total | scripts | physics | slowest tick | nodes | bodies |
|---|---|---|---|---|---|---|
| 5 | 0.708 | 0.410 | 0.299 | 8.6 ms (startup) | 449 | 90 |
| 25 | 1.433 | 1.024 | 0.410 | 25.4 ms (t≈1.85 s) | 569 | 110 |
| 50 | 2.234 | 1.724 | 0.510 | 51.3 ms (t≈1.85 s) | 719 | 135 |
| 100 | **3.568** | 2.920 | 0.647 | 69.2 ms (t≈1.85 s) | 1019 | 185 |

- Script cost scales near-linearly at **~0.027 ms/tick per NPC**; 100 NPCs = 21% of the 60 Hz
  budget. Physics grows gently (bodies 90→185). The one-time spike at t≈1.85 s is the staggered
  grid build + startup decisions; `config.navigation.buildBudget` (2500 queries/tick) trades
  build duration against spike size if it ever matters.
- Perception workload: bounded by design (0.5 s staggered cadence, 8-ray budget) — the physics
  delta 25→100 NPCs is +0.24 ms/tick total. Navigation: A* is on-demand and pop-capped;
  decisions are staggered. Queue pressure: ~0 without player conversations (the suspension
  machinery is test-verified in §3); the real model's serial queue means player-facing
  responsiveness does not degrade with NPC count.
- STT/TTS stayed on the CPU (voice service unchanged); no browser instances or model processes
  were duplicated (one dev server per check, killed after; the user's servers untouched).
- **Memory**: JS-side node/body counts above; process RSS not measured (headless harness does
  not report it) — **unverified**. VRAM: 708 MiB free measured (§3) — the constraint that kept
  inference serial.
- **Rendering at 25–100 NPCs was NOT validated** (100 plasma meshes + 100 point lights would
  need culling/merging — out of scope). The claim this iteration makes is SIMULATION scaling.

## §10. Tests executed and results (final state of the window)

- **Full suite: 116/116 passed** (`draum playtest`, 394 s): cafe 5, clock 6, inference 7 (new),
  nav-cafe 10, nav-grid 8 (new), npc-ai 25, perception 6 (new), prototype 10, social 13
  (1 adapted: the initiator is whoever perceived the partner first — FOV gating), vision 4
  (new), voice 22 (2 new).
- `draum check`: **ok**, `repeatable: yes` (120 ticks, batched and stepped).
- Real-service checks in this window: A4 benchmark (2 runs, 20 LLM cells + TTS + concurrency),
  G0 stripe probes, `live-vision-check.mjs` **11/11**, and the Iteration 5.1 live gate
  **re-run at the end of the window: 19/19** against the real Basalt + real voice service with
  every Iteration-6 change in place (profiles, cancel-speech fix, pre-roll flush, perspective
  perception, grid navigation) — the critical-communication architecture survived the iteration.
- No acceptance criterion was weakened, no tolerance inflated, no retry added to conceal a
  defect. One test was adapted for a real behaviour change (social initiator perception), and
  one failing test of my own (§5 debug cycle) was fixed by fixing the code, not the test.

## §11. Known defects and limitations (honest list)

1. HU short directives: model action-proposal gap (0/4 benchmark cells; EN 4/4). Documented;
   safe by validation. Next iteration: HU few-shot examples in the prompt, or a directive
   parser fallback.
2. Told-belief heuristic: a negated statement still records a told belief (the note carries
   the sentence; the model can reconcile). Deterministic negation detection is out of scope.
3. `capture_view` descriptions are internal; a player asking "what do you see?" gets the
   description on the next turn, not spoken immediately.
4. Grid build one-time spike (≤69 ms tick at 100 NPCs) — staggered by design; budget tunable.
5. The grid is static per column except dynamic re-probing near pushed bodies: a body pushed
   SLOWLY across the district leaves stale columns until it stops (re-probe union covers old+new
   only within 1.6 m). Acceptable for crates; would matter for moving platforms (none exist).
6. Seam/skip rules are tuned to THIS city's designed junctions (measured). A future scene with
   different junction widths may need re-tuning — the tests pin the current geometry.
7. Rendering at high NPC counts unvalidated (lights/draw calls).
8. Process RSS / VRAM-per-frame numbers not measured (harness limits).

## §12. Blocked or incomplete tasks

- **Blocked**: none. (The npx/PATH issue for Playwright MCP did not materialise as a blocker:
  the live checks used the locally installed playwright-core from the Draum install, per the
  window policy.)
- **Incomplete by decision, documented**: P2 tier (reserved, single-NPC conversations);
  4-way concurrency (no VRAM headroom); acoustic playback verification (headless null sink —
  5.1 evidence stands); human-quality evaluation of HU/EN dialogue.

## §13. Changed files (this window)

New: `scripts/ai/profiles.js`, `scripts/ai/nav-grid.js`, `scripts/ai/grid-builder.js`,
`scripts/ai/camera-capture.js`, `playtests/inference.test.js`, `playtests/nav-grid.test.js`,
`playtests/perception.test.js`, `playtests/vision.test.js`, `.tools/llm-benchmark.mjs`,
`.tools/live-vision-check.mjs`, `.tools/gen-perf-scenes.mjs`, `OVERNIGHT-PROGRESS.md`,
`.baseline/baseline-iter6-start.tar.gz`.
Changed: `scripts/ai/config.js` (inference profiles, navigation, view, perception, voice
pre-roll), `scripts/ai/llm-client.js` (buildChatBody + reasoning switch),
`scripts/ai/inference-queue.js` (tiers P1–P5, suspension, defer stats), `scripts/ai/prompt.js`
(slim prompts, image content parts), `scripts/ai/perception.js` (perspective rewrite),
`scripts/ai/memory.js` (places knowledge, provenance, serialize/hydrate/store hook),
`scripts/ai/npc-profiles.js` (initialKnowledge ×5), `scripts/ai/actions.js` (ask_for_directions,
capture_view, recall_location, known-place gate, perspective-filtered candidates),
`scripts/ai/social.js` (short-turn guidance, socialAskPrompt), `scripts/ai/utility.js` (known
filters), `scripts/ai/navigator.js` (planner injection, replan reason),
`scripts/ai/nav-graph.js` (planWaypointRoute export), `scripts/npc.js` (profiles wiring,
perspective perception, facing, knowledge seeding, told-beliefs, capture/inspect, visits,
cancel-speech fix, Observatory state), `scripts/brain.js` (player-convo polling, grid
lifecycle, captureView), `scripts/observatory-ui.js` (new rows),
`scripts/voice/conversation-voice.js` (configurable pre-roll, flush-on-resume),
`scenes/main.scene.js` (crates/barrels tagged `pushable`), `.tools/llm-proxy.mjs`
(chat_template_kwargs passthrough), `playtests/voice.test.js` (+2), `playtests/social.test.js`
(1 adapted), `ITERATION-6-REPORT.md`.
Untouched (per policy): the Draum/Skap/Neon-District repos, Basalt binaries/config, the user's
servers (3091 dev, 8790/8791 voice), global configs. The project-local LLM proxy was restarted
through its own PID-file scripts (`.tools/proxy-stop.sh`/`proxy-start.sh`).

## §14. Exact startup instructions

```bash
cd /home/gergo/projects/draum-test
export PATH=/home/gergo/opt/node/bin:$PATH

# 1. Basalt (USER-side; already running here): the Qwen4-35B-A3B server with --vision dynamic
#    (do not restart it from this project; verify: curl -s http://127.0.0.1:8080/health)

# 2. project services (project-owned, PID-file managed)
make proxy-start     # LLM proxy  -> http://127.0.0.1:8731  (Basalt bridge)
make voice-start     # voice svc  -> http://127.0.0.1:8791  (STT/TTS; CPU)
make health          # all green?

# 3. play / develop
draum dev            # studio + game in the browser (http://127.0.0.1:3090 by default)

# verification tooling from the game folder:
draum check                                   # files, scenes, assets, shaders + 2 s run
draum playtest                                # the 116-test suite (~6.5 min)
draum run --seconds 40 --trace NPCCafe.mode   # headless smoke
node .tools/llm-benchmark.mjs                 # A4 inference-profile benchmark (~4 min, real Basalt)
node .tools/live-vision-check.mjs             # G live multimodal check (~2 min, own port 3096)
node .tools/gen-perf-scenes.mjs               # then: draum run --seconds 12 --scene scenes/perfN.scene.js (delete after)
```

In game: **O** toggles the Observatory (new rows: nav mode/route/replan, inference profile,
sees/senses, known/visited/told places, view capture). Talk to any citizen (walk close, press
the talk action); ask an NPC for directions to a place it does not know — it will honestly say
so, or walk up to a citizen that can see and ask (`ask_for_directions`); the navigation grid
builds itself in the first seconds of a run (watch the Observatory system event).

## §15. Manual acceptance checklist (for the human, when back)

- [ ] `make health` green; `draum check` ok / `repeatable: yes`; `draum playtest` 116/116.
- [ ] `draum dev`, play: walk up to Vireo — greeting streams and is spoken; barge in mid-sentence
      — she stops immediately and your first words are heard (pre-roll).
- [ ] Ask her to "follow me" / "go to the market" — she turns, walks (grid-derived route),
      arrives; press **O**: nav mode `grid`, route points, destination+level, inference profile
      `instant/simple` with reasoning **off**.
- [ ] Ask Quill (the visitor) to go to the café rooftop — he should honestly decline ("you do
      not know it") or ask a citizen; after being told, the place appears in his knowledge
      (Observatory `told:` row with the speaker).
- [ ] Watch two citizens start a conversation on their own (social window); overhear distance
      attenuation; their turns stay short.
- [ ] Push a crate across the street an NPC is walking: it detours (or fails honestly — never
      teleports, never walks through it).
- [ ] Send a message in Hungarian ("Kövess engem") — speech is Hungarian; note whether an action
      is proposed (known model gap §11.1).
- [ ] `node .tools/live-vision-check.mjs` → 11/11 (the model reads a real image; the NPC's own
      captured view reaches the real model).
- [ ] Day/night (L) still manual; clock still drives shifts only.

## §16a. Post-report quick fix — dialogue exit reliability (user request)

The player could not reliably exit the dialogue window (ESC only worked while the text field
held focus; no visible close affordance; pointer lock could eat the ESC). Fixed as a focused
change: a visible **✕ button** in the panel head and **ESC**, both invoking the same
`DialogueUI.close()` handler — ends the conversation, cancels the pending LLM generation and
the NPC's queued/playing speech, stops mic/STT/TTS, closes the panel; movement/mouse/camera
gating lifts with it, background inference resumes on the Brain's next poll; NPC memory and
accepted actions (following the player) survive; stale responses and late utterances can
neither reopen the panel nor leak (guards + attributed drop diagnostic). ESC now works with a
**single press regardless of input focus, mic activity, generation state or pointer lock**:
capture-phase window keydown (fires before the field's listener and the engine bindings) and
`plasma_camera` suppresses pointer capture while the panel is open. CANCEL is unchanged: it
interrupts the current response without closing.
Verified: `playtests/dialogue-exit.test.js` **10/10**; targeted regression npc-ai + voice
**47/47** (one white-box voice test made synchronous — orchestrator/tick race, not a product
change); `draum check` ok / `repeatable: yes`. Full suite deliberately not re-run.

## §16. Recommended next iteration

1. **HU directive robustness** (§11.1): few-shot HU action examples in the prompt, or a
   deterministic directive-parser fallback for the ~10 common commands; measure with the
   benchmark harness (it already has HU cells).
2. **Speak the seen**: deliver a `capture_view` description as an actual spoken reply when the
   player asked (the internal-observation seam exists; route it through `convo` speech).
3. **Multi-NPC player conversations** (the P2 tier's reason to exist) + dialogue-log speaker
   attribution for them.
4. **Persistence**: wire `Memory.serialize/hydrate` + the store hook to PostgreSQL (and vector
   retrieval for told/observed places) — the interface is in place, no schema decisions were
   made speculatively.
5. **Clock-coupled visuals** (product decision deferred in §0) and schedule-aware social
   windows (on evidence, per the Iteration-5 lesson).
6. **Crowd rendering**: light culling/merging for 25+ NPC visual density if the cast grows —
   simulation scaling is measured (§9), rendering is not.
7. **Mission/economy loop** (Iteration-5 §19 carry-over) — untouched this window by design.