# Iteration 5 — Real-time voice communication and NPC-to-NPC interaction: report

Goal: turn the iteration-4 text dialogue into **natural, interruptible voice communication** — the player
speaks to embodied citizens, hears their replies from their physical position, interrupts them, and commands
physical actions by voice — and make the five citizens **talk to each other** autonomously, grounded in what
they perceive, observable in the Observatory. Voice runs on the project-local service (Silero VAD +
Faster-Whisper STT + Kokoro/Piper TTS, CPU-only) through the SAME NPC intelligence architecture as text:
one inference queue, one action registry, one memory system, one Observatory.

Baseline preserved at `/home/gergo/projects/draum-test.baseline-iter4/`. The original Neon District project
was used **read-only** (its voice service code was ported into this project's own `.tools/voice/`; its models
were COPIED from its cache; its running service on port 8790 was never touched). Basalt was never restarted
or reconfigured.

---

## 0. Acceptance status at a glance

| Area | Status |
|---|---|
| Iteration-4 baseline (38 tests) | **verified passing** before any change; still passing after |
| Live browser → proxy → Basalt path | **verified with runtime evidence** (the Iter-4 gap, closed) |
| Voice in/out, barge-in, interruption | implemented; live-verified (run #6: A, B, F, D-follow pass) |
| NPC-to-NPC conversations | implemented; live-verified (run #6: autonomous initiation, real model dialogue heard with provenance, natural end + cooldowns) |
| English STT/TTS | **verified against the real service** |
| Hungarian STT | **verified with real human speech** (Wikimedia Commons fixture) |
| Hungarian TTS | **PARTIAL** — Piper carries it; simple phrases intelligible, complex sentences degrade (evidence below) |
| Spatial audio / eavesdropping | implemented; provenance verified |
| PostgreSQL / RAG / economy / combat | deferred (unchanged from Iter-4 plan) |

## 1. Architecture

```
                        ┌────────────────────────── this project ──────────────────────────┐
 player mic ──► MicCapture (echoCancellation + AGC + noise suppression, 48k→16k PCM16)      │
                     │  frames (gated while the conversation NPC speaks: echo layer #2)     │
                     ▼                                                                      │
              VoiceServiceClient (WS /ws/stt)  ◄── VAD events, transcripts                  │
                     │                                                                      │
   .tools/voice/voiceproc (project-local copy of the Neon District service, port 8791):     │
     Silero VAD ─► utterance segmentation ─► Faster-Whisper small (MULTILINGUAL, auto/en/hu)│
     Kokoro v1.0 (English NPC voices) + Piper (en fallback + hu_HU anna/imre)               │
                     │                                                                      │
                     ▼  transcript                                                          │
              ConversationVoice (epochs, barge-in gate, echo/duplicate guards, trackers)    │
                     │                                                                      │
              DialogueUI.submit(text, channel)   ◄── typed Enter and spoken text share ONE  │
                     │                                  submission path                     │
                     ▼                                                                      │
   NPC.submitMessage ─► Brain.queue (player > npc > background, ONE generation) ─► proxy ─► Basalt Qwen4
                     │                                                                      │
                     ▼  validated JSON proposal (speech / intent / actions)                 │
        action registry ─► navigator ─► physical execution (moveAndSlide) ─► real outcomes  │
                     │                                                                      │
                     ▼  speech field (streaming: complete sentences go to TTS immediately)  │
              VoiceManager.speak(npc, text) ─► per-sentence TTS jobs (voice identity)       │
                     │                                                                      │
                     ▼  PCM16 chunks (generation-stamped; stale dropped)                    │
              SpeechPlayback ─► PannerNode at the speaker's physical position               │
                                (AudioListener rides tree.camera; distance attenuation)     │
                     │                                                                      │
                     ▼  sentence actually played ─► eavesdropping dispatch                  │
        nearby NPCs (≤ overheardRange) record it WITH provenance: speaker, distance,        │
        reported-not-observed — short-term memory only                                     │
                        └──────────────────────────────────────────────────────────────────┘
```

The voice pipeline rides the **existing** NPC intelligence: the same prompt builder shape, the same
contract/validation, the same queue, the same action registry, the same memory. Typed and spoken requests
enter through one door (`DialogueUI.submit`), so they are equivalent by construction.

## 2. Reused from Neon District (read-only)

| Component | Where it came from | What it does here |
|---|---|---|
| `voiceproc` Python service (FastAPI, WS /ws/stt + /ws/tts, bounded queues, session diagnostics, generation-scoped cancel) | `neon-district/voice/voiceproc` | copied into `.tools/voice/voiceproc`, then EXTENDED (Hungarian, registry routing, flush fix, per-session language) |
| Silero VAD utterance segmenter | `voiceproc/vad.py` | unchanged (pre-roll, min speech/run, max utterance) |
| Faster-Whisper STT wrapper | `voiceproc/stt.py` | extended: multilingual model + per-session language ('auto'/'en'/'hu') |
| Kokoro + Piper engines, WSOLA pitch shift | `voiceproc/tts.py` | extended: `VoiceRegistry` routes each voice to its engine; Piper loads lazily (memory budget) |
| Voice catalog | `voiceproc/voices.py` | extended: Hungarian Piper voices (anna/berta female, imre male) |
| `VoiceServiceClient` (injectable WS/fetch, ready-bounded sessions) | `src/voice/VoiceServiceClient.ts` | ported to plain JS (`scripts/voice/voice-client.js`), XHR for HTTP (harness-patched fetch) |
| `MicCapture` (getUserMedia, AEC constraints, resample, RMS) | `src/voice/MicCapture.ts` | ported (`scripts/voice/mic-capture.js`) |
| `SpeechPlayback` (bounded queue, lookahead, immediate stop) | `src/voice/SpeechPlayback.ts` | ported + EXTENDED: per-speaker PannerNodes, listener tracking, per-speaker stop |
| `ConversationVoice` (epochs, barge-in gate, pre-roll, trackers) | `src/voice/ConversationVoice.ts` | ported (`scripts/voice/conversation-voice.js`) + multi-speaker adaptations, echo guard, duplicate guard |
| Generation-scoped TTS cancel (`cancel_all` with gen) | `voiceproc/session.py` | kept; the flush race found here was FIXED in our copy (in-flight transcription is now awaited before close) |
| Per-NPC voice identity idea | `src/voice/VoiceProfiles.ts` | replaced RNG derivation with hand-picked personality-matched identities (below) |

Nothing in the original repository was modified; its running service (port 8790) was not touched. This
project runs its own instance on port **8791** with its own venv, PID file and model cache.

## 3. New components

- `scripts/voice/` — voice-client, mic-capture, speech-playback (spatial), conversation-voice, voice-profiles, sentence-split.
- `scripts/voice-manager.js` — the `Voice` node: owns the client/mic/playback/orchestrator, the speak path, spatial listener+panner updates, eavesdropping dispatch, diagnostics ring, service health.
- `scripts/ai/social.js` — `SocialBoard` (pair/self cooldowns, thread+conversation caps), pure `shouldInitiate` utility, `compatibility`, grounded social prompt builder.
- `.tools/voice/` — project-local service (setup.sh, run.sh, download-models.sh, make-fixtures.py), voice-start/stop.sh, proxy-start/stop.sh, voice-integration-test.mjs.
- `Makefile` — setup / voice-start / voice-stop / proxy-start / proxy-stop / health / check / test / test-voice / dev / fixtures / status.
- `playtests/voice.test.js` (18 tests), `playtests/social.test.js` (9 tests) — deterministic fakes, no network.

## 4. Voice model selection and language support

- **STT**: Faster-Whisper `small` (MULTILINGUAL, CTranslate2, CPU int8, 6 threads). The original
  `small.en` cannot transcribe Hungarian at all; the multilingual model serves both languages with
  auto-detection, and the UI's language select forces `en`/`hu` per session (`auto` is the default).
- **VAD**: Silero VAD v5 (ONNX, CPU), 400 ms end-of-utterance silence, 160 ms minimum speech, 300 ms pre-roll.
- **TTS English**: Kokoro 82M v1.0 (ONNX, CPU, 3 bounded threads) — the five NPC identities below.
- **TTS Hungarian**: Kokoro has **no** Hungarian voice. Evaluated lightweight local alternative: **Piper**
  (VITS, CPU, ~0.1 s/sentence) with the `hu_HU` voices. **Honest result: PARTIAL support** — round-trip
  testing (Piper hu → Whisper) shows simple phrases ("Jó estét!") survive, complex sentences degrade
  ("Hol van a legközelebbi töltőállomás?" → garbled). The weakness is espeak-ng's Hungarian phonemization
  in Piper, not the recognizer: **real human Hungarian speech is recognized well** (fixture hu-03,
  Wikimedia Commons, CC BY-SA). Hungarian NPC replies therefore play, but with audibly limited quality;
  the UI/Observatory never claim more than that.
- **Response-language routing**: the speech TEXT decides the voice (Hungarian diacritics/word heuristic);
  an English-voice NPC speaking Hungarian switches to the gender-matched Piper hu voice for that reply.

## 5. NPC voice identities (persistent, personality-matched)

| NPC | Voice | Rate | Pitch | Why |
|---|---|---|---|---|
| Vireo (café barista) | `af_heart` | 0.97 | +0.5 | warm, unhurried |
| Marlow (technician) | `am_onyx` | 1.05 | −1.5 | deep, clipped |
| Ash (local resident) | `am_echo` | 0.93 | −0.5 | laid-back |
| Sable (retired beat officer) | `bf_alice` | 0.98 | −1.0 | measured, watchful |
| Quill (curious visitor) | `af_sky` | 1.10 | +1.5 | bright, eager |
| Hungarian replies | `hu_HU-anna` (f) / `hu_HU-imre` (m) | per NPC | per NPC | gender-matched Piper |

Distinctness is asserted by a regression test (5 unique identity combinations).

## 6. Conversation lifecycle (player ↔ NPC)

open (F) → epoch++ → optional mic session (V / MIC button) → utterance (typed or spoken) →
duplicate/echo guards → `submitMessage` (epoch++) → queue (player tier, preempts npc/background) →
streaming proposal → **complete sentences spoken while the reply still streams** → final tail spoken →
actions validated/executed physically → outcomes recorded.

- **Barge-in**: sustained mic energy (3 frames ≥ sensitivity) while the conversation NPC speaks →
  that speaker's audio stops (Web Audio only, <150 ms path), its TTS streams cancel (generation bump),
  its LLM generation cancels, the ~1 s pre-roll flushes to STT, the turn is flagged "interrupted".
  Other NPCs' conversations are untouched.
- **Echo protection**: browser AEC (layer 1) + frames not forwarded while the NPC speaks (layer 2) +
  transcript-similarity drop when the mic catches the NPC's own voice (layer 3).
- **Staleness**: conversation epochs, per-NPC speak generations, queue supersession — a late transcript,
  audio chunk or LLM response from a superseded turn is dropped, never surfaced.

## 7. NPC-to-NPC communication

Two deterministic (no-LLM) decisions gate the whole exchange:

1. **Initiation** (`shouldInitiate`): social need ≥ threshold, candidate within 14 m, personality
   compatibility ≥ 0.35, pair/self cooldowns, district cap (1 conversation — an in-flight approach
   occupies the slot), initiator not committed/charging/resting/following and not in a player
   conversation.
2. **Invitation** (`evaluateInvitation`): an approach is an INVITATION, not a mandatory interruption.
   The receiver judges it against hard priorities and its own personality/needs: **charging, critical
   energy, ANY existing commitment (player commitments are never silently cleared), an active
   conversation, or following decline outright**; otherwise a sociability/warmth openness score plus
   compatibility with the visitor decides (re-evaluated every tick, so a rising social need can turn a
   decline into an acceptance mid-approach — postponement). At the moment of meeting the gate is
   applied once more (the receiver's decision tick may lag the arrival): declined → the initiator stops
   chasing, releases the reservation and cools the pair; accepted → the receiver stops routine
   navigation and waits.

Then: physically approach (direct steering at close range so the waypoint graph can't stall a 3 m
meeting), greet through the model (priority tier `npc`), alternate grounded turns (perception + memory,
partner known only by name/role/observed activity — explicitly "you do NOT know their inner life"),
speak each turn from the speaker's position, and end on: max turns (6 per participant), social need
satisfied, player arriving, unreachability, decline, or cancellation. Cooldowns (pair 110 s, self 55 s)
and the repeat-greeting acknowledgment prevent chatter loops. Overheard sentences land in nearby NPCs'
memory **with provenance** (speaker, distance, "reported, not observed by you") and in the Observatory
timeline.

## 8. Spatial audio and eavesdropping

One AudioContext (created on the first trusted gesture, like the engine's own sound policy); the
AudioListener rides `tree.camera` every frame; every speaking NPC owns a PannerNode at its physical
position (inverse distance model, refDistance 1.6 m, maxDistance = `audibleRadius` 22 m, rolloff 1.1,
HRTF panning). Distant conversations are naturally quieter; the player can stand near two talking NPCs
and hear them. A sentence that was **actually played** dispatches the eavesdropping feed: every other
citizen within 13 m records it with provenance. No global playback of every conversation; no rumor
economy (deferred, by design).

## 9. Observatory changes

Per NPC: social state (partner, phase, turns, initiation reason), voice state, overheard memories
(attributed), last proposal (speech/intent/actions), plus the existing needs/commitment/queue/latency/
action-outcome fields. Header: queue depth + active tier (player/npc/background), served/cancelled
counts, voice service up/DOWN, interruption count, last transcript heard. Timeline: conversation start/
end (with reason), overheard events, barge-ins, cancellations — all with source/evidence discipline;
no hidden CoT anywhere.

## 10. Regression results

- `draum check` on the final tree: **ok**, `repeatable: yes`, no errors. The intentional Iteration-4 habit
  warnings remain visible (xhr streaming, ui-text-input) plus the new honest `websocket` warning (the
  voice transport arrives on real time and is not recorded). None are suppressed.
- **Last full-suite run: 76/76 passed** (38 original Iteration-3/4 tests unchanged + 18 voice + 13
  social + 7 navigation). That run predates the FINAL three changes below.
- **Final-tree targeted verification (all passed)**: nav-cafe **10/10** (7 approach directions incl. the
  exact failing approach twice + 3 isolated repros), social **13/13** (after the tuning revert), voice
  **19/19** (18 + the follow-then-stop repro), prototype **10/10**, `draum check` ok.
- **UNRESOLVED (environmental, not chased further per instruction)**: full-suite re-runs on the final
  tree failed twice with `error: fetch failed` before any test executed, while targeted runs on the same
  tree succeeded immediately before and after. The failure is in the CLI's server connection, not in a
  test; it is documented here rather than worked around. No claim is made that the full suite passes on
  the final tree — only the targeted runs above.
- No existing test was weakened at any point.

## 11. Real-service integration results (`.tools/voice-integration-test.mjs`)

Against the actual project voice service (Silero + Faster-Whisper-small multilingual + Kokoro/Piper),
**20/20 checks**: health (both engines, hu listed), catalog (5 NPC voices + Hungarian voices), English
STT (auto + forced, 3 fixtures), Hungarian STT (2 synthesized + 1 REAL human recording), silence (no
transcript), TTS for all five NPC voices + both Hungarian voices (real WAV durations), distinct-voice
material difference.

| check | result |
|---|---|
| STT en-01 "Hey, who are you? What do you do around here?" | exact, lang=en, ~1.0–2.0 s |
| STT en-02 "Can you go to the Charge Café please?" | exact, forced-en |
| STT hu-01/02 (Piper-synthesized) | pipeline OK; round-trip text degraded — **TTS-side limit** (below) |
| STT hu-03 REAL human speech (Commons) | "Jellegzetest ragadozó, mely lopakodás vagy falkában vadászási." — lang=hu auto-detected; source: "Jellemzően ragadozó, mely lopakodás vagy falkában vadászik" — small-model word errors, meaning intact |
| TTS all 5 NPC voices + anna/imre (hu) | 2.2–3.8 s audio each; kokoro 0.6–1.0 s/sentence synth, piper-hu 0.1–0.14 s |
| distinct voices | same text, 3745/9600 samples differ materially |

**Hungarian TTS honesty**: Piper's espeak-ng Hungarian phonemization degrades complex sentences
("Hol van a legközelebbi töltőállomás?" round-trips as garble; "Jó estét!" survives). Recognizer-side
Hungarian is verified good on real human speech; TTS-side Hungarian is PARTIAL and labelled as such
everywhere it appears. Kokoro has no Hungarian voice; no lightweight local Hungarian TTS available here
beats Piper's hu_HU models by a meaningful margin. Honest status: **Hu speech in: verified. Hu speech
out: supported, limited quality.**

## 12. Live browser E2E (real voice service + real Basalt)

Six full runs were executed while the system was developed; the definitive record is **run #6: 27/31
checks passed** against the real browser page, the real project voice service (8791) and the real
Basalt Qwen4-35B-A3B through the proxy. Results per scenario:

| # | Scenario | Run #6 | Evidence |
|---|----------|--------|----------|
| A | Voice introduction | **PASS** (real getUserMedia→MicCapture→VAD→Whisper path) | transcript "Hey, who are you? What do you do around here?"; Sable answered in character ("Walked this beat twenty years, before the reforms retired the force…") |
| B | Environmental knowledge | **PASS** | "There's a charging post out west of here, and the Charge Café does the same" — grounded in real places |
| C | Voice navigation to the café | **FAIL** (aborted mid-route) | root cause demonstrated AFTER the run and fixed (§16a: CafeSet1 corner clip on the n_lane2→n_cafe edge); isolated repros of the exact approach pass; not re-verified live (no further runs permitted) |
| D | Follow + cancel | follow **PASS**, cancel **FAIL** | Quill committed and physically moved toward the player; the spoken stop request got no reply within the 150 s window. **Root cause UNCONFIRMED**: the fixture transcribes cleanly service-side and the game-side flow passes in isolation (mock decisions) — that does NOT prove where the live failure originated; it remains an unresolved transient |
| E | Rooftop navigation | **FAIL** | transcript fragmented ("Please. Please go up." — the fixture's mid-sentence pause; fixture since fixed) and the walk stalled inside the café; root cause demonstrated and fixed (§16a: CafeTable2 blocked cafe_door→cafe_interior); the exact S7 walk (counter→roof over the west stairs) now passes in isolation |
| F | Interruption (barge-in) | **PASS** | loud speech during NPC speech → playback stopped, turn flagged, cancel path synchronous (0 ms) |
| G | NPC-to-NPC conversation | initiation/end **PASS**; "statements" check **FAIL (harness artifact)** | ash autonomously approached vireo ("social 95%, Vireo is 3.9 m away, compatibility 0.70"); the conversation demonstrably happened — H overheard its real model lines — but the check read the Observatory timeline, whose 90-event ring evicts `llm` events within ~10 s under the decision flood. Check fixed to read the participants' memories (authoritative state); not re-run live |
| H | Eavesdropping + provenance | **PASS** | sable (8 m away) recorded Ash's actual spoken lines with speaker + distance: 'Heard from others nearby (reported, not observed by you): Ash (~3.8 m away) said "Evening, Vireo."…' |
| I | Service failure → text fallback | **PASS** (4/4) | service stopped: UI honestly "connection unavailable", typed conversation still answered by the real model; restart detected |
| J | Hungarian | **PASS** (3/3) | REAL human speech (Commons recording) transcribed: "Jellegzetes ragodozó, Mely lopakodás, Vagy falkában vadászás." — Qwen4 interpreted it ("Huh — that one's slipped past my roast, friend…"); the reply was English, so the Hungarian TTS voice was correctly not required (routing logic verified separately) |

Also verified live in run #6: F-key conversation opening, provider badge `LLM: Qwen4-35B-A3B`, focus-aware
V (typing "v" in the field types "v", does not toggle the mic), MIC-button toggling, and voice-status
truthfulness.

**Post-run fixes (demonstrated root causes, isolated verification only — no further live runs):**
CafeSet1/n_setb detour, CafeTable2/cafe_mid_e detour (nav-graph), plus the earlier standstill-freeze
gravity fix. All verified by the deterministic navigation repros, not by a new live E2E run.

## 13. Latency measurements (run #6, real services, this VM under load)

| metric | target | actual |
|---|---|---|
| speech end → final transcription | ~1.5 s | A: 2800 ms, B: 2700 ms, J: 2083 ms (quiet-machine integration runs: 1.0–2.2 s; first call after idle is slower) |
| transcription → first visible LLM content | — | A: included below; reasoning model thinks first (inherent) |
| first validated sentence → first synthesized audio | — | B: 2733 ms, J: 1150 ms (say→first-audio; kokoro 0.6–1.0 s/sentence, piper-hu 0.1–0.14 s) |
| speech end → final NPC reply text | first audible 3–6 s | A: 7983 ms, B: 6817 ms, J: 11533 ms end-to-end text (model latency dominates: 4.1–9.5 s) |
| interruption → audio stopped | <150 ms | cancel path synchronous (0 ms measured in-page); gate adds 3 loud frames (~100–250 ms) |
| responsive sim/render during inference | yes | verified: the sim never blocks on the model (queue + streaming; tokens land on ticks) |
| ~60 FPS on the RTX 5060 Ti | target | **not measurable honestly here**: headless Chromium renders via SwiftShader (software). On the target machine, measure with `draum dev` + the `#perf` overlay. The scene is trivial for the 5060 Ti; Basalt owns ~14.6 GB of its VRAM |

## 14. RAM / VRAM (measured during run #6)

- VRAM: **14590 / 16311 MiB** used — the voice service is CPU-only and adds **no** VRAM; the figure is
  Basalt's (Qwen4-35B-A3B-NVFP4) + desktop.
- System RAM: **9067 / 28065 MiB** used (18.7 GB available) with everything running.
- Voice service resident: **1563 MiB** (whisper-small + kokoro + 3 piper voices + VAD; engines lazy-load).
- Game browser page: ~1663 MiB (chromium).
- Hardware: Ryzen 5 7500X3D (12 threads), RTX 5060 Ti 16 GB, 32 GB DDR5, Windows 11/WSL — matches the
  task target. STT/TTS run CPU-only by design (bounded ONNX threads: whisper 6, kokoro 3).

## 15. Startup and controls

```bash
cd /home/gergo/projects/draum-test
make setup          # once: voice venv + models (existing downloads are reused/copied, never re-fetched)
make voice-start    # detached voice service on 127.0.0.1:8791 (PID in .draum/run/voice.pid)
make proxy-start    # detached LLM proxy on 127.0.0.1:8731 -> Basalt :8080 (Basalt itself: untouched)
make dev            # draum dev — play live (studio)
# verification:
make check          # draum check
make test           # 65 regression tests
make test-voice     # real-service integration (needs voice-start)
make health         # voice + proxy + Basalt at a glance
make status         # what is running (project PIDs only)
make voice-stop / make proxy-stop   # stop ONLY project-owned services (PID-file scoped)
```

Port ownership is explicit: this project uses 8791 (voice) and 8731 (proxy); the Neon District service
(8790) and Basalt (8080) are never touched. Start scripts refuse to reuse a port owned by an unrelated
process; `proxy-start` adopts only a proxy whose cmdline is this project's `llm-proxy.mjs`.

| Input | Action |
| --- | --- |
| WASD / arrows / stick | move (gated while a panel is open) |
| Mouse / wheel | look / camera distance |
| Space / Shift | jump / sprint |
| **F** | talk to the nearest citizen |
| **V** | toggle microphone (focus-aware: typing V in the field types V) |
| **MIC button** | toggle microphone (works while the field is focused) |
| **Enter** (in panel) | send typed message |
| **Esc** (in panel) | close conversation + stop its audio |
| **O** | NPC Observatory |
| L / Q | day-night / quality |

Panel controls: NPC voice toggle, voice volume slider, mic language (auto/English/Magyar), live
transcription line, truthful voice status line, conversation history, provider badge.

## 16. Known limitations

- **Hungarian TTS quality** (Piper/espeak-ng): simple phrases intelligible, complex sentences degrade.
  Documented as PARTIAL support; STT-side Hungarian verified on real human speech.
- **Headless/software-GL environment**: this VM renders via SwiftShader (~7–8 CPU cores at full quality);
  the live E2E ran at LOW quality/480x300, and Chrome's audio thread could still starve under load —
  real-time fixture playback truncated intermittently, so most scenarios inject the fixture PCM through
  the ConversationVoice mic seam (everything downstream of the mic is the real pipeline; the REAL
  getUserMedia→MicCapture→WS path was demonstrated live in scenario A). On the target machine with the
  RTX 5060 Ti driving the display, this does not apply.
- **Reasoning-model latency**: Qwen4 thinks before speaking; first token 2–6 s is inherent. Mitigated by
  streaming + sentence-level TTS (first sentence spoken while the reply still streams) + cancellation.
- **VAD utterance splitting**: a natural pause > min-silence splits one sentence into two transcripts;
  the dialogue layer now JOINS fragments within a 0.9 s window and the service window is 700 ms — rare
  edge cases (long dramatic pauses) can still split.
- **NPC-to-NPC physical coordination**: an action proposed in a social conversation executes for the
  proposer only; the partner can agree/disagree verbally but does not physically co-execute.
- **Eavesdropping breadth**: nearby NPCs remember overheard sentences in short-term memory (bounded,
  provenance-labelled); no rumor propagation or long-term store (deferred by design).
- The user's two long-running `draum dev` servers (3090/3091) and one spinning headless-shell renderer
  (~75% CPU, 12 h old) belong to the user's session and were left untouched; the E2E used its own dev
  server on 3092.

## 16a. Root cause found and fixed: the standstill-freeze navigation bug

The live E2E runs exposed an NPC that agreed to a café visit, walked part of the route, then turned
around and reported failure. Investigation (isolated deterministic physics playtests, no voice/LLM —
`playtests/nav-cafe.test.js`):

- **Failure event**: the navigator's stuck detector fired (0.8 s without progress, one repath, then
  give-up) near the street centre — commitment cleared, failure honestly recorded. No teleport, no
  fake success.
- **Collision geometry**: clean — a direction sweep at the freeze point showed the character controller
  could move in ALL directions; only "Ground" collided.
- **Waypoint index / rb state**: node, rigid body, collider and engine placement all in sync; the
  controller's computed movement was `[0, ~0, 0]` while the velocity was correctly set.
- **The trigger**: the NPC's `physicsProcess` applied gravity UNCONDITIONALLY
  (`velocity.y += gravity*dt` every tick), so a grounded move carried a small downward translation.
  After a long standstill (e.g. standing through a conversation), Rapier's character controller
  rejected the whole down+horizontal translation — movement zeroed every tick until the stuck
  detector gave up. Proven directly: at the frozen state, the same velocity with `vy=0` moved
  0.038 m/tick; with the grounded `vy=-0.163` it moved 0.000.
- **Fix** (game-side, one block in `scripts/npc.js`): Godot-style gravity — accumulate only while
  airborne, clamp to ≤0 on the floor — exactly the pattern `plasma_player.js` already used. The NPC
  was the outlier.
- **Verification**: the conversation-context repro and six approach directions enter the café
  physically; the full 76-test suite (stairs, ramp, tower, crates, wandering) passed with the change.

### Two navigation-graph clips found by the same investigation (run #6, demonstrated + fixed)

With the freeze fixed, the live runs still showed two aborts whose geometry was measured against the
scene colliders and **reproduced in isolation** (`playtests/nav-cafe.test.js` repros):

1. **CaféSet1 corner clip (scenario C's abort)**: the edge `n_lane2(-12,-4.4) → n_cafe(-16,-6)` cuts
   the corner of the outdoor café seating `CafeSet1` (box x −13.8..−11.2, z −6.6..−5.0). Run #6's trace
   shows the NPC stuck exactly there (−14.1,−4.8), repathing into the same geometry, giving up and
   wandering home. **Fix**: detour waypoint `n_setb(-14.8,-4.5)`; the exact approach now passes twice.
2. **CafeTable2 block (scenario E's stall)**: the edge `cafe_door → cafe_interior` runs straight
   through `CafeTable2` (box x −17.1..−16.1, z −9.4..−8.4). An NPC inside the café (run #6 left
   Vireo at −14.3,−8) could not reach the door side and stalled. Isolated repro "counter → rooftop
   over the west stairs" FAILED before the fix, PASSES after. **Fix**: detour waypoint
   `cafe_mid_e(-15.2,-8.9)` (east of the tables, west of the lounge/pods).

Both fixes are nav-graph reroutes (the semantic layer) — no scene furniture was moved, no engine code
touched. All 10 navigation tests pass on the final tree.

## 17. Remaining defects (unresolved, stated honestly)

1. **D-stop live transient (run #6, scenario D)**: the spoken stop-follow request received no reply
   within the 150 s window. What IS established: the fixture transcribes cleanly service-side, and the
   game-side follow→stop flow passes in isolation with mock decisions. What is NOT established: where
   the live failure originated (LLM, queue moment, or the join/submit window under load). The passing
   isolation repro does NOT prove the attribution. **Root cause UNCONFIRMED — unresolved.**
2. **Full-suite `fetch failed` on the final tree**: two consecutive full-suite invocations died before
   any test with a CLI/server connection error while targeted runs on the same tree passed.
   **Unresolved; environmental; not worked around** (per instruction, no further debugging).
3. **Run #3's "turns-0" social anomaly**: an NPC was observed `phase=talking, turns=0` once (run #3,
   mis-staged partner). Never reproduced since; a 6 s safety valve (`the conversation never got under
   way`) exists so the state cannot stick open. **Unexplained.**
4. **Model agreement without action**: under temperature 0.8 the model sometimes agrees in words and
   proposes no action (seen in runs #4–#6 for café/rooftop requests). The strengthened prompt reduces
   but does not eliminate it; the game never fakes the action. A live player can simply ask again.
5. **Voice fixture playback truncation on this VM**: Chrome's audio thread starves under the software
   rendering load, truncating real-time BufferSource playback (the real mic path still demonstrated
   recognition in runs #5/#6). Environmental; does not apply on the target machine.
6. **Observatory timeline retention**: the 90-event ring holds ~10–15 s of activity under the decision
   flood — conversation evidence scrolls out quickly. Raising it is a product decision, not taken.
7. **Hungarian TTS quality** (Piper/espeak-ng phonemization): PARTIAL support, as documented in §11.
8. The Iteration-4 defects that remain: ambiguous target resolution (café vs café roof), no real clock
   for "on shift", NPCs pass through each other by design.

## 17a. Review of all changes introduced during live runs #1–6

Every change made while chasing the live runs, with its justification and final state:

**KEPT — demonstrated root-cause fixes (each reproduced in isolation, then fixed, then verified):**
- `scripts/npc.js`: Godot-style gravity (airborne-only accumulation) — standstill-freeze, §16a.
- `scripts/ai/nav-graph.js`: kerb-lane reroute of the sidewalk spines (holo/planter/vending/lamp
  colliders), `n_setb` detour (CaféSet1 corner clip), `cafe_mid_e` detour (CafeTable2 block) — §16a.
- `scripts/npc.js` + `scripts/ai/social.js`: the invitation model (`evaluateInvitation`, meeting-time
  gate, decline→stop-chase+release, approach-awareness so a receiver stops routine autonomy) — this is
  the specified feature, not tuning.
- `.tools/voice/voiceproc`: multilingual STT default, Piper Hungarian voices + VoiceRegistry routing,
  per-session language control, and the flush race fix (in-flight transcription awaited before close).
- `.tools/llm-proxy.mjs`: upstream timeout 60 s → 120 s — structural alignment: the game client waits
  120 s (`config.timeoutMs`) while the proxy cut the connection at 60 s, turning slow-model turns into
  spurious "thought was lost" endings.
- `scripts/ai/inference-queue.js` + `scripts/ai/config.js`: background overload guard (skip reflection
  when ≥3 pending) and `backgroundCooldownS` 25 → 90 — demonstrated flooding: one live run submitted
  113 requests (35 dropped, 47 cancelled) and starved the player/npc tiers.
- `scripts/dialogue-ui.js`: utterance-join window (0.9 s → 1.6 s) — demonstrated mid-sentence splits
  submitted as fragments ("Could you go up to the cha-"); 1.6 s covers the recognizer's latency
  variance under load. Identical/similar repeats are still dropped.
- Voice-service VAD `min_silence` 400 → 700 ms — demonstrated: natural mid-sentence pauses split
  utterances at 400 ms.
- Fixtures: en-02 comma removed, en-05 rephrased ("Please go up to the roof of the Charge Café.") —
  both round-trip as single clean utterances service-side; the old texts paused mid-sentence.

**REVERTED — speculative tuning (no demonstrated failure behind them; restored to Iteration-4 values):**
- Socializing decay −0.04/s → −0.02/s and satisfaction floor 0.3 → 0.25: a hypothesis about "live
  conversations too short" that the run-#5 evidence never actually proved (the demonstrated cause was
  staging). Both reverted; social tests pass on the reverted values.
- E2E harness retries (re-ask on navigation abort, ×2 rooftop retries, Hungarian retry): removed —
  retries conceal unreliable behavior instead of measuring it. The harness now makes ONE attempt per
  scenario and captures the runtime state on failure.

**Harness-only measurement changes (game behavior untouched):** spoken-turn wait windows sized for a
reasoning model on a loaded VM (transcript 45→90 s, reply 120→150 s — measurement windows, not game
timeouts); speech-idle wait before injection (so a scripted turn never accidentally barges in); the
G-statements check reads the participants' memories instead of the Observatory ring (see §12 — the
ring's 90-event retention evicts `llm` events within ~10 s; the criterion "the real model produced the
dialogue" is unchanged and was independently evidenced by H's overheard lines).

**Conversation timeouts, explicitly:** no game-code conversation timeout was added or changed except
the 6 s never-under-way safety valve (§17 item 3) and the pre-existing 30 s approach timeout. The
approach timeout and the queue's 120 s client timeout are Iteration-4 values, unchanged.

## 18. Manual acceptance checklist (requires a human with a real microphone)

The live harness proved the pipeline with synthetic mic input; a real voice needs a person. Prerequisites:

```bash
cd /home/gergo/projects/draum-test
make setup          # once per machine (venv + models; already done here)
make voice-start    # voice service on 127.0.0.1:8791
make proxy-start    # LLM proxy on 127.0.0.1:8731 -> Basalt :8080 (Basalt must be up)
make health         # all three green
make dev            # studio; open http://127.0.0.1:3090 (or the printed port)
```

1. Walk to any citizen, press **F**. The panel shows the name/role and `LLM: Qwen4-35B-A3B`.
2. Press **V** (or the MIC button). Grant microphone permission. Status: *Listening…* — the status
   line must never say Listening/Speaking unless that subsystem is actually active.
3. Speak: *"Hey, who are you?"* → *Speech detected…* → *Transcribing…* → your words appear in the
   transcription line → the NPC replies as text AND speaks it from its physical position. (A)
4. While it speaks, say something else → its audio stops within ~150 ms, status flashes *Interrupted*,
   your new words are transcribed and answered. (F)
5. Speak: *"Can you go to the Charge Café?"* → watch it physically walk there (through the door, no
   teleporting); the Observatory (O) shows the movement events and the real outcome. (C)
6. Speak: *"Follow me."* → walk around → it follows. Speak: *"Stop following me."* → it stops. (D)
7. Speak: *"Please go up to the roof of the Charge Café."* → it climbs the west stairs to the roof. (E)
8. Let two citizens talk to each other (or wait for it): stand near them → their conversation is
   audible and quiets with distance; the Observatory shows partner, initiation reason, turns and the
   overheard memories of nearby citizens. (G, H)
9. Set mic language to *Magyar*, speak Hungarian → transcription is Hungarian; the reply is spoken —
   judge the Hungarian TTS quality honestly (PARTIAL support: simple phrases intelligible, complex
   sentences degrade — Piper/espeak-ng limit). (J)
10. `make voice-stop` → the panel status reads *voice: connection unavailable (text works)*; typing
    still works against the real model. `make voice-start` → status recovers. (I)
11. Type the letter `v` in the input field → it must TYPE "v", never toggle the mic.

Known rough edges to expect (see §17): the model sometimes agrees in words without acting (ask again);
one live transient (spoken stop-follow without a reply) is unconfirmed and may recur under load; the
full-suite CLI connection error (`fetch failed`) is environmental and unrelated to gameplay.

## 19. Recommended next iteration

1. **PostgreSQL + embeddings**: persist the bounded short-term memory (conversations, commitments,
   overheard-with-provenance) into long-term NPC memory; the memory module's interfaces are shaped for it.
2. **Real clock + schedules**: hour-gated shifts make "on shift" real; social conversations get natural
   windows (after-work chat, café rush).
3. **Mission/economy loop**: the autonomy (navigate, charge, follow, socialize) needs goals worth having —
   a light economy gives NPC-to-NPC requests physical stakes.
4. **Voice hardening on real hardware**: AEC verification with a real mic/speaker pair, push-to-talk
   option, per-NPC voice volume, a better Hungarian TTS model when one exists.
5. **Navigation hardening**: auto-generated waypoint graphs from collision geometry; dynamic repathing
   when the player blocks a route.
