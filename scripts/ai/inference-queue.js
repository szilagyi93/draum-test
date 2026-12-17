// Plasma City — inference scheduler (pure).
//
// A bounded queue with ONE active generation at a time and three priority
// tiers (Iteration 5): player conversations > active NPC-to-NPC conversations >
// background reasoning. A higher-tier request cancels an in-flight lower-tier
// one and jumps the queue; same-tier requests never preempt each other.
// Per-NPC cooldowns keep background reasoning rare (never every tick), and
// stale/superseded requests are cancelled. The simulation is never blocked:
// submit() returns immediately and pump() (called from process()) starts the
// next request when the slot is free.

import { config } from './config.js';
import { CancelToken } from './llm-client.js';
import { CancelledError } from './mock-llm.js';

/**
 * Priority tiers: smaller rank = higher priority. The Iteration-6 hierarchy:
 *   P0 cancellation/interruption — operations, not a tier: cancelActive(),
 *      cancelNpc(), barge-in and stall cancels below.
 *   P1 'player'    — direct player interaction (greeting, player messages).
 *   P2             — reserved: active participants in a PLAYER conversation.
 *      With one NPC per player conversation its turns are P1 already; a separate
 *      tier arrives with multi-NPC player conversations (documented, not dead code).
 *   P3 'important' — important autonomous decisions (a critical need's reflection).
 *   P4 'npc'       — NPC-to-NPC conversations.
 *   P5 'background'— nonessential background cognition.
 * While a player conversation is active, nonessential tiers are suspended (see
 * setPlayerConvoActive): new background requests are skipped (never queued, so
 * nothing bursts when the conversation ends), queued NPC/background work waits,
 * and only P1 runs.
 */
export const PRIORITY_RANK = { player: 1, important: 3, npc: 4, background: 5 };

export class InferenceQueue {
  /** @param client an LlmClient (or anything with chat(messages, opts)) */
  constructor(client) {
    this.client = client;
    this.queue = []; // pending requests
    this.active = null; // { request, handle }
    this.cooldownUntil = {}; // npcId -> game time when its background cooldown expires
    this.stats = { freeServed: 0, submitted: 0, served: 0, cancelled: 0, dropped: 0, cooldownSkips: 0, overloadSkips: 0, deferred: 0 };
    this.playerConvoActive = false;
    this._nextId = 1;
    this._now = () => 0; // game-time provider, set by the game side
  }

  setClock(fn) {
    this._now = fn;
  }

  /**
   * A player conversation started/ended (Brain polls the NPC group). On the
   * rising edge, queued background requests are cancelled as obsolete — they
   * were reasoned about a world that just changed — and new nonessential
   * submissions are suspended until it clears.
   */
  setPlayerConvoActive(active) {
    active = !!active;
    if (active === this.playerConvoActive) return;
    this.playerConvoActive = active;
    if (active) {
      for (const r of [...this.queue]) {
        if (r.priority === 'background') {
          this._removePending(r);
          this.stats.cancelled++;
        }
      }
    }
  }

  /** Cancel every in-flight/pending request for an NPC (e.g. it left the tree). */
  cancelNpc(npcId) {
    for (const r of [...this.queue]) if (r.npcId === npcId) this._removePending(r);
    if (this.active && this.active.request.npcId === npcId) this._cancelActive();
  }

  /** Cancel the active generation (if any). */
  cancelActive() {
    if (this.active) this._cancelActive();
  }

  activeRequest() {
    return this.active ? this.active.request : null;
  }

  pendingCount() {
    return this.queue.length + (this.active ? 1 : 0);
  }

