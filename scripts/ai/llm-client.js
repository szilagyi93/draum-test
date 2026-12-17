// Plasma City — OpenAI-compatible LLM client (browser side).
//
// Talks to the project-local proxy (.tools/llm-proxy.mjs), which forwards to the
// Basalt server. Transport is XMLHttpRequest, NOT fetch: the draum harness
// patches fetch (it buffers the whole body and imposes a 10 s watchdog), which
// would kill token streaming; XHR is untouched by the harness, runs on real
// time, and streams via onprogress + the growing responseText. Cancellation is
// xhr.abort(); the model's hidden reasoning never reaches here (the proxy strips
// it). The provider name is tracked so a mock or an offline backend is never
// mistaken for the real model.

import { config, PROVIDER } from './config.js';
import { extractJson, validateProposal } from './llm-contract.js';
import { CancelledError } from './mock-llm.js';

/** A cancellation handle shared between the queue and the transport. */
export class CancelToken {
  constructor() {
    this.cancelled = false;
    this._fn = null;
  }
  cancel() {
    if (this.cancelled) return;
    this.cancelled = true;
    if (this._fn) this._fn();
  }
  onCancel(fn) {
    this._fn = fn;
    if (this.cancelled) fn();
  }
}

/**
 * Build the /chat request body (pure, exported for tests). `opts`:
 * { maxTokens?, temperature?, reasoning? } — reasoning === false adds the
 * configured reasoning-off parameter (config.inference.reasoningOffParam,
 * default { chat_template_kwargs: { enable_thinking: false } }); reasoning
 * true/undefined leaves the model's default (bounded reasoning) in place.
 */
export function buildChatBody(messages, opts = {}) {
  const body = {
    messages,
    maxTokens: opts.maxTokens || config.maxTokens,
  };
  if (config.model) body.model = config.model;
  const temp = opts.temperature != null ? opts.temperature : config.temperature;
  if (temp != null) body.temperature = temp;
  if (opts.reasoning === false && config.inference && config.inference.reasoningOffParam) {
    Object.assign(body, config.inference.reasoningOffParam);
  }
  return body;
}

export class LlmClient {
  /** @param mock a MockLlm instance used when useMock is on (tests). */
  constructor(mock = null) {
    this.mock = mock;
    this.useMock = false;
    this.providerName = PROVIDER.UNAVAILABLE;
    this.model = null; // discovered from the proxy
    this.lastHealth = null;
    this.lastLatency = null; // Basalt's own timings from the done event
    this.lastError = null;
  }

  setMock(on) {
    this.useMock = !!on;
    this.providerName = on ? PROVIDER.MOCK : this.providerName;
  }

