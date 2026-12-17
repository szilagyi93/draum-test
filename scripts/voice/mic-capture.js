// Plasma City — microphone capture (Iteration 5).
//
// Ported from the Neon District MicCapture to plain JS. getUserMedia →
// AudioContext → ScriptProcessorNode → resample to 16 kHz → Int16 frames for
// the voice service, plus per-frame RMS for the local barge-in energy gate.
//
// Echo control: the capture stream requests the browser's acoustic echo
// cancellation + noise suppression + AGC, which removes most NPC speaker output
// before it reaches the VAD. ConversationVoice adds the second line of defence
// (frames are not forwarded while the NPC is speaking unless a barge-in is
// confirmed locally).
//
// The mic is released completely on stop() (tracks stopped, nodes torn down)
// so closing a conversation never leaves the microphone hot.

import { TARGET_SAMPLE_RATE } from './voice-client.js';

export class MicCapture {
  /** @param deps { onFrame(pcm16, rms), onError({kind,message}), onEnded(reason) } */
  constructor(deps, sharedCtx = null) {
    this.deps = deps;
    this.generation = 0;
    this.sharedCtx = sharedCtx;
    this.stream = null;
    this.ctx = null;
    this.source = null;
    this.processor = null;
    this.gain = null;
    this.muted = false;
  }

  get active() {
    return this.stream !== null;
  }

  /** Request the mic and start streaming. Rejects with a {kind,message} error. */
  async start() {
    if (this.stream) return;
    const generation = ++this.generation;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      const err = { kind: 'unsupported', message: 'getUserMedia is not available in this browser' };
      this.deps.onError?.(err);
      throw new Error(err.message);
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: { ideal: 1 },
        },
      });
    } catch (e) {
      if (generation !== this.generation) return;
      const name = e?.name ?? '';
      const err =
        name === 'NotAllowedError' || name === 'SecurityError'
          ? { kind: 'denied', message: 'Microphone permission was denied.' }
          : name === 'NotFoundError' || name === 'OverconstrainedError'
            ? { kind: 'no-device', message: 'No microphone device found.' }
            : { kind: 'failed', message: `Microphone failed: ${name || e.message}` };
      this.deps.onError?.(err);
      throw err;
    }
    // Permission may arrive after Escape or after another conversation opened.
    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    this.stream = stream;
    const track = stream.getAudioTracks()[0];
    if (track) {
      track.onended = () => {
        if (generation !== this.generation) return;
        this.deps.onEnded?.('microphone track ended');
        this.stop();
      };
      track.onmute = () => this.deps.onEnded?.('microphone muted by the system');
    }

    const Ctor = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Ctor) {
      const err = { kind: 'unsupported', message: 'Web Audio is not available' };
      this.deps.onError?.(err);
      throw new Error(err.message);
    }
    this.ctx = this.sharedCtx || new Ctor();
    if (this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume(); // needs a gesture; the caller (F/V key) provides one
      } catch {
        /* resume deferred */
      }
    }
    if (generation !== this.generation) return;
    this.source = this.ctx.createMediaStreamSource(stream);
    // The processor must connect to the destination graph to run, but we never
    // want to hear the mic: a zero-gain sink keeps it silent.
    this.gain = this.ctx.createGain();
    this.gain.gain.value = 0;
    this.processor = this.ctx.createScriptProcessor(4096, 1, 1);
    this.processor.onaudioprocess = (e) => this._onAudio(e);
    this.source.connect(this.processor);
    this.processor.connect(this.gain);
    this.gain.connect(this.ctx.destination);
  }

  _onAudio(e) {
    const input = e.inputBuffer;
    const mono = input.getChannelData(0);
    // RMS for the barge-in gate (on the raw block, before resample).
    let sum = 0;
    for (let i = 0; i < mono.length; i++) sum += mono[i] * mono[i];
    const rms = Math.sqrt(sum / Math.max(1, mono.length));
    this.deps.onFrame?.(floatToInt16(resampleLinear(mono, input.sampleRate, TARGET_SAMPLE_RATE)), this.muted ? 0 : rms);
  }

  /** Silence frame delivery without releasing the device (NPC-speaking gate). */
  setMuted(muted) {
    this.muted = !!muted;
  }

  /** Release every mic resource. Safe to call repeatedly. */
  stop() {
    this.generation++;
    try {
      this.processor?.disconnect();
      this.source?.disconnect();
      this.gain?.disconnect();
    } catch {
      /* already torn down */
    }
    if (this.processor) this.processor.onaudioprocess = null;
    this.stream?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        /* ignore */
      }
    });
    this.stream = null;
    this.source = null;
    this.processor = null;
    this.gain = null;
    // the shared AudioContext is owned by the caller (playback keeps using it)
    this.ctx = null;
    this.muted = false;
  }
}

/** Linear-interpolation resampler (handles 48k→16k and any other pair). */
export function resampleLinear(x, fromRate, toRate) {
  if (fromRate === toRate || x.length === 0) return x;
  const nOut = Math.max(0, Math.floor((x.length * toRate) / fromRate));
  if (nOut === 0) return new Float32Array(0);
  const out = new Float32Array(nOut);
  const ratio = (x.length - 1) / Math.max(1, nOut - 1);
  for (let i = 0; i < nOut; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(x.length - 1, i0 + 1);
    const frac = pos - i0;
    out[i] = x[i0] * (1 - frac) + x[i1] * frac;
  }
  return out;
}

export function floatToInt16(x) {
  const out = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const v = Math.max(-1, Math.min(1, x[i]));
    out[i] = v < 0 ? v * 32768 : v * 32767;
  }
  return out;
}

export function int16ToFloat32(x) {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i] / 32768;
  return out;
}