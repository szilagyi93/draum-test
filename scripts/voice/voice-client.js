// Plasma City — browser client for the local voice service (Iteration 5).
//
// Ported from the Neon District voice client (read-only reference) to this
// project's plain-JS/draum style. Fault-tolerant by contract: the game stays
// fully playable text-only when the service is down; every failure surfaces as
// a typed result/event, never an exception into the game loop.
//
// Transport:
//   HTTP  GET /health, GET /voices, POST /tts   (probe + tooling; XHR like the
//         LLM client — the draum harness patches fetch, XHR is untouched)
//   WS    /ws/stt  (mic PCM frames in; VAD events + transcripts out)
//   WS    /ws/tts  (sentence jobs in; streamed PCM16 audio out)
//
// Testability: the WebSocket constructor and the HTTP layer are injectable, so
// regression tests run against a fake transport with no browser and no service.

import { config } from '../ai/config.js';

export const TARGET_SAMPLE_RATE = 16000;

/** Resolve the service base URL: config first, then ?voiceUrl= override. */
export function resolveVoiceBaseUrl(explicit) {
  if (explicit !== undefined && explicit !== null) return String(explicit).replace(/\/$/, '');
  if (typeof location !== 'undefined') {
    try {
      const q = new URLSearchParams(location.search).get('voiceUrl');
      if (q) return q.replace(/\/$/, '');
    } catch {
      /* no location (headless/node) */
    }
  }
  return String(config.voice.url || '').replace(/\/$/, '');
}

export function wsUrlFor(base, path) {
  const http = base.replace(/\/$/, '').replace(/^http/, 'ws');
  return `${http}${path}`;
}

export class VoiceServiceClient {
  /** @param options { baseUrl?, wsFactory?, http? } — injectable for tests. */
  constructor(options = {}) {
    this.baseUrl = resolveVoiceBaseUrl(options.baseUrl);
    this.wsFactory =
      options.wsFactory ||
      ((url) => {
        if (typeof WebSocket === 'undefined') throw new Error('WebSocket unavailable');
        const ws = new WebSocket(url);
        ws.binaryType = 'arraybuffer';
        return ws;
      });
    this.http = options.http || defaultHttp;
    this.available = false;
    this.catalog = null;
    this.lastHealth = null;
  }

  get base() {
    return this.baseUrl;
  }

  /** Probe health (throttled by the caller). Never throws. */
  async probe(timeoutMs = 3000) {
    try {
      const health = await this.http('GET', `${this.baseUrl}/health`, null, timeoutMs);
      if (!health || health.ok !== true) {
        this.available = false;
        return null;
      }
      this.lastHealth = health;
      this.available = true;
      if (this.catalog === null) void this.loadCatalog();
      return health;
    } catch {
      this.available = false;
      this.lastHealth = null;
      return null;
    }
  }

  get health() {
    return this.lastHealth;
  }

  async loadCatalog() {
    try {
      const cat = await this.http('GET', `${this.baseUrl}/voices`, null, 4000);
      if (cat && Array.isArray(cat.voices)) {
        this.catalog = cat;
        return cat;
      }
    } catch {
      /* stay catalog-less; profiles fall back */
    }
    return null;
  }

  /** One-shot synthesis → { samples: Int16Array, sampleRate } (tooling/tests). */
  async synthesize(text, voice, speed = 1.0) {
    return this.http('POST', `${this.baseUrl}/tts`, { text, voice, speed }, 30000);
  }

  // --- STT session ------------------------------------------------------------

