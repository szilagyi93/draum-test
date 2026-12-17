// Plasma City — player-conversation voice orchestrator (Iteration 5).
//
// Ported from the Neon District ConversationVoice to this project's style and
// extended for multi-speaker playback:
//
//   - conversation lifecycle: open/close with EPOCH stamps; every utterance,
//     transcript and audio chunk carries the epoch, so stale audio or
//     transcripts from a previous conversation can never leak into a new one;
//   - microphone gating: frames reach the STT service only while the
//     conversation NPC is NOT speaking (echo protection layer #2 on top of the
//     browser's echoCancellation); a pre-roll ring buffer keeps the last ~0.7 s
//     so a barge-in is never clipped;
//   - barge-in: a local energy gate (sustained RMS above an elevated threshold)
//     stops THIS speaker's playback immediately (<150 ms), cancels its pending
//     TTS and its LLM generation, and flushes the pre-roll to the STT session.
//     Other NPCs' conversations are untouched;
//   - echo guards: a transcript that merely repeats what the NPC just said
//     (the mic caught its own voice) is dropped, never submitted;
//   - duplicate-submission guard: the same utterance twice within a short
//     window is submitted once;
//   - delivery accounting: per-sentence played tracking (conservative — an
//     interrupted response is never counted as fully heard).
//
// The class never touches the simulation directly: everything crosses the
// callback boundary.

import { splitSentences } from './sentence-split.js';
import { config } from '../ai/config.js';

// Barge-in energy gate tuning: frames arrive ~85 ms apart (4096-sample
// ScriptProcessor blocks, decimated to 16 kHz). Three consecutive
// above-threshold frames ≈ 256 ms of sustained energy — well inside the
// perceptual barge-in window — while a single residual echo spike cannot
// trigger it.
const BARGE_FRAMES_NEEDED = 3;
const PREROLL_FRAMES_DEFAULT = 12; // ~1 s of mic history kept for the pre-roll
const INTERRUPTED_FLASH_MS = 1200;
const DUPLICATE_WINDOW_MS = 1500;
const ECHO_SIMILARITY = 0.75;

/** Configurable pre-roll depth (frames ≈ 85 ms each): config.voice.prerollFrames. */
function prerollFrames() {
  const v = config.voice || {};
  const n = v.prerollFrames;
  return Number.isFinite(n) && n > 0 ? Math.min(60, Math.round(n)) : PREROLL_FRAMES_DEFAULT;
}

