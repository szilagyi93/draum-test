// Plasma City — bounded short-term memory + individual spatial knowledge (pure, per-NPC).
//
// Each NPC owns one instance, so memories are isolated by identity (one NPC's
// conversation never leaks into another's). Everything is a small ring buffer:
// recent conversation, active commitments, recent action outcomes, notable
// observations, overheard sentences — plus (Iteration 6) PLACES: what this
// citizen has observed, visited, been told or inferred about, each with
// provenance, confidence, familiarity and visit count. An NPC does not know a
// place because the navigation system can route there; it knows it because it
// saw it, went there, or was told (by whom, when, how reliably).
//
// Persistence interface (for a later iteration's PostgreSQL + vector retrieval):
// `serialize()` returns a plain JSON-safe object and `hydrate(data)` restores
// one; pass a `store` ({ save(npcId, data), load(npcId) -> data|null }) to the
// constructor and it is saved after every mutation and loaded at construction.
// The default store is the in-process object above — no database dependency yet.

import { locationName } from './locations.js';

const MAX_CONVERSATION = 10; // turns (player + npc)
const MAX_ACTIONS = 6;
const MAX_OBSERVATIONS = 6;
const MAX_COMMITMENTS = 4;
const MAX_HEARD = 6; // overheard sentences (Iteration 5 eavesdropping)
const MAX_PLACES = 40; // spatial knowledge entries (bounded; familiarity prunes)

export class Memory {
  /** @param store optional { save(npcId, data), load(npcId) } persistence hook */
  constructor(store = null, npcId = '') {
    this.store = store;
    this.npcId = npcId;
    this.conversation = []; // { role: 'player'|'npc', text, t }
    this.commitments = []; // { kind, target, t, note }  (active promises)
    this.actions = []; // { type, target, outcome, reason, t }
    this.observations = []; // { text, t }
    this.heard = []; // { text, speaker, distance, t } — overheard, WITH provenance
    // individual spatial knowledge: id -> entry (Iteration 6)
    this.places = {}; // { id: { id, x, y, z, floor, firstSeen, lastSeen, visits,
    //                  source: 'initial'|'observed'|'visited'|'told'|'inferred',
    //                  confidence 0..1, toldBy?, note? } }
    this._t = 0;
  }

  /** Advance the memory clock (game time seconds). */
  tick(t) {
    this._t = t;
  }

  addConversation(role, text) {
    if (!text) return;
    this.conversation.push({ role, text: String(text).slice(0, 500), t: this._t });
    if (this.conversation.length > MAX_CONVERSATION) this.conversation.splice(0, this.conversation.length - MAX_CONVERSATION);
  }

  /** A promise the NPC is acting on (following the player, walking to a place…). */
  addCommitment(kind, target, note) {
    this.commitments = this.commitments.filter((c) => c.kind !== kind || c.target !== target);
    this.commitments.push({ kind, target: target ?? null, note: note || '', t: this._t });
    if (this.commitments.length > MAX_COMMITMENTS) this.commitments.shift();
  }

  clearCommitment(kind, target) {
    if (target === undefined) this.commitments = this.commitments.filter((c) => c.kind !== kind);
    else this.commitments = this.commitments.filter((c) => !(c.kind === kind && c.target === target));
  }

  hasCommitment(kind, target) {
    if (target === undefined) return this.commitments.some((c) => c.kind === kind);
    return this.commitments.some((c) => c.kind === kind && c.target === target);
  }

  getCommitment(kind) {
    return this.commitments.find((c) => c.kind === kind) || null;
  }

  /** Record how an action turned out. outcome: 'success' | 'failed' | 'cancelled'. */
  addAction(type, target, outcome, reason) {
    this.actions.push({ type, target: target ?? null, outcome, reason: reason || '', t: this._t });
    if (this.actions.length > MAX_ACTIONS) this.actions.splice(0, this.actions.length - MAX_ACTIONS);
  }

  addObservation(text) {
    if (!text) return;
    this.observations.push({ text: String(text).slice(0, 200), t: this._t });
    if (this.observations.length > MAX_OBSERVATIONS) this.observations.splice(0, this.observations.length - MAX_OBSERVATIONS);
  }