  openStt(handlers = {}) {
    const url = wsUrlFor(this.baseUrl, '/ws/stt');
    let ws;
    try {
      ws = this.wsFactory(url);
    } catch (e) {
      handlers.onError?.(e.message || String(e));
      return { handle: deadSttHandle(), ready: Promise.resolve(false) };
    }
    let ready = false;
    let resolveReady;
    const readyPromise = new Promise((res) => {
      resolveReady = res;
      setTimeout(() => res(false), 5000); // bounded wait for the ready message
    });

    // while the socket is still connecting, keep the most recent frames and
    // language so the first words of an utterance are not silently lost
    const pendingFrames = [];
    const PENDING_FRAME_CAP = 32; // ~2.7 s of 85 ms frames
    let pendingLang = null;

    const sendFrameBuf = (pcm16) => {
      try {
        const buf = new ArrayBuffer(pcm16.byteLength);
        new Uint8Array(buf).set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
        ws.send(buf);
      } catch {
        /* socket dying; close handler reports */
      }
    };

    ws.onopen = () => {
      if (pendingLang !== null) {
        const lang = pendingLang;
        pendingLang = null;
        try {
          ws.send(JSON.stringify({ type: 'config', language: lang }));
        } catch {
          /* ignore */
        }
      }
      const frames = pendingFrames.splice(0, pendingFrames.length);
      for (const f of frames) sendFrameBuf(f);
    };

    ws.onmessage = (ev) => {
      const data = ev.data;
      if (typeof data !== 'string') return; // STT never sends binary
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      switch (msg.type) {
        case 'ready':
          ready = true;
          resolveReady(true);
          handlers.onReady?.(String(msg.sessionId ?? ''));
          break;
        case 'vad':
          handlers.onVad?.(msg.state, Number(msg.tMs ?? 0), Number(msg.prob ?? 0));
          break;
        case 'transcript':
          handlers.onTranscript?.(String(msg.text ?? ''), {
            audioMs: Number(msg.audioMs ?? 0),
            sttMs: Number(msg.sttMs ?? 0),
            latencyMs: Number(msg.latencyMs ?? 0),
            truncated: msg.truncated === true,
            language: msg.language || null,
          });
          break;
        case 'config_ack':
          handlers.onConfigAck?.(msg.language);
          break;
        case 'dropped':
          handlers.onDropped?.(String(msg.reason ?? 'unknown'));
          break;
        case 'error':
          handlers.onError?.(String(msg.message ?? 'unknown error'));
          break;
      }
    };
    ws.onclose = () => {
      resolveReady(false);
      handlers.onClose?.();
    };
    ws.onerror = () => {
      /* onclose follows */
    };

    const handle = {
      get open() {
        return ready && ws.readyState === 1;
      },
      sendFrame(pcm16) {
        if (ws.readyState !== 1) {
          if (pendingFrames.length >= PENDING_FRAME_CAP) pendingFrames.shift();
          pendingFrames.push(pcm16);
          return;
        }
        sendFrameBuf(pcm16);
      },
      setLanguage(lang) {
        if (ws.readyState !== 1) {
          pendingLang = lang; // applied when the socket opens
          return;
        }
        try {
          ws.send(JSON.stringify({ type: 'config', language: lang }));
        } catch {
          /* ignore */
        }
      },
      stop() {
        if (ws.readyState === 1) {
          try {
            ws.send(JSON.stringify({ type: 'stop' }));
          } catch {
            /* ignore */
          }
        }
        pendingFrames.length = 0;
        pendingLang = null;
        setTimeout(() => {
          try {
            ws.close();
          } catch {
            /* ignore */
          }
        }, 1500);
      },
      close() {
        pendingFrames.length = 0;
        pendingLang = null;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      },
    };
    return { handle, ready: readyPromise };
  }

  // --- TTS session ------------------------------------------------------------

