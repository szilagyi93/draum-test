import { Node3D } from 'draum';
import * as THREE from 'three';
import { config } from './ai/config.js';
import { VoiceServiceClient } from './voice/voice-client.js';
import { MicCapture } from './voice/mic-capture.js';
import { SpeechPlayback } from './voice/speech-playback.js';
import { ConversationVoice } from './voice/conversation-voice.js';
import { splitSentences } from './voice/sentence-split.js';
import { voiceForSpeech } from './voice/voice-profiles.js';

/**
 * Voice: the shared voice I/O system (Iteration 5) — one owner of the mic
 * capture, the voice-service sessions (STT/TTS), the spatial playback and the
 * player-conversation voice state machine. The dialogue UI, the NPCs and the
 * Observatory reach it through `tree.find('Voice')`, exactly like the Brain.
 *
 * Audio is self-contained: one AudioContext (created on the first user
 * gesture, browsers require one), an AudioListener tracked from `tree.camera`
 * every frame, and a PannerNode per speaking NPC at its physical position —
 * NPC voice is spatial: distance attenuation and stereo placement come from
 * the panner, so a conversation across the street is quiet and a conversation
 * next to the player is clear.
 *
 * Fault-tolerant: no engine audio (headless), no service, or a denied mic all
 * degrade to text-only with an honest status — never a crash, never a fake
 * "Listening"/"Speaking" state.
 */
export class VoiceManager extends Node3D {
  ready() {
    const v = config.voice;
    this.client = new VoiceServiceClient();
    this.ctx = null; // lazily created on the first gesture (ensureAudio)
    this.playback = null;
    this._listenerVec = new THREE.Vector3();
    this._fwdVec = new THREE.Vector3();
    this._upVec = new THREE.Vector3();
    this._quat = new THREE.Quaternion();
    this.mic = new MicCapture(
      {
        onFrame: (pcm16, rms) => this.voice.handleMicFrame(pcm16, rms),
        onError: (err) => {
          this.noteDiag('mic', 0, `${err.kind}: ${err.message}`);
        },
        onEnded: (reason) => this.noteDiag('mic', 0, reason),
      },
      this.ctx,
    );

    this.currentNpcId = null; // who the player is talking to (spatial anchor)
    this.micEnabled = false; // UI toggle (V); persists across conversations
    this.npcVoiceEnabled = v.npcVoice !== false;
    this.volume = v.volume ?? 0.9;
    this.sttLanguage = v.sttLanguage || 'auto';

    // public handler slots (the DialogueUI assigns them)
    this.onPlayerUtterance = null; // (text, meta) => void
    this.onBargeIn = null; // (kind) => void
    this.onStateChange = null; // (state) => void

    this.voice = new ConversationVoice(this.client, this.mic, this.playback || NULL_PLAYBACK, {
      sensitivity: v.sensitivity,
      isServiceAvailable: () => this.client.available,
      isMicEnabled: () => this.micEnabled,
      isNpcVoiceEnabled: () => this.npcVoiceEnabled,
      getSpeakerId: () => this.currentNpcId,
      recentSpeech: (npcId) => this._recentSpeech(npcId || this.currentNpcId),
      cancelSpeech: (npcId) => this.cancelSpeech(npcId),
      interruptLlm: (npcId) => this._interruptNpcLlm(npcId),
      onStateChange: (s) => this.onStateChange?.(s),
      onPlayerUtterance: (text, meta) => {
        this.stats.lastTranscript = text;
        this.stats.lastTranscriptCount++; // repeats of the same words must stay countable
        this.stats.lastSttMs = meta.sttMs || 0;
        this.onPlayerUtterance?.(text, meta);
      },
      onBargeIn: (kind) => {
        this.stats.interruptions++;
        // the orchestrator also records a 'bargein' diag with the cancel-path
        // duration; no duplicate here
        this.onBargeIn?.(kind);
      },
      onDiag: (d) => this.noteDiag(d.kind, d.latencyMs, d.detail),
    });

    // TTS session state
    this.ttsHandle = null;
    this.ttsOpening = null;
    this.streams = new Map(); // streamId -> { npcId, gen, sentences, ended }
    this.npcGen = new Map(); // npcId -> speak generation (stale-audio guard)
    this.npcStreams = new Map(); // npcId -> Set<streamId>
    this._recent = new Map(); // npcId -> [{ text, t }] recently spoken (echo guard)
    this._streamSeq = 0;
    this.diagnostics = []; // bounded ring of voice latency/op entries
    this.stats = { interruptions: 0, lastTranscript: '', lastTranscriptCount: 0, lastSttMs: 0 };
    this._healthT = 0;
    this._probe();
    // browsers keep audio off until the first trusted gesture: arm a one-shot
    // unlock so autonomous NPC conversations become audible as soon as the
    // player touches keyboard/mouse (same policy the engine applies to sounds)
    if (typeof window !== 'undefined' && window.addEventListener) {
      const unlock = (ev) => {
        if (!ev || ev.isTrusted) this.ensureAudio();
      };
      window.addEventListener('keydown', unlock, { once: true });
      window.addEventListener('pointerdown', unlock, { once: true });
    }
  }