  /**
   * Overhear one spoken sentence (Iteration 5 eavesdropping). Provenance is
   * kept: WHO spoke, how far away, and that this is a REPORTED statement —
   * something heard, not something directly observed. An overheard statement
   * is never recorded as an observation or an executed action.
   */
  addHeard(speakerName, text, distance) {
    if (!text || !speakerName) return;
    this.heard.push({
      text: String(text).slice(0, 200),
      speaker: String(speakerName),
      distance: distance == null ? null : Math.round(distance * 10) / 10,
      t: this._t,
    });
    if (this.heard.length > MAX_HEARD) this.heard.splice(0, this.heard.length - MAX_HEARD);
  }

  // ---- individual spatial knowledge (Iteration 6) ------------------------------

  _persist() {
    if (this.store && this.npcId) {
      try {
        this.store.save(this.npcId, this.serialize());
      } catch {
        /* a store failure never breaks the game */
      }
    }
  }

  /**
   * Record a place this citizen now knows something about. `source` ranks the
   * provenance: 'initial' (who they are), 'observed' (seen from where they
   * stand), 'visited' (they have been there), 'told' (another citizen said —
   * kept WITH the speaker), 'inferred'. Re-observation refreshes position,
   * raises confidence slightly and never downgrades a stronger source.
   */
  knowPlace(id, pos, t, source = 'observed', extra = {}) {
    if (!id) return;
    const cur = this.places[id];
    // initial and observed are both SELF knowledge (same rank: re-observation
    // of a place you inherently know must not inflate its confidence)
    const rank = { inferred: 1, told: 2, initial: 3, observed: 3, visited: 4 };
    const entry = cur || {
      id,
      x: pos ? pos[0] : extra.x ?? null,
      y: pos ? pos[1] : extra.y ?? null,
      z: pos ? pos[2] : extra.z ?? null,
      floor: extra.floor != null ? extra.floor : pos ? Math.round(pos[1]) : 0,
      firstSeen: t,
      lastSeen: t,
      visits: 0,
      source: 'inferred',
      confidence: 0.4,
    };
    if (pos) {
      entry.x = pos[0];
      entry.y = pos[1];
      entry.z = pos[2];
    }
    entry.lastSeen = t;
    // confidence grows on FIRST knowledge of a kind or on a stronger source —
    // a re-observation at the same rank only refreshes time/position (perception
    // runs twice a second; it must not saturate confidence)
    const upgraded = !cur || (rank[source] ?? 0) > (rank[entry.source] ?? 0);
    if (upgraded) {
      entry.source = source;
      entry.confidence = Math.min(1, (cur ? entry.confidence : 0.4) + (source === 'visited' ? 0.45 : source === 'initial' ? 0.4 : 0.25));
    } else if (source === 'visited') {
      entry.confidence = Math.min(1, entry.confidence + 0.05);
    }
    if (extra.toldBy) entry.toldBy = extra.toldBy;
    if (extra.note) entry.note = extra.note;
    this.places[id] = entry;
    const ids = Object.keys(this.places);
    if (ids.length > MAX_PLACES) {
      // prune the least familiar / least recently seen
      ids.sort((a, b) => this.places[a].confidence + this.places[a].visits * 0.2 - (this.places[b].confidence + this.places[b].visits * 0.2));
      for (const drop of ids.slice(0, ids.length - MAX_PLACES)) delete this.places[drop];
    }
    this._persist();
  }

  /** A visit actually happened: the strongest provenance there is. */
  visitPlace(id, t) {
    const cur = this.places[id];
    if (cur) {
      cur.visits++;
      cur.lastSeen = t;
      cur.source = 'visited';
      cur.confidence = Math.min(1, Math.max(cur.confidence, 0.85) + 0.05);
    }
    this._persist();
  }

  /** What this citizen knows about a place id (null when it knows nothing). */
  recall(id) {
    return this.places[id] || null;
  }