/** Normalise text for duplicate/echo comparison (lowercase, no punctuation). */
function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Token-set similarity (Jaccard) — cheap, good enough for echo/dup guards. */
function similarity(a, b) {
  const ta = new Set(normalize(a).split(' ').filter(Boolean));
  const tb = new Set(normalize(b).split(' ').filter(Boolean));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export class ConversationVoice {
  /**
   * @param client VoiceServiceClient
   * @param mic MicCapture
   * @param playback SpeechPlayback
   * @param callbacks { onStateChange, onPlayerUtterance, onBargeIn, onNpcSentencePlayed,
   *                   onDiag, getSpeakerId, isMicEnabled, isNpcVoiceEnabled,
   *                   isServiceAvailable, cancelSpeech(npcId), interruptLlm(npcId),
   *                   recentSpeech(npcId) -> [sentences recently spoken] }
   */
  constructor(client, mic, playback, callbacks) {
    this.client = client;
    this.mic = mic;
    this.playback = playback;
    this.cb = callbacks;

    this.state = 'idle';
    this.epoch = 0;
    this.micSession = 0;
    this.sttHandle = null;
    this.micActive = false;
    this.thinking = false;
    this.transcribing = false;
    this.speechDetected = false;
    this.micError = null;
    this.virtualMic = false;

    // barge-in gate
    this.aboveThresholdRun = 0;
    this.ringBuffer = [];
    this.npcSpeaking = false;
    this.interruptedFlashUntil = 0;
    this._interruptTimer = null;

    // duplicate-submission guard
    this._lastSubmit = { text: '', at: 0 };
    // delivery accounting per response stream
    this.trackers = new Map(); // streamId -> { sentences:[{seq,text,played}], epoch, ended, interrupted }
  }

  // --- lifecycle --------------------------------------------------------------

  get currentEpoch() {
    return this.epoch;
  }

  /** Open (or reopen) the voice side of a conversation. */
  async openConversation() {
    this.epoch++;
    this._lastSubmit = { text: '', at: 0 };
    this.thinking = false;
    this.transcribing = false;
    this.speechDetected = false;
    this.aboveThresholdRun = 0;
    this.ringBuffer = [];
    this.trackers.clear();
    this._clearFlash();
    if (!this.cb.isServiceAvailable()) {
      this._setState('unavailable');
      return;
    }
    if (this.cb.isMicEnabled()) await this.openMicSession();
    this._recompute();
  }

  /** Close everything: release mic, stop this conversation's audio, cancel work. */
  closeConversation(speakerId) {
    this.micSession++;
    this.epoch++;
    this.sttHandle?.close();
    this.sttHandle = null;
    if (!this.virtualMic) this.mic.stop();
    this.micActive = false;
    this.playback.stopSpeaker(speakerId);
    this.ringBuffer = [];
    this.aboveThresholdRun = 0;
    this.npcSpeaking = false;
    this.thinking = false;
    this.transcribing = false;
    this.speechDetected = false;
    this.trackers.clear();
    this._setState('idle');
  }

  async openMicSession() {
    if (this.sttHandle || !this.cb.isServiceAvailable()) return;
    const session = ++this.micSession;
    const epoch = this.epoch;
    const current = () => session === this.micSession && epoch === this.epoch;
    if (this.virtualMic) {
      this.micActive = true; // QA seam: frames are injected via handleMicFrame
    } else {
      try {
        await this.mic.start();
        if (!current()) return;
      } catch (e) {
        if (!current()) return;
        this.mic.stop();
        // denied/unavailable: surface it, stay text-only — never crash, never
        // mark the whole voice system unavailable because of the mic
        this.micError = e?.kind ? e : { kind: 'failed', message: String(e?.message || e) };
        this.micActive = false;
        this._recompute();
        return;
      }
    }
    this.micError = null;
    this.micActive = true;
    const { handle, ready } = this.client.openStt({
      onVad: (state) => {
        if (!current()) return; // stale VAD from a previous conversation
        if (state === 'speech_start') {
          this.speechDetected = true;
          this._recompute();
        } else if (state === 'speech_end') {
          this.speechDetected = false;
          this.transcribing = true;
          this._recompute();
        }
      },
      onTranscript: (text, meta) => {
        if (!current()) return; // stale transcript
        this.transcribing = false;
        this.speechDetected = false;
        const trimmed = String(text || '').trim();
        if (!trimmed) {
          this._recompute();
          return;
        }
        // echo guard: the mic caught the NPC's own voice — not a player utterance
        const recent = this.cb.recentSpeech?.(this.cb.getSpeakerId?.()) || [];
        for (const s of recent) {
          if (similarity(trimmed, s) >= ECHO_SIMILARITY) {
            this.cb.onDiag?.({ kind: 'stt-echo-dropped', latencyMs: meta.latencyMs, detail: trimmed.slice(0, 60) });
            this._recompute();
            return;
          }
        }
        // duplicate-submission guard
        const now = nowMs();
        if (normalize(trimmed) === normalize(this._lastSubmit.text) && now - this._lastSubmit.at < DUPLICATE_WINDOW_MS) {
          this.cb.onDiag?.({ kind: 'stt-duplicate-dropped', latencyMs: meta.latencyMs, detail: trimmed.slice(0, 60) });
          this._recompute();
          return;
        }
        this.cb.onDiag?.({ kind: 'stt', latencyMs: meta.latencyMs, detail: `${trimmed.length} chars lang=${meta.language || '?'}` });
        this.cb.onPlayerUtterance?.(trimmed, meta);
        this._recompute();
      },
      onError: (message) => {
        if (!current()) return;
        this.cb.onDiag?.({ kind: 'service', latencyMs: 0, detail: `stt: ${message}` });
      },
      onClose: () => {
        if (!current()) return;
        this.micSession++;
        if (!this.virtualMic) this.mic.stop();
        // service dropped mid-conversation: degrade to text-only, stay usable
        this.sttHandle = null;
        this.micActive = false;
        this._recompute();
      },
    });
    this.sttHandle = handle;
    const ok = await ready;
    if (!current()) return;
    if (!ok) {
      this.micSession++;
      handle.close();
      this.sttHandle = null;
      this.micActive = false;
      if (!this.virtualMic) this.mic.stop();
      this.cb.onDiag?.({ kind: 'service', latencyMs: 0, detail: 'stt session never became ready' });
    }
    this._recompute();
  }

  /** QA seam: virtual microphone mode (frames injected via handleMicFrame). */
  setVirtualMic(on) {
    this.virtualMic = !!on;
  }

  async setMicEnabled(on) {
    if (on) {
      if (!this.micActive && this.sttHandle === null && this.epoch > 0 && this.cb.isServiceAvailable()) {
        await this.openMicSession();
      }
    } else {
      this.micSession++;
      this.sttHandle?.close();
      this.sttHandle = null;
      if (!this.virtualMic) this.mic.stop();
      this.micActive = false;
      this.transcribing = false;
      this.speechDetected = false;
      this._recompute();
    }
  }

  /** Set the STT language ('auto'|'en'|'hu') on the live session. */
  setSttLanguage(lang) {
    this.sttHandle?.setLanguage?.(lang);
  }

  // --- input --------------------------------------------------------------------

  /**
   * Mic frame/level entry point (real mic or QA-injected fixture frames):
   * echo-protection gate + barge-in energy detector.
   */
  handleMicFrame(pcm16, rms) {
    if (this.epoch === 0 || !this.micActive) return;
    this.ringBuffer.push(pcm16);
    if (this.ringBuffer.length > prerollFrames()) this.ringBuffer.shift();

    if (this.npcSpeaking) {
      // Echo protection: do NOT forward frames while the conversation NPC
      // talks; run the barge-in gate instead.
      const threshold = this.cb.sensitivity ?? 0.075;
      this.aboveThresholdRun = rms >= threshold ? this.aboveThresholdRun + 1 : 0;
      if (this.aboveThresholdRun >= BARGE_FRAMES_NEEDED) {
        this.aboveThresholdRun = 0;
        this.triggerBargeIn();
      }
      return;
    }
    this.aboveThresholdRun = 0;
    this.sttHandle?.sendFrame(pcm16);
  }

  triggerBargeIn() {
    const t0 = nowMs();
    const speakerId = this.cb.getSpeakerId?.();
    // 1. stop THIS speaker's playback immediately (Web Audio only — <150 ms)
    this.playback.stopSpeaker(speakerId);
    // 2. cancel the speaker's pending TTS + LLM generation (conversation side)
    this.cb.cancelSpeech?.(speakerId);
    this.cb.interruptLlm?.(speakerId);
    // 3. flush the pre-roll so the first words of the interruption are heard
    for (const f of this.ringBuffer) this.sttHandle?.sendFrame(f);
    this.ringBuffer = [];
    // 4. accounting + notification
    this.cb.onDiag?.({ kind: 'bargein', latencyMs: nowMs() - t0, detail: 'speech' });
    this._flashInterrupted();
    this.cb.onBargeIn?.('speech');
    this._recompute();
  }

  /** The player typed/sent while the NPC was speaking: interrupt the same way. */
  typedInterrupt() {
    const speakerId = this.cb.getSpeakerId?.();
    if (!this.playback.speakerActive(speakerId) && !this.npcSpeaking) return false;
    this.playback.stopSpeaker(speakerId);
    this.cb.cancelSpeech?.(speakerId);
    this.cb.interruptLlm?.(speakerId);
    this._flashInterrupted();
    this.cb.onBargeIn?.('typed');
    this._recompute();
    return true;
  }

  /** Notify the orchestrator that the conversation NPC's audio started/ended. */
  setNpcSpeaking(speaking) {
    if (this.npcSpeaking === speaking) return;
    const wasSpeaking = this.npcSpeaking;
    this.npcSpeaking = speaking;
    if (!speaking) this.aboveThresholdRun = 0;
    // Iteration 6 (package C): when the NPC STOPS talking, the mic history
    // buffered during their speech reaches STT — quiet overlap ("um,
    // excuse me…") that never reached barge-in energy no longer loses its
    // first syllable. Configurable: config.voice.prerollFlushOnResume.
    if (wasSpeaking && !speaking) this._flushPreroll('resume');
    this._recompute();
  }

  /** Deliver the buffered pre-roll to the STT session and account for it. */
  _flushPreroll(reason) {
    if (!this.ringBuffer.length) return;
    const v = config.voice || {};
    if (reason === 'resume' && v.prerollFlushOnResume === false) return;
    const frames = this.ringBuffer.splice(0);
    for (const f of frames) this.sttHandle?.sendFrame(f);
    this.cb.onDiag?.({ kind: 'preroll-' + reason, latencyMs: 0, detail: frames.length + ' frames flushed' });
  }

  // --- thinking / state ------------------------------------------------------------

  markThinking() {
    this.thinking = true;
    this._recompute();
  }

  clearThinking() {
    this.thinking = false;
    this._recompute();
  }

  _flashInterrupted() {
    this.interruptedFlashUntil = nowMs() + INTERRUPTED_FLASH_MS;
    if (this._interruptTimer) clearTimeout(this._interruptTimer);
    this._interruptTimer = setTimeout(() => {
      this.interruptedFlashUntil = 0;
      this._recompute();
    }, INTERRUPTED_FLASH_MS);
  }

  _clearFlash() {
    this.interruptedFlashUntil = 0;
    if (this._interruptTimer) {
      clearTimeout(this._interruptTimer);
      this._interruptTimer = null;
    }
  }

  /** True while the "Interrupted" flash is showing. */
  get flashActive() {
    return nowMs() < this.interruptedFlashUntil;
  }

  _setState(next) {
    if (this.state === next) return;
    this.state = next;
    this.cb.onStateChange?.(next);
  }

  _recompute() {
    if (this.flashActive) {
      this._setState('interrupted');
      return;
    }
    const wantsVoice = this.cb.isMicEnabled() || this.cb.isNpcVoiceEnabled?.();
    if (wantsVoice && !this.cb.isServiceAvailable()) {
      this._setState('unavailable');
      return;
    }
    if (this.epoch === 0) {
      this._setState('idle');
      return;
    }
    if (this.npcSpeaking || this.playback.speakerActive(this.cb.getSpeakerId?.())) {
      this._setState('speaking');
      return;
    }
    if (this.thinking) {
      this._setState('thinking');
      return;
    }
    if (this.micError) {
      this._setState('mic-error');
      return;
    }
    if (this.micActive && this.sttHandle) {
      if (this.transcribing) this._setState('transcribing');
      else if (this.speechDetected) this._setState('speech');
      else this._setState('listening');
      return;
    }
    this._setState('mic-off');
  }

  // --- delivery accounting -----------------------------------------------------------

  /** Register a response's sentences for conservative "actually heard" tracking. */
  beginTracker(streamId, sentences, epoch) {
    this.trackers.set(streamId, {
      sentences: sentences.map((text, seq) => ({ seq, text, played: false })),
      epoch,
      ended: false,
      interrupted: false,
    });
  }

  markPlayed(streamId, seq) {
    const t = this.trackers.get(streamId);
    if (!t || t.epoch !== this.epoch) return;
    const s = t.sentences.find((x) => x.seq === seq);
    if (s) s.played = true;
  }

  endTracker(streamId) {
    const t = this.trackers.get(streamId);
    if (t) t.ended = true;
  }

  interruptTracker(streamId) {
    const t = this.trackers.get(streamId);
    if (t && !t.interrupted) t.interrupted = true;
  }

  /** Outcome of one response's delivery: played | partial | interrupted | unspoken. */
  trackerOutcome(streamId) {
    const t = this.trackers.get(streamId);
    if (!t) return 'unspoken';
    const spoken = t.sentences.filter((s) => s.played);
    if (t.interrupted) return spoken.length ? 'interrupted' : t.sentences.length ? 'interrupted' : 'unspoken';
    if (t.ended) return t.sentences.every((s) => s.played) ? 'played' : 'partial';
    return spoken.length ? 'partial' : 'unspoken';
  }

  /** Sentence splitting re-exported for the speak path. */
  static splitSentences(text) {
    return splitSentences(text);
  }

  dispose() {
    this.closeConversation(this.cb.getSpeakerId?.());
    if (this._interruptTimer) clearTimeout(this._interruptTimer);
  }
}

function nowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}