  exitTree() {
    try {
      this.voice.dispose();
      this.ttsHandle?.close();
      this.mic.stop();
      this.playback?.dispose();
    } catch {
      /* teardown best-effort */
    }
  }

  _createPlayback() {
    return new SpeechPlayback(this.ctx, {
      volume: this.volume,
      audibleRadius: config.voice.audibleRadius,
      rolloff: config.voice.rolloff,
      onChunkPlayed: (meta) => this._onSentencePlayed(meta),
      onChunkCancelled: (meta) => this.noteDiag('tts-chunk-dropped', 0, `${meta.speakerId}#${meta.seq}`),
      onChunkDropped: (meta) => this.noteDiag('tts-queue-full', 0, `${meta.speakerId}#${meta.seq}`),
      onPlayingChange: () => {},
    });
  }

  // ---- service health -----------------------------------------------------------

  get available() {
    return this.client.available;
  }

  get engineReady() {
    return !!this.playback;
  }

  _probe() {
    this._healthT = 0;
    this.client
      .probe()
      .then((h) => {
        this.noteDiag('service', 0, h ? `voice service up (${h.version || '?'}, engines ${(h.models?.ttsEngines || []).join('+') || '?'})` : 'voice service unreachable');
      })
      .catch(() => {});
  }

  // ---- conversation lifecycle (called by the DialogueUI) --------------------------

  /** The player opened a conversation with this NPC. */
  async openConversation(npc) {
    this.currentNpcId = npc ? npc.profileId : null;
    this.ensureAudio();
    await this.voice.openConversation();
    if (this.micEnabled) this.voice.setSttLanguage(this.sttLanguage);
  }

  closeConversation() {
    const id = this.currentNpcId;
    this.voice.closeConversation(id);
    this.cancelSpeech(id);
    this.currentNpcId = null;
  }