  /** Familiar enough to navigate to or promise to go? */
  familiar(id) {
    const p = this.places[id];
    return !!p && (p.source === 'visited' || p.source === 'observed' || p.source === 'initial' || p.confidence >= 0.5);
  }

  /** Every place id this citizen knows (for prompts, validation and exploration). */
  knownPlaceIds() {
    return Object.keys(this.places);
  }

  /** Places known from having actually been there (familiarity for the utility brain). */
  visitedPlaceIds() {
    return Object.keys(this.places).filter((id) => this.places[id].source === 'visited' || this.places[id].visits > 0);
  }

  // ---- persistence interface (PostgreSQL/vector retrieval can plug in here) ----

  /** A plain JSON-safe snapshot of everything this NPC remembers. */
  serialize() {
    return {
      conversation: this.conversation,
      commitments: this.commitments,
      actions: this.actions,
      observations: this.observations,
      heard: this.heard,
      places: this.places,
      t: this._t,
    };
  }

  /** Restore a serialize() snapshot (a store's load result). */
  hydrate(data) {
    if (!data) return;
    this.conversation = data.conversation || [];
    this.commitments = data.commitments || [];
    this.actions = data.actions || [];
    this.observations = data.observations || [];
    this.heard = data.heard || [];
    this.places = data.places || {};
    this._t = data.t || 0;
  }

  /** Recent conversation as [{role, text}] for the prompt (oldest first). */
  recentConversation() {
    return this.conversation.map((c) => ({ role: c.role, text: c.text }));
  }

  /** Compact text block for the system prompt: commitments, actions, observations, known places. */
  toContext() {
    const lines = [];
    if (this.commitments.length) {
      lines.push('Active commitments: ' + this.commitments.map((c) => `${c.kind}${c.target ? ` (${c.target})` : ''}${c.note ? ` — ${c.note}` : ''}`).join('; ') + '.');
    }
    const recent = this.actions.slice(-3).filter((a) => a.outcome !== 'success');
    if (recent.length) {
      lines.push('Recent action outcomes: ' + recent.map((a) => `${a.type}${a.target ? ` ${a.target}` : ''} ${a.outcome}${a.reason ? ` (${a.reason})` : ''}`).join('; ') + '.');
    }
    if (this.observations.length) {
      lines.push('Notable observations: ' + this.observations.map((o) => o.text).join('; ') + '.');
    }
    if (this.heard.length) {
      // provenance: reported speech, attributed to its speaker — never facts
      lines.push(
        'Heard from others nearby (reported, not observed by you): ' +
          this.heard.map((h) => `${h.speaker}${h.distance != null ? ` (~${h.distance} m away)` : ''} said "${h.text}"`).join('; ') + '.',
      );
    }
    const known = Object.values(this.places)
      .sort((a, b) => b.confidence + b.visits * 0.2 - (a.confidence + a.visits * 0.2))
      .slice(0, 10);
    if (known.length) {
      lines.push(
        'Places you know (with how you know them): ' +
          known
            .map((p) => {
              const how =
                p.source === 'visited'
                  ? `you have been there (${p.visits} time${p.visits === 1 ? '' : 's'})`
                  : p.source === 'told'
                    ? `${p.toldBy || 'someone'} told you about it — not verified by you${p.note ? `: "${p.note}"` : ''}`
                    : p.source === 'observed' || p.source === 'initial'
                      ? 'you know it'
                      : 'you are unsure about it';
              return `${locationName(p.id)} [${p.id}] (${how})`;
            })
            .join('; ') + '.',
      );
    }
    return lines.join('\n');
  }

  /** A short human summary for the Observatory. */
  summary() {
    return {
      conversationTurns: this.conversation.length,
      commitments: this.commitments.map((c) => c.kind + (c.target ? `:${c.target}` : '')),
      lastAction: this.actions.length ? this.actions[this.actions.length - 1] : null,
      observations: this.observations.length,
      overheard: this.heard.slice(-3),
      knownPlaces: Object.keys(this.places).length,
      visitedPlaces: this.visitedPlaceIds(),
    };
  }
}