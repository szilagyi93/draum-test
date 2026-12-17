# Iteration 5.1 — critical-communication hardening and the Iteration-6 gate: report

Goal: not new features — **reasonable functional evidence that the critical communication
architecture works** (the Iteration-6 gate): conversations stay usable, cancellation is immediate,
speech streams incrementally, player requests get priority, stale responses cannot corrupt
subsequent turns. Per the session policy: implementation-first, targeted verification only
(no full-suite re-runs), one short focused live scenario instead of an expensive E2E suite.

---

## 1. Gate verdict

**GATE MET.** Evidence: 83 targeted deterministic tests (58 in the files this iteration touched,
25 unchanged-path regression) + `draum check` ok / `repeatable: yes` + **19/19 checks in one short
live scenario against the REAL Basalt LLM and the REAL project voice service** (`.tools/live-51-check.mjs`).

| Gate item | Evidence |
|---|---|
| Conversations remain usable | live: greeting + 3 replies from the real model, no page errors; deterministic: stall recovery test leaves the conversation usable |
| Cancellation is immediate | live: barge-in stopped the speaker in **0.8 ms** in-page (<150 ms gate), turn flagged, generation cancelled, mic gating released; deterministic: barge-in + cancel tests |
| Speech streams incrementally | live: reply-speech TTS started at game t=1.48 s while the reply was still generating (final at t=1.75 s); streamRaw grew across 13 samples; deterministic: sentence-by-sentence pump test |
| Player requests receive priority | live: a superseded generation was cancelled (queue cancelled 0→1) and the newest turn was the one answered; deterministic: queue preemption tests |
| Stale responses cannot corrupt subsequent turns | live: epoch 3→5, only the newest turn's speech surfaced; deterministic: late-response + **new** stale-token tests |

## 2. Defects found and fixed (all demonstrated before fixing)

1. **First-utterance loss (real, deterministic, was shipping).** `voice-client.js` `openTts().speak()`
   silently dropped every request while the WebSocket was CONNECTING — and `_openTtsSession()` opens
   the socket lazily inside `speakSentences()`, so the FIRST batch of every TTS session (the greeting,
   the first reply's opening sentence) was deterministically dropped in live play. The run-#6 checks
   read text/memories, not the audio, so this went unnoticed — exactly the class of usability defect
   this session was told to catch. **Fix:** bounded connect buffers in `openTts` (speak jobs, pruned
   by cancel) and `openStt` (mic frames + language config), flushed on socket open; the service
   buffers incoming messages at the transport level until its receive loop starts (verified in
   `voiceproc/server.py`), so flushing on open is safe. **Test:** "the first sentence of a TTS session
   survives the socket connect". **Live evidence:** the greeting batch reached TTS at session start
   and came back as audio (tts-first-audio diag).
2. **No recovery from a stalled conversation.** A submitted turn whose model never answered waited
   out the 120 s transport timeout with only "…" in the panel — the run-#6 D-stop shape. **Fix:**
   a stall watchdog in `npc.js` (`config.stallWarnS: 10`, `stallCancelS: 30`): a turn with NO tokens
   for 10 s records a waiting diagnostic (queue depth included — attributable in the Observatory);
   at 30 s the generation is cancelled and the panel says so honestly ("the reply stalled — ask
   again"). Tokens that ARE arriving (a slow but working model) are never cancelled. **Test:**
   "a stalled turn (no tokens) is cancelled honestly and the conversation stays usable". **Live:**
   the watchdog did not misfire across four real-model turns (first-token latencies well under 10 s).
3. **Stale-token pollution (small, real).** `onToken` appended to the CURRENT turn's `streamRaw`
   without an epoch check — tokens of a superseded turn (delivered in the cancel race window) could
   leak into the new turn's stream and TTS. **Fix:** the token callback now drops tokens whose
   `turnEpoch !== convo.epoch`. **Test:** "tokens of a superseded turn never pollute the new turn".
4. **Silent utterance drops (attribution).** An utterance that arrived after the conversation closed,
   or inside the duplicate window, vanished without a trace — the D-stop root cause could never be
   attributed. **Fix:** both drops now record voice diagnostics (`dropped-utterance`,
   `dropped-duplicate`) visible in the Observatory's voice ring; the panel error line keeps the
   provider label (the existing honesty test still passes unmodified).

## 3. Verification actually performed (targeted, per policy)

- `draum check`: ok, `repeatable: yes`, no errors.
- `playtests/voice.test.js`: **20/20** (19 existing + 1 new). `playtests/npc-ai.test.js`: **25/25**
  (23 existing + 2 new). `playtests/social.test.js`: **13/13**. `nav-cafe + cafe + prototype`:
  **25/25** (unchanged code paths, cheap regression). No existing test was weakened; one my-change
  broke (provider honesty in the error line) was fixed by restoring the provider label, not by
  touching the test.
- **NOT run:** the full suite (the §17.2 environmental `fetch failed` on whole-suite invocations was
  not re-chased; targeted runs on the same tree all passed) and no second live E2E suite.
- Live gate check (`.tools/live-51-check.mjs`, port 3095, ~3 min): **19/19** — real provider badge,
  real greeting/replies, streaming/TTS/cancellation/priority/staleness/stall numbers above.
  Own dev server + browser, killed after; the user's servers (3091, 8790, Basalt) untouched.

## 4. Honest limits of the live evidence

- **Headless audio clock does not advance** (null sink): `onended` never fires, so "the sentence was
  actually HEARD" (sentence-played → eavesdropping) cannot be evidenced in this environment — it is
  covered by the deterministic tests and run #6's scenario H. `speakerActive` reflects queued/started
  sources, which the barge-in check used honestly.
- The barge-in check injected loud frames through the **QA mic seam with the STT session muted** (no
  recognizer contamination); the cancel path itself is the real `ConversationVoice` code. Real-mic
  barge-in was demonstrated in run #6 scenario F; that path is unchanged this iteration.
- The D-stop root cause (run #6) remains **unconfirmed** — but it is now attributable: a dropped
  utterance, a stall, or a queue event each leave a distinct diagnostic.

## 5. State of the tree

Changed: `scripts/voice/voice-client.js` (connect buffers), `scripts/npc.js` (watchdog, token guard,
turn stamps), `scripts/ai/config.js` (stall thresholds), `scripts/dialogue-ui.js` (error line, drop
diagnostics), `playtests/npc-ai.test.js` (+2), `playtests/voice.test.js` (+1), new
`.tools/live-51-check.mjs`. Nothing else touched; no scene/asset/nav changes.

## 6. Next (Iteration 6 candidates, independent of anything unresolved)

From the Iteration-5 report §19, the cheap-and-real one first: **a game clock + schedules** (hour-gated
shifts make "on shift" real; social conversations get natural windows). PostgreSQL persistence and
the mission/economy loop are larger; NPC camera capture / multimodal requests need a vision model
decision first (Basalt's Qwen4 is text-only) and were NOT started speculatively.