  /** Probe the proxy's health; updates providerName/model. Returns the health object. */
  health() {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('GET', config.proxyUrl + '/health');
      xhr.timeout = 6000;
      let settled = false;
      const done = (v) => {
        if (settled) return;
        settled = true;
        this.lastHealth = v;
        if (v && v.ok) {
          this.providerName = this.useMock ? PROVIDER.MOCK : PROVIDER.BASALT;
          this.model = v.model || null;
          this.lastError = null;
        } else {
          if (!this.useMock) this.providerName = PROVIDER.UNAVAILABLE;
          this.lastError = (v && v.error) || 'proxy unreachable';
        }
        resolve(v);
      };
      xhr.onload = () => {
        let v = null;
        try {
          v = JSON.parse(xhr.responseText);
        } catch {
          v = { ok: false, error: 'bad health payload' };
        }
        done(v);
      };
      xhr.onerror = () => done({ ok: false, error: 'network' });
      xhr.ontimeout = () => done({ ok: false, error: 'timeout' });
      xhr.send();
    });
  }

  /**
   * One chat turn. Returns { result: Promise<string>, cancel(), providerName }.
   * opts: { onToken(text), signal: CancelToken, maxTokens?, temperature?, timeoutMs? }
   * The resolved string is the model's raw output (a JSON proposal); the caller
   * extracts and validates it.
   */
  chat(messages, opts = {}) {
    if (this.useMock && this.mock) {
      const h = this.mock.chat(messages, opts);
      return { ...h, providerName: PROVIDER.MOCK };
    }

    if (config.freeAlbEnabled && ['npc', 'background'].includes(opts.priority) &&
        opts.albMessages?.length && !this.useMock) {
      return this._freeTurn(messages, opts);
    }
    return this._localTurn(messages, opts);
  }

  // This gateway must enforce free-only routing server-side. Buffer the whole
  // turn so that retries cannot replay any visible speech or game action.
  _gatewayRequest() {
    return new XMLHttpRequest();
  }

  _freeTurn(messages, opts) {
    const xhr = this._gatewayRequest();
    let local;
    let cancelled = false;
    const turn = { providerName: 'free-alb' };
    const response = new Promise((resolve, reject) => {
      xhr.open('POST', 'http://127.0.0.1:8090/v1/chat/completions');
      xhr.setRequestHeader('Content-Type', 'application/json');
      xhr.timeout = 8000;
      const fail = () => reject(new Error('free gateway unavailable'));
      xhr.onerror = xhr.ontimeout = xhr.onabort = fail;
      xhr.onload = () => {
        if (xhr.status !== 200) return fail();
        try {
          const choice = JSON.parse(xhr.responseText).choices[0];
          const value = choice.message.content;
          if (choice.message.refusal || choice.finish_reason !== 'stop' || choice.message.tool_calls?.length ||
              typeof value !== 'string' || !validateProposal(extractJson(value), {}).ok) return fail();
          resolve(value);
        } catch { fail(); }
      };
      xhr.send(JSON.stringify({
        model: 'free-only', stream: false, messages: opts.albMessages,
        max_tokens: opts.maxTokens || config.maxTokens,
        temperature: opts.temperature ?? config.temperature,
      }));
    });
    turn.cancel = () => {
      cancelled = true;
      if (local) local.cancel();
      else xhr.abort();
    };
    opts.signal?.onCancel(turn.cancel);
    turn.result = response.catch(() => {
      if (cancelled) throw new CancelledError();
      local = this._localTurn(messages, opts);
      turn.providerName = local.providerName;
      return local.result;
    }).then(value => {
      if (cancelled) throw new CancelledError();
      return value;
    });
    return turn;
  }

  _localTurn(messages, opts) {
    const xhr = new XMLHttpRequest();
    const url = config.proxyUrl + '/chat';
    xhr.open('POST', url);
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.timeout = opts.timeoutMs || config.timeoutMs;

    let consumed = 0; // how much of responseText we have parsed
    let buffer = ''; // unprocessed partial line
    let fullText = '';
    let settled = false;
    let finishReason = null;

    const processLine = (line) => {
      if (settled || xhr.status >= 400) return;
      line = line.replace(/\r$/, '');
      if (!line.startsWith('data:')) return; // comments / keep-alives / blanks
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === '[DONE]') {
        if (!settled) {
          settled = true;
          resolve(fullText);
        }
        return;
      }
      let ev;
      try {
        ev = JSON.parse(payload);
      } catch {
        return;
      }
      if (ev.type === 'token' && typeof ev.text === 'string') {
        fullText += ev.text;
        opts.onToken?.(ev.text);
      } else if (ev.type === 'done') {
        finishReason = ev.finishReason || null;
        this.lastLatency = ev.timings || null;
        if (!settled) {
          settled = true;
          resolve(fullText);
        }
      } else if (ev.type === 'error') {
        if (!settled) {
          settled = true;
          this.lastError = ev.message;
          reject(new Error(ev.message));
        }
      }
    };

    let resolve;
    let reject;
    const result = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });

    const pump = () => {
      const full = xhr.responseText;
      if (full.length > consumed) {
        buffer += full.slice(consumed);
        consumed = full.length;
        let idx;
        while ((idx = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          processLine(line);
        }
      }
    };

    xhr.onprogress = pump;
    xhr.onload = () => {
      pump(); // parse any remainder
      if (buffer.trim()) {
        processLine(buffer);
        buffer = '';
      }
      if (!settled) {
        settled = true;
        reject(new Error('incomplete proxy stream'));
      }
    };
    xhr.onerror = () => {
      if (!settled) {
        settled = true;
        this.lastError = 'network error reaching the proxy';
        reject(new Error(this.lastError));
      }
    };
    xhr.ontimeout = () => {
      if (!settled) {
        settled = true;
        reject(new Error('request timeout'));
      }
    };
    xhr.onabort = () => {
      if (!settled) {
        settled = true;
        reject(new CancelledError());
      }
    };

    const cancel = () => {
      try {
        xhr.abort();
      } catch {
        /* already done */
      }
    };
    if (opts.signal) opts.signal.onCancel(cancel);

    const body = buildChatBody(messages, opts);

    try {
      xhr.send(JSON.stringify(body));
    } catch (e) {
      if (!settled) {
        settled = true;
        reject(e);
      }
    }

    return { result, cancel, providerName: PROVIDER.BASALT };
  }
}