  /**
   * Browsers keep audio off until a user gesture: create/resume the context
   * here (called from the F/V/Enter handlers, which ARE gestures). Idempotent.
   */
  ensureAudio() {
    if (!this.ctx) {
      const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctor) return; // headless without Web Audio: voice output degrades to text
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
      this.playback = this._createPlayback();
    }
    if (this.mic) this.mic.sharedCtx = this.ctx;
    try {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    } catch {
      /* no gesture yet */
    }
  }

  // ---- UI toggles -------------------------------------------------------------------

  async setMicEnabled(on) {
    this.micEnabled = !!on;
    this.ensureAudio();
    if (this.micEnabled && this.currentNpcId && this.voice.epoch > 0) {
      await this.voice.openMicSession();
      this.voice.setSttLanguage(this.sttLanguage); // the UI choice follows the session
    } else if (!this.micEnabled) {
      await this.voice.setMicEnabled(false);
    }
  }

  setNpcVoiceEnabled(on) {
    this.npcVoiceEnabled = !!on;
    if (!on) {
      for (const id of [...this.playback?.panners.keys() || []]) this.playback.stopSpeaker(id);
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    this.playback?.setVolume(this.volume);
  }

  setSttLanguage(lang) {
    this.sttLanguage = lang;
    this.voice.setSttLanguage(lang);
  }

  /** QA seam: inject a mic frame (deterministic tests / fixture audio). */
  injectMicFrame(pcm16, rms) {
    this.voice.handleMicFrame(pcm16, rms);
  }

  setVirtualMic(on) {
    this.voice.setVirtualMic(on);
    if (on) this.voice.micActive = true;
  }

  // ---- the speak path (player replies, greetings, NPC-to-NPC dialogue) --------------

  /**
   * Speak `text` as `npc`: resolve the NPC's voice identity, split into
   * sentences, submit them to the TTS service and track delivery. Chunks are
   * played through the NPC's spatial panner. Returns the stream record or null
   * when voice output is off/unavailable (the text still reaches the UI).
   */
  speak(npc, text) {
    if (!text || !String(text).trim()) return null;
    return this.speakSentences(npc, splitSentences(String(text)).filter((s) => s.trim()));
  }

  /**
   * Speak an explicit list of sentences as one NPC (the streaming-TTS path
   * calls this with the complete sentences as they appear). Voice identity is
   * resolved from the FIRST sentence's language so a reply does not mix voices
   * mid-stream. Returns the stream record or null when voice output is off.
   */
  speakSentences(npc, sentences) {
    if (!npc || !sentences || !sentences.length) return null;
    if (!this.npcVoiceEnabled || !this.playback) return null;
    const npcId = npc.profileId;
    const gen = this.npcGen.get(npcId) || 0;
    const joined = sentences.join(' ');
    const voice = voiceForSpeech(npc.profile, joined, this.client.catalog);
    this._openTtsSession();
    const streamId = `v${++this._streamSeq}-${npcId}`;
    const record = { streamId, npcId, gen, sentences: [], ended: false, epoch: this.voice ? this.voice.epoch : 0, firstSayMs: nowMs(), firstAudioMs: 0 };
    this.streams.set(streamId, record);
    const set = this.npcStreams.get(npcId) || new Set();
    set.add(streamId);
    this.npcStreams.set(npcId, set);

    const maxChars = config.voice.maxSentenceChars || 240;
    sentences.forEach((sentence, seq) => {
      const text = sentence.length > maxChars ? sentence.slice(0, maxChars) : sentence;
      record.sentences.push({ seq, text, played: false });
      this.ttsHandle?.speak({
        streamId,
        seq,
        text,
        voiceId: voice.voiceId,
        speed: voice.speed,
        pitchSemitones: voice.pitchSemitones,
        gen,
      });
    });
    this.noteDiag('speak', 0, `${npcId}: ${sentences.length} sentence(s), voice ${voice.voiceId}${voice.lang === 'hu' ? ' [hu]' : ''}${voice.degraded ? ' [hu-degraded]' : ''}`);
    return record;
  }

  /** Current voice state machine state ('idle'|'listening'|'speaking'|…). */
  get voiceState() {
    return this.voice ? this.voice.state : 'idle';
  }

  /** Thinking indicators (the NPC delegates its convo state through these). */
  markThinking() {
    this.voice?.markThinking();
  }

  clearThinking() {
    this.voice?.clearThinking();
  }

  /** Mark a response's delivery finished (all sentences queued/played/dropped). */
  endStream(streamId) {
    const s = this.streams.get(streamId);
    if (s) s.ended = true;
  }

  _openTtsSession() {
    if (this.ttsHandle || this.ttsOpening) return;
    if (!this.client.available) return;
    this.ttsOpening = true;
    const { handle, ready } = this.client.openTts({
      onAudio: (pcm16, meta) => this._onChunk(pcm16, meta),
      onError: (message, streamId, seq) => this.noteDiag('tts', 0, `stream ${streamId ?? '?'}#${seq ?? '?'}: ${message}`),
      onSentenceCancelled: (streamId, seq) => this.noteDiag('tts-cancelled', 0, `${streamId}#${seq}`),
      onClose: () => {
        this.ttsHandle = null;
        this.ttsOpening = false;
      },
    });
    this.ttsHandle = handle;
    ready.then((ok) => {
      this.ttsOpening = false;
      if (!ok) this.noteDiag('tts', 0, 'tts session never became ready');
    });
  }

  _onChunk(pcm16, meta) {
    const stream = this.streams.get(meta.streamId);
    if (!stream) return; // unknown/cancelled stream: stale, dropped
    if (!stream.firstAudioMs) {
      // latency chain: first validated sentence → first synthesized audio
      stream.firstAudioMs = nowMs();
      this.noteDiag('tts-first-audio', stream.firstAudioMs - stream.firstSayMs, `${stream.npcId}#${meta.seq}`);
    }
    // stale-audio guard: a newer generation for this NPC supersedes the stream
    if ((this.npcGen.get(stream.npcId) || 0) !== stream.gen) {
      this.noteDiag('tts-stale-dropped', 0, `${meta.streamId}#${meta.seq} gen ${stream.gen} < ${this.npcGen.get(stream.npcId)}`);
      return;
    }
    const sentence = stream.sentences.find((s) => s.seq === meta.seq);
    this.playback.enqueue(
      { streamId: meta.streamId, seq: meta.seq, speakerId: stream.npcId, epoch: stream.epoch, chars: sentence ? sentence.text.length : 0 },
      pcm16,
      meta.sampleRate,
    );
  }

  _onSentencePlayed(meta) {
    const stream = this.streams.get(meta.streamId);
    if (!stream) return;
    const sentence = stream.sentences.find((s) => s.seq === meta.seq);
    if (sentence) sentence.played = true;
    const allPlayed = stream.sentences.every((s) => s.played);
    if (allPlayed && stream.ended) this.streams.delete(meta.streamId);
    // delivery tracking + eavesdropping feed: the sentence was actually heard
    const t = this.tree.time;
    const recent = this._recent.get(stream.npcId) || [];
    if (sentence) {
      recent.push({ text: sentence.text, t });
      while (recent.length > 6) recent.shift();
      this._recent.set(stream.npcId, recent);
    }
    this.noteDiag('sentence-played', 0, `${stream.npcId}#${meta.seq}${sentence ? ` (${sentence.text.length} chars)` : ''}`);
    if (sentence) this._dispatchHeard(stream.npcId, sentence.text);
  }

  /**
   * Eavesdropping: every OTHER citizen within the audible radius of the
   * speaker hears the sentence and forms a short-term memory with provenance
   * (who spoke, who heard, that it was a statement — not an observation).
   */
  _dispatchHeard(speakerId, text) {
    if (!config.social.enabled) return;
    const range = config.social.overheardRange;
    const speaker = this.tree.getNodesInGroup('npc').find((n) => n.profileId === speakerId);
    if (!speaker) return;
    const sp = speaker.globalPosition;
    for (const other of this.tree.getNodesInGroup('npc')) {
      if (other === speaker) continue;
      const op = other.globalPosition;
      const d = Math.hypot(sp.x - op.x, sp.y - op.y, sp.z - op.z);
      if (d <= range && typeof other.onHeardSentence === 'function') {
        other.onHeardSentence(speaker, text, d);
      }
    }
  }

  // ---- cancellation ------------------------------------------------------------------

  /**
   * Cancel one NPC's pending speech: bump its generation (stale chunks and
   * transcripts are dropped by the guards), cancel its open TTS streams and
   * stop its audio. Other NPCs' conversations are untouched.
   */
  cancelSpeech(npcId) {
    if (!npcId) return;
    const gen = (this.npcGen.get(npcId) || 0) + 1;
    this.npcGen.set(npcId, gen);
    const set = this.npcStreams.get(npcId);
    if (set) {
      for (const streamId of set) this.ttsHandle?.cancel(streamId);
      set.clear();
    }
    for (const [id, s] of this.streams) {
      if (s.npcId === npcId) {
        s.ended = true;
        if (this.voice) this.voice.interruptTracker?.(s.streamId);
        this.streams.delete(id);
      }
    }
    this.playback?.stopSpeaker(npcId);
    this.noteDiag('cancel-speech', 0, `${npcId} gen ${gen}`);
  }

  _interruptNpcLlm(npcId) {
    const npc = this.tree.getNodesInGroup('npc').find((n) => n.profileId === npcId);
    if (npc && typeof npc.cancelGeneration === 'function') npc.cancelGeneration();
  }

  _recentSpeech(npcId) {
    return (this._recent.get(npcId) || []).map((r) => r.text);
  }

  // ---- per-frame ------------------------------------------------------------------------

  process(dt) {
    // health probe (throttled)
    this._healthT += dt;
    if (this._healthT >= (config.voice.healthIntervalS || 10)) {
      this._healthT = 0;
      this._probe();
    }
    // the audio listener rides the drawing camera (position + orientation)
    if (this.playback && this.ctx) {
      const cam = this.tree.camera;
      if (cam) {
        cam.getWorldPosition(this._listenerVec);
        cam.getWorldDirection(this._fwdVec);
        cam.getWorldQuaternion(this._quat);
        this._upVec.set(0, 1, 0).applyQuaternion(this._quat);
        this.playback.setListener(
          this._listenerVec.x, this._listenerVec.y, this._listenerVec.z,
          this._fwdVec.x, this._fwdVec.y, this._fwdVec.z,
          this._upVec.x, this._upVec.y, this._upVec.z,
        );
      }
    }
    // spatial audio: panners follow their speakers' physical positions
    if (this.playback && this.playback.panners.size) {
      const npcs = this.tree.getNodesInGroup('npc');
      for (const [speakerId,] of this.playback.panners) {
        const npc = npcs.find((n) => n.profileId === speakerId);
        if (!npc) continue;
        const p = npc.globalPosition;
        this.playback.setSpeakerPosition(speakerId, p.x, p.y + 0.6, p.z);
      }
      // barge-in gating follows the conversation NPC's actual audio
      const id = this.currentNpcId;
      if (id) {
        const speaking = this.playback.speakerActive(id);
        if (speaking !== this.voice.npcSpeaking) this.voice.setNpcSpeaking(speaking);
      }
    }
  }

  // ---- diagnostics ----------------------------------------------------------------------

  noteDiag(kind, latencyMs, detail) {
    this.diagnostics.push({ t: this.tree ? this.tree.time : 0, kind, latencyMs: Math.round(latencyMs || 0), detail: String(detail || '').slice(0, 120) });
    if (this.diagnostics.length > 48) this.diagnostics.splice(0, this.diagnostics.length - 48);
  }

  /** Latency stats for the Observatory/report: last N of each kind. */
  diagStats() {
    const byKind = {};
    for (const d of this.diagnostics) {
      const e = byKind[d.kind] || (byKind[d.kind] = { n: 0, lastMs: 0, details: [] });
      e.n++;
      if (d.latencyMs) e.lastMs = d.latencyMs;
      e.details.push(d);
    }
    return byKind;
  }
}

/** A playback stand-in for headless/no-audio runs: every call is a safe no-op
 *  except the state queries the conversation state machine needs. */
const NULL_PLAYBACK = {
  playing: false,
  queuedCount: 0,
  panners: new Map(),
  speakerActive: () => false,
  setSpeakerPosition: () => {},
  stopSpeaker: () => 0,
  stopAll: () => 0,
  enqueue: () => false,
  setVolume: () => {},
  dispose: () => {},
};
function nowMs() {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
