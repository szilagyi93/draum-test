// Plasma City — deterministic mock LLM (test double).
//
// Implements the SAME interface as the real LlmClient (chat -> { result, cancel }),
// so the whole game pipeline — prompt, streaming, JSON extraction, validation,
// action execution, navigation — is exercised deterministically in playtests
// without a network. Its provider name is 'mock' and the Observatory/HUD show it,
// so a mock answer is NEVER mistaken for a real Qwen4 response.
//
// The mock simulates the model's DECISION (it maps a player message to a
// proposal); the real natural-language understanding is the live model's job,
// verified separately by the Basalt integration test. Modes:
//   default      keyword-based proposals per scenario
//   enqueue(x)   queue exact proposals/strings (FIFO)
//   setResponder fn(messages) -> proposal
//   manual       hold responses; the test delivers them via resolveNext()

import { config } from './config.js';

export class CancelledError extends Error {
  constructor() {
    super('cancelled');
    this.cancelled = true;
  }
}

function chunkText(s, size = 7) {
  const out = [];
  for (let i = 0; i < s.length; i += size) out.push(s.slice(i, i + size));
  return out.length ? out : [s];
}

export class MockLlm {
  constructor() {
    this.providerName = 'mock';
    this.queue = []; // enqueued proposals/strings
    this.responder = null;
    this.manual = false;
    this.pending = []; // manual mode: waiting resolutions
    this.calls = 0;
    this.lastMessages = null;
  }

  setResponder(fn) {
    this.responder = fn;
  }

  enqueue(proposal) {
    this.queue.push(proposal);
  }

  /** Manual mode: the test resolves the oldest waiting request. */
  resolveNext(proposal) {
    const p = this.pending.shift();
    if (!p) return false;
    const text = typeof proposal === 'string' ? proposal : JSON.stringify(proposal);
    for (const c of chunkText(text)) p.onToken?.(c);
    p.resolve(text);
    return true;
  }

  pendingCount() {
    return this.pending.length;
  }

  /** The provider chat interface. Returns { result: Promise<string>, cancel() }. */
  chat(messages, opts = {}) {
    this.calls++;
    this.lastMessages = messages;
    const { onToken } = opts;

    // manual mode: hold until the test resolves
    if (this.manual) {
      let cancelled = false;
      let rejectRef;
      const result = new Promise((resolve, reject) => {
        rejectRef = reject;
        const entry = {
          resolve: (t) => (cancelled ? reject(new CancelledError()) : resolve(t)),
          reject,
          onToken,
        };
        this.pending.push(entry);
      });
      const cancel = () => {
        cancelled = true;
        rejectRef?.(new CancelledError());
      };
      if (opts.signal) opts.signal.onCancel(cancel);
      return { result, cancel, providerName: 'mock' };
    }

    const proposal = this._resolve(messages);
    const text = typeof proposal === 'string' ? proposal : JSON.stringify(proposal);

    let cancelled = false;
    const cancel = () => {
      cancelled = true;
    };
    if (opts.signal) opts.signal.onCancel(cancel);
    // deliver tokens (synchronously; deterministic). If cancelled first, reject.
    const result = new Promise((resolve, reject) => {
      // allow a cancel that happens before this microtask to win
      Promise.resolve().then(() => {
        if (cancelled) return reject(new CancelledError());
        for (const c of chunkText(text)) {
          if (cancelled) return reject(new CancelledError());
          onToken?.(c);
        }
        resolve(text);
      });
    });
    return { result, cancel, providerName: 'mock' };
  }

  _resolve(messages) {
    if (this.queue.length) return this.queue.shift();
    if (this.responder) return this.responder(messages);
    return defaultProposal(messages);
  }
}

/** Extract the last user message and the NPC name from a message list. */
function lastUser(messages) {
  for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'user') return String(messages[i].content || '');
  return '';
}

function npcName(messages) {
  const sys = messages.find((m) => m.role === 'system');
  const m = sys && /You are ([A-Z][a-z]+),/.exec(sys.content);
  return m ? m[1] : 'the citizen';
}

/** Keyword-based default proposals (a test double's simulated decisions). */
function defaultProposal(messages) {
  const text = lastUser(messages).toLowerCase();
  const name = npcName(messages);
  const has = (...words) => words.some((w) => text.includes(w));

  if (text.includes('greet') || text.includes('walked up to you')) {
    return { speech: `Hey — ${name} here. What can I do for you?`, intent: 'none', accepted: true, actions: [] };
  }
  if (has('who are you', 'what are you doing', 'your name', 'introduce')) {
    return { speech: `I'm ${name}. Just going about my business here.`, intent: 'inform', accepted: true, actions: [] };
  }
  if (has('stop following', 'stop tailing', 'don\'t follow', 'quit following')) {
    return { speech: 'Alright, I\'ll stop trailing you.', intent: 'agree', accepted: true, actions: [{ type: 'stop_following' }] };
  }
  if (has('follow me', 'follow along', 'come with me', 'tail me')) {
    return { speech: 'Sure, I\'ll follow you.', intent: 'agree', accepted: true, actions: [{ type: 'follow_player' }] };
  }
  if (has('recharge at', 'charging station', 'charging post', 'go recharge', 'use the charger', 'charge at')) {
    return { speech: 'On my way to the charging post.', intent: 'guide', accepted: true, actions: [{ type: 'use_charging_station' }] };
  }
  if (has('where can i recharge', 'where to recharge', 'recharge around', 'need a charge', 'find a charger')) {
    return { speech: 'There\'s a charging post on the street — west one by the café, east one by the garden.', intent: 'inform', accepted: true, actions: [] };
  }
  if (has('rooftop', 'upstairs', 'go up', 'top of', 'roof')) {
    if (has('workshop')) return { speech: 'Heading to the workshop roof.', intent: 'guide', accepted: true, actions: [{ type: 'go_to_rooftop', target: 'workshop_rooftop' }] };
    if (has('tower', 'helix')) return { speech: 'Up to the tower roof, then.', intent: 'guide', accepted: true, actions: [{ type: 'go_to_rooftop', target: 'helix_tower_rooftop' }] };
    return { speech: 'I\'ll head up to the café rooftop.', intent: 'guide', accepted: true, actions: [{ type: 'go_to_rooftop', target: 'charge_cafe_rooftop' }] };
  }
  if (has('go to', 'walk to', 'head to', 'travel to', 'meet me at')) {
    if (has('cafe', 'coffee')) return { speech: 'Sure, off to the Charge Café.', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'charge_cafe_interior' }] };
    if (has('garden')) return { speech: 'The garden\'s a nice walk. Coming.', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'public_garden' }] };
    if (has('market')) return { speech: 'To the market, then.', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'market' }] };
    if (has('workshop')) return { speech: 'I\'ll make my way to the workshop.', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'workshop_entrance' }] };
    return { speech: `Sure, I'll head there.`, intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'street_center' }] };
  }
  if (has('moon', 'fly', 'teleport', 'dance', 'swim', 'impossible', 'dragon')) {
    return { speech: `That's not something I can just do. ${name} shakes their head.`, intent: 'refuse', accepted: false, actions: [] };
  }
  return { speech: `Hmm, I'm not sure about that. Ask me something else.`, intent: 'none', accepted: true, actions: [] };
}