  /**
   * Submit a request. opts: { npcId, priority:'player'|'npc'|'background',
   * messages, onToken, maxTokens, temperature }. Returns a handle
   * { id, promise, cancel() }. Rejects immediately (promise) when a background
   * cooldown is active.
   */
  submit(opts) {
    const now = this._now();
    const priority = PRIORITY_RANK[opts.priority] !== undefined ? opts.priority : 'background';
    const rank = PRIORITY_RANK[priority];
    const npcId = opts.npcId;

    // background cooldown: skip rather than queue (never spam the model). The
    // handle resolves null (like a cancellation) so an unobserved skip is not an
    // unhandled rejection; id 0 marks the skip.
    if (priority === 'background') {
      // player conversation active: nonessential cognition is SUSPENDED. Skip
      // (not defer) so nothing piles up and nothing bursts when it ends.
      if (this.playerConvoActive) {
        this.stats.deferred++;
        return { id: 0, priority, promise: Promise.resolve(null), cancel() {} };
      }
      const until = this.cooldownUntil[npcId] || 0;
      if (now < until) {
        this.stats.cooldownSkips++;
        return { id: 0, priority, promise: Promise.resolve(null), cancel() {} };
      }
      // overload guard (Iteration 5): reflection must never pile up behind the
      // player/NPC tiers — with the queue this full, skip it entirely
      if (this.queue.length >= 3) {
        this.stats.overloadSkips++;
        return { id: 0, priority, promise: Promise.resolve(null), cancel() {} };
      }
    }

    this.stats.submitted++;

    // one in-flight per NPC: a higher-tier request supersedes a lower-tier one
    // of the SAME NPC (a player message interrupts its own NPC's background
    // reflection); equal tiers never supersede each other.
    for (const r of [...this.queue]) {
      if (r.npcId !== npcId) continue;
      if (rank < PRIORITY_RANK[r.priority] || (rank === PRIORITY_RANK[r.priority] && priority !== 'background')) this._removePending(r);
    }
    // preemption: same NPC — a same-or-higher tier supersedes the in-flight one
    // (the latest turn wins); any NPC — a higher tier cancels an in-flight lower
    // tier (player interrupts NPC-to-NPC and background; NPC-to-NPC interrupts
    // background). A lower-tier request never cancels an in-flight higher-tier one.
    if (this.active) {
      const activeRank = PRIORITY_RANK[this.active.request.priority];
      const sameNpc = this.active.request.npcId === npcId;
      if ((sameNpc && rank <= activeRank) || activeRank > rank) {
        this._cancelActive(false); // enqueue the player before pumping lower tiers
      }
    }

    const token = new CancelToken();
    const request = {
      id: this._nextId++,
      npcId,
      priority,
      messages: opts.messages,
      albMessages: opts.albMessages,
      onToken: opts.onToken,
      maxTokens: opts.maxTokens,
      temperature: opts.temperature,
      reasoning: opts.reasoning,
      token,
      submittedAt: now,
      resolve: null,
      reject: null,
    };
    const promise = new Promise((resolve, reject) => {
      request.resolve = resolve;
      request.reject = reject;
    });
    // avoid unhandled rejection if the handle is dropped
    promise.catch(() => {});

    const handle = {
      id: request.id,
      priority,
      promise,
      cancel: () => this._cancelRequest(request),
    };
    request.handle = handle;

    // Never evict a higher priority request for a lower one.
    if (this.queue.length >= config.queueMax) {
      this.stats.dropped++;
      const last = this.queue[this.queue.length - 1];
      if (!last || PRIORITY_RANK[last.priority] < rank) {
        request.resolve(null);
        return handle;
      }
      const idx = this.queue.findIndex((r) => r.priority === last.priority);
      this._removePending(this.queue[idx]);
    }

    // tiered insertion: stable within a tier, higher tier always ahead
    let i = this.queue.length;
    while (i > 0 && PRIORITY_RANK[this.queue[i - 1].priority] > rank) i--;
    this.queue.splice(i, 0, request);

    return handle;
  }

  /** Start the next eligible request if the slot is free. Call every tick. */
  pump() {
    if (this.active) return;
    // head of the queue (already ordered: players first)
    while (this.queue.length) {
      // player conversation active: only direct player interaction (P1) runs;
      // P3-P5 work waits (deferred, never dropped) until the conversation ends
      if (this.playerConvoActive && PRIORITY_RANK[this.queue[0].priority] > PRIORITY_RANK.player) return;
      const request = this.queue.shift();
      if (request.handle._cancelled) continue; // superseded while waiting
      this._start(request);
      return;
    }
  }

  _start(request) {
    const token = request.token;
    let firstTokenAt = null;
    const handle = this.client.chat(request.messages, {
      priority: request.priority,
      albMessages: request.albMessages,
      onToken: (t) => {
        if (firstTokenAt == null) firstTokenAt = this._now();
        request.onToken?.(t);
      },
      signal: token,
      maxTokens: request.maxTokens,
      temperature: request.temperature,
      reasoning: request.reasoning,
    });
    this.active = { request, handle, firstTokenAt: () => firstTokenAt };

    handle.result.then(
      (text) => {
        if (this.active && this.active.request === request) {
          this.active = null;
          if (handle.providerName === 'free-alb') this.stats.freeServed++;
          this.stats.served++;
          if (request.npcId) this._setCooldown(request);
          request.resolve(text);
          this.pump();
        }
      },
      (err) => {
        if (this.active && this.active.request === request) {
          this.active = null;
          if (err && err.cancelled) this.stats.cancelled++;
          else this.stats.cancelled++; // a failed request also frees the slot
          if (! (err && err.cancelled)) request.reject(err);
          else request.resolve(null); // cancellation resolves null (not an error to show)
          this.pump();
        }
      },
    );
  }

  _setCooldown(request) {
    if (request.priority !== 'background') return;
    this.cooldownUntil[request.npcId] = this._now() + config.backgroundCooldownS;
  }

  _cancelRequest(request) {
    request.handle._cancelled = true;
    if (this.active && this.active.request === request) {
      this._cancelActive();
    } else {
      const i = this.queue.indexOf(request);
      if (i >= 0) {
        this.queue.splice(i, 1);
        this.stats.cancelled++;
        request.resolve(null);
      }
    }
  }

  _cancelActive(pump = true) {
    const { request, handle } = this.active;
    this.active = null;
    this.stats.cancelled++;
    try {
      handle.cancel();
    } catch {
      /* ignore */
    }
    request.resolve(null); // cancellation is not an error the player sees
    if (pump) this.pump();
  }

  _removePending(request) {
    const i = this.queue.indexOf(request);
    if (i >= 0) {
      this.queue.splice(i, 1);
      request.handle._cancelled = true;
      request.resolve(null);
    }
  }
}