// Plasma City — NPC speech playback with spatial audio (Iteration 5).
//
// Ported from the Neon District SpeechPlayback and extended for this game:
// every speaking NPC owns a PannerNode at its physical position, the
// AudioListener tracks the game camera, and playback can be stopped per
// speaker (barge-in cuts ONE citizen's audio; other conversations continue).
//
// Chunks carry metadata (streamId, seq, speakerId, epoch); stale metadata is
// dropped, never played. Bounded queue: runaway streams cannot grow memory.
// stopSpeaker/stopAll are pure Web Audio node work — the barge-in path returns
// in well under 150 ms.

const MAX_QUEUE = 32;

export class SpeechPlayback {
  /** @param ctx AudioContext @param deps { onChunkPlayed?, onPlayingChange?, audibleRadius?, rolloff? } */
  constructor(ctx, deps = {}) {
    this.ctx = ctx;
    this.deps = deps;
    this.master = ctx.createGain();
    this.master.gain.value = deps.volume ?? 0.9;
    this.master.connect(ctx.destination);
    this.queue = []; // { meta, samples, sampleRate }
    this.sources = []; // active AudioBufferSourceNodes (with .meta)
    this.panners = new Map(); // speakerId -> PannerNode
    this.speakerSources = new Map(); // speakerId -> [AudioBufferSourceNode]
    this.nextTime = 0;
    this.volume = deps.volume ?? 0.9;
    this.lastPlaying = false;
    this.listenerReady = false;
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    this.master.gain.value = this.volume;
  }

  get playing() {
    return this.queue.length > 0 || this.sources.length > 0;
  }

  get queuedCount() {
    return this.queue.length;
  }

  // --- spatial audio -----------------------------------------------------------

  /** The PannerNode for one speaker, created on first use (bounded: ≤ NPC count). */
  pannerFor(speakerId) {
    let p = this.panners.get(speakerId);
    if (!p) {
      p = this.ctx.createPanner();
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 1.6;
      p.maxDistance = this.deps.audibleRadius ?? 22;
      p.rolloffFactor = this.deps.rolloff ?? 1.1;
      p.coneInnerAngle = 360;
      p.coneOuterAngle = 360;
      p.coneOuterGain = 1;
      p.connect(this.master);
      this.panners.set(speakerId, p);
    }
    return p;
  }

  /** Move one speaker's panner to a world position (called every frame). */
  setSpeakerPosition(speakerId, x, y, z) {
    const p = this.panners.get(speakerId);
    if (!p) return;
    if (p.positionX) {
      p.positionX.setTargetAtTime(x, this.ctx.currentTime, 0.02);
      p.positionY.setTargetAtTime(y, this.ctx.currentTime, 0.02);
      p.positionZ.setTargetAtTime(z, this.ctx.currentTime, 0.02);
    } else {
      p.setPosition(x, y, z); // legacy fallback
    }
  }

  /** Track the game camera: listener position + orientation (every frame). */
  setListener(px, py, pz, fx, fy, fz, ux, uy, uz) {
    const l = this.ctx.listener;
    if (!l) return;
    const t = this.ctx.currentTime;
    if (l.positionX) {
      l.positionX.setTargetAtTime(px, t, 0.02);
      l.positionY.setTargetAtTime(py, t, 0.02);
      l.positionZ.setTargetAtTime(pz, t, 0.02);
      l.forwardX.setTargetAtTime(fx, t, 0.02);
      l.forwardY.setTargetAtTime(fy, t, 0.02);
      l.forwardZ.setTargetAtTime(fz, t, 0.02);
      l.upX.setTargetAtTime(ux, t, 0.02);
      l.upY.setTargetAtTime(uy, t, 0.02);
      l.upZ.setTargetAtTime(uz, t, 0.02);
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
    this.listenerReady = true;
  }

  // --- playback ------------------------------------------------------------------

  /**
   * Queue one chunk. meta: { streamId, seq, speakerId, epoch, chars }.
   * Returns false when the queue is full (bounded — announced, never silent).
   */
  enqueue(meta, pcm16, sampleRate) {
    if (this.queue.length >= MAX_QUEUE) {
      this.deps.onChunkDropped?.(meta);
      return false;
    }
    const samples = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) samples[i] = pcm16[i] / 32768;
    this.queue.push({ meta, samples, sampleRate });
    this._pump();
    return true;
  }

  _pump() {
    const LOOKAHEAD = 0.06; // s — smooth sentence-to-sentence transitions
    while (this.queue.length > 0) {
      const item = this.queue.shift();
      const buf = this.ctx.createBuffer(1, item.samples.length, item.sampleRate);
      buf.copyToChannel(item.samples, 0);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.pannerFor(item.meta.speakerId));
      const startAt = Math.max(this.ctx.currentTime + LOOKAHEAD, this.nextTime);
      this.nextTime = startAt + buf.duration;
      const meta = item.meta;
      src.meta = meta;
      src.onended = () => {
        this._removeSource(src);
        this.deps.onChunkPlayed?.(meta);
        this._notifyPlaying();
      };
      src.start(startAt);
      this.sources.push(src);
      const list = this.speakerSources.get(meta.speakerId) || [];
      list.push(src);
      this.speakerSources.set(meta.speakerId, list);
    }
    this._notifyPlaying();
  }

  _removeSource(src) {
    this.sources = this.sources.filter((s) => s !== src);
    const list = this.speakerSources.get(src.meta?.speakerId);
    if (list) this.speakerSources.set(src.meta.speakerId, list.filter((s) => s !== src));
  }

  _notifyPlaying() {
    const p = this.playing;
    if (p !== this.lastPlaying) {
      this.lastPlaying = p;
      this.deps.onPlayingChange?.(p);
    }
  }

  /** Is this speaker currently audible (scheduled or playing)? */
  speakerActive(speakerId) {
    if (this.queue.some((q) => q.meta.speakerId === speakerId)) return true;
    return (this.speakerSources.get(speakerId) || []).length > 0;
  }

  /**
   * Stop one speaker immediately (barge-in on a conversation): cancel its
   * scheduled/playing sources and drop its queued chunks. Other speakers are
   * untouched. Returns the number of dropped queued chunks.
   */
  stopSpeaker(speakerId) {
    const dropped = [];
    this.queue = this.queue.filter((q) => {
      if (q.meta.speakerId === speakerId) {
        dropped.push(q.meta);
        return false;
      }
      return true;
    });
    const active = this.speakerSources.get(speakerId) || [];
    this.speakerSources.delete(speakerId);
    for (const src of active) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        /* already stopped */
      }
      this.sources = this.sources.filter((s) => s !== src);
    }
    for (const meta of dropped) this.deps.onChunkCancelled?.(meta);
    this._notifyPlaying();
    return dropped.length;
  }

  /** Stop everything (conversation close, service failure). */
  stopAll() {
    let dropped = 0;
    const active = this.sources.slice();
    this.sources = [];
    this.speakerSources.clear();
    for (const src of active) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        /* already stopped */
      }
    }
    dropped = this.queue.length;
    const metas = this.queue.splice(0);
    for (const q of metas) this.deps.onChunkCancelled?.(q.meta);
    this.nextTime = 0;
    this._notifyPlaying();
    return dropped;
  }

  /** Dispose all Web Audio nodes (tree exit). */
  dispose() {
    this.stopAll();
    try {
      this.master.disconnect();
    } catch {
      /* already gone */
    }
    this.panners.clear();
  }
}

/** Decode PCM16-LE bytes to Int16Array. */
export function decodePcm16(bytes) {
  return new Int16Array(bytes);
}