  openTts(handlers = {}) {
    const url = wsUrlFor(this.baseUrl, '/ws/tts');
    let ws;
    try {
      ws = this.wsFactory(url);
    } catch (e) {
      handlers.onError?.(e.message || String(e));
      return { handle: deadTtsHandle(), ready: Promise.resolve(false) };
    }
    let ready = false;
    let lastChunkMeta = null;
    let resolveReady;
    const readyPromise = new Promise((res) => {
      resolveReady = res;
      setTimeout(() => res(false), 5000);
    });

    // while the socket is still connecting, buffer the sentence jobs: without
    // this the FIRST batch of a session (the greeting, the first reply) is
    // silently dropped, because every speak() call of one batch happens in the
    // same tick the socket starts connecting
    const pendingSpeak = [];
    const PENDING_SPEAK_CAP = 64;

    const speakBuf = (req) => {
      try {
        ws.send(
          JSON.stringify({
            type: 'speak',
            streamId: req.streamId,
            seq: req.seq,
            text: req.text,
            voice: req.voiceId,
            speed: req.speed,
            pitchSemitones: req.pitchSemitones,
            gen: req.gen ?? 0,
          }),
        );
      } catch {
        /* socket dying */
      }
    };

    ws.onopen = () => {
      const jobs = pendingSpeak.splice(0, pendingSpeak.length);
      for (const req of jobs) speakBuf(req);
    };

    ws.onmessage = (ev) => {
      const data = ev.data;
      if (data instanceof ArrayBuffer) {
        if (lastChunkMeta) handlers.onAudio?.(new Int16Array(data), lastChunkMeta);
        return;
      }
      if (typeof data !== 'string') return;
      let msg;
      try {
        msg = JSON.parse(data);
      } catch {
        return;
      }
      switch (msg.type) {
        case 'ready':
          ready = true;
          resolveReady(true);
          handlers.onReady?.(String(msg.sessionId ?? ''), String(msg.engine ?? ''));
          break;
        case 'chunk':
          lastChunkMeta = {
            streamId: String(msg.streamId ?? ''),
            seq: Number(msg.seq ?? 0),
            sampleRate: Number(msg.sampleRate ?? 24000),
            bytes: Number(msg.bytes ?? 0),
            durationMs: Number(msg.durationMs ?? 0),
          };
          handlers.onChunk?.(lastChunkMeta);
          break;
        case 'chunk_done':
          lastChunkMeta = null;
          handlers.onChunkDone?.(String(msg.streamId ?? ''), Number(msg.seq ?? 0));
          break;
        case 'cancel_ack':
          handlers.onCancelled?.(msg.streamId ?? null, msg.seq ?? null, msg.gen ?? null);
          break;
        case 'cancelled':
          handlers.onSentenceCancelled?.(String(msg.streamId ?? ''), Number(msg.seq ?? -1));
          break;
        case 'error':
          handlers.onError?.(
            String(msg.message ?? 'unknown error'),
            msg.streamId !== undefined ? String(msg.streamId) : undefined,
            msg.seq !== undefined ? Number(msg.seq) : undefined,
          );
          break;
      }
    };
    ws.onclose = () => {
      resolveReady(false);
      handlers.onClose?.();
    };
    ws.onerror = () => {
      /* onclose follows */
    };

    const handle = {
      get open() {
        return ready && ws.readyState === 1;
      },
      speak(req) {
        if (ws.readyState !== 1) {
          if (pendingSpeak.length >= PENDING_SPEAK_CAP) {
            pendingSpeak.shift();
            handlers.onError?.('tts connect buffer overflow — oldest sentence dropped');
          }
          pendingSpeak.push(req);
          return;
        }
        speakBuf(req);
      },
      cancel(streamId, seq, gen) {
        // prune requests not sent yet, so a cancelled stream is never
        // synthesized after the fact
        for (let i = pendingSpeak.length - 1; i >= 0; i--) {
          const r = pendingSpeak[i];
          const drop =
            streamId !== undefined && streamId !== null
              ? r.streamId === streamId
              : (r.gen ?? 0) <= (gen ?? 0);
          if (drop) pendingSpeak.splice(i, 1);
        }
        if (ws.readyState !== 1) return;
        try {
          const msg =
            streamId === undefined || streamId === null
              ? { type: 'cancel_all', gen: gen ?? 0 }
              : { type: 'cancel', streamId, seq };
          ws.send(JSON.stringify(msg));
        } catch {
          /* ignore */
        }
      },
      close() {
        pendingSpeak.length = 0;
        try {
          ws.close();
        } catch {
          /* ignore */
        }
      },
    };
    return { handle, ready: readyPromise };
  }
}

function deadSttHandle() {
  return { sendFrame() {}, setLanguage() {}, stop() {}, close() {}, open: false };
}
function deadTtsHandle() {
  return { speak() {}, cancel() {}, close() {}, open: false };
}

/** XHR JSON helper (the harness patches fetch; XHR streams/behaves normally). */
function defaultHttp(method, url, body, timeoutMs) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    xhr.timeout = timeoutMs || 5000;
    if (body) xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.onload = () => {
      let v = null;
      try {
        v = JSON.parse(xhr.responseText);
      } catch {
        v = null;
      }
      resolve(v);
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.send(body ? JSON.stringify(body) : null);
  });
}