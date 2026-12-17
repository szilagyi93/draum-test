// Plasma City — NPC Observatory data layer (pure).
//
// A bounded chronological event timeline plus a live per-NPC state snapshot the
// dev overlay reads. Evidence discipline (from Neon District): every event says
// WHAT KIND of evidence it is, so a player/NPC statement is never recorded as an
// executed action and a plan is never recorded as a completion. No hidden
// chain-of-thought is stored — only concise decision summaries and observable
// evidence.

export const EVENT_SOURCES = ['observation', 'statement_player', 'statement_npc', 'belief', 'plan', 'execution', 'failure'];

export const EVENT_CATEGORIES = ['decision', 'movement', 'conversation', 'action', 'perception', 'llm', 'system'];

const MAX_EVENTS = 90;

export class Observatory {
  constructor() {
    this.events = []; // { t, npcId, category, source, message, outcome }
    this.npcState = {}; // npcId -> live snapshot
    this._t = 0;
    this.seq = 0;
  }

  tick(t) {
    this._t = t;
  }

  /**
   * Record an event. source must be one of EVENT_SOURCES (evidence kind);
   * outcome: 'n/a' | 'started' | 'success' | 'failed' | 'cancelled'.
   */
  record({ npcId = null, category = 'system', source = 'observation', message, outcome = 'n/a' }) {
    if (!EVENT_SOURCES.includes(source)) source = 'observation';
    if (!EVENT_CATEGORIES.includes(category)) category = 'system';
    this.events.push({
      seq: this.seq++,
      t: Math.round(this._t * 100) / 100,
      npcId,
      category,
      source,
      message: String(message || '').slice(0, 240),
      outcome,
    });
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
  }

  /** Recent events, newest last (optionally filtered to one NPC or category). */
  timeline({ npcId, category, limit = 40 } = {}) {
    let ev = this.events;
    if (npcId) ev = ev.filter((e) => e.npcId === npcId);
    if (category) ev = ev.filter((e) => e.category === category);
    return ev.slice(-limit);
  }

  /** Publish/refresh one NPC's live snapshot for the overlay. */
  setNpcState(npcId, state) {
    this.npcState[npcId] = { ...(this.npcState[npcId] || {}), ...state, updatedAt: this._t };
  }

  getNpcState(npcId) {
    return this.npcState[npcId] || null;
  }

  allNpcStates() {
    return Object.values(this.npcState);
  }

  clear() {
    this.events = [];
    this.npcState = {};
  }
}