// Plasma City — NPC-to-NPC social autonomy (pure, Iteration 5).
//
// Two halves, kept apart like the rest of the AI:
//  1. DETERMINISTIC utility (no LLM): whether an NPC should initiate a
//     conversation with a nearby citizen — social need, distance, personality
//     compatibility, cooldowns, existing commitments and the district-wide
//     conversation cap. This is what keeps the LLM out of the loop for routine
//     social behaviour and prevents infinite chatter.
//  2. PROMPT assembly for the actual dialogue turns: the model reasons only
//     when a conversation is genuinely happening, grounded in what the speaker
//     perceives (never omniscient) and in its own bounded memory.
//
// Conversation state lives on the NPCs (`npc.social`) and the shared board on
// the Brain (`SocialBoard`): pair cooldowns and the active-conversation count.

import { identityText } from './npc-profiles.js';
import { describeActions } from './actions.js';
import { CRITICAL } from './utility.js';
import { config } from './config.js';

/** Pair key for cooldowns: order-independent. */
export function pairKey(a, b) {
  return [a, b].sort().join('|');
}

/**
 * Personality compatibility 0..1 — how well two citizens might gel.
 * Sociability dominates; shared warmth helps; clashing assertiveness hurts.
 * Deterministic given the two profiles.
 */
export function compatibility(a, b) {
  const pa = a.personality;
  const pb = b.personality;
  const socio = (pa.sociability + pb.sociability) / 2;
  const warmth = (pa.warmth + pb.warmth) / 2;
  const clash = 1 - Math.abs((pa.assertiveness || 0.5) - (pb.assertiveness || 0.5));
  const patience = (pa.patience + pb.patience) / 2;
  return Math.max(0, Math.min(1, socio * 0.5 + warmth * 0.25 + patience * 0.15 + clash * 0.1));
}

/** What one citizen may legitimately know about another they just approached. */
export function partnerSummary(other) {
  const p = other.profile;
  const observed = [];
  if (other.currentActivity) observed.push(`currently ${other.currentActivity}`);
  if (other.mode) observed.push(`mode ${other.mode}`);
  return `${p.name} — ${p.role}${p.occupation ? ` (${p.occupation})` : ''}${observed.length ? `, ${observed.join(', ')}` : ''}`;
}

/**
 * Shared district social board (one instance on the Brain): pair cooldowns,
 * self cooldowns and the district-wide cap. The cap counts BOTH talking
 * conversations (`activeConversations`) and in-flight approaches (`threads`),
 * so a second citizen cannot start chasing someone while a first approach is
 * already walking — the race that would otherwise produce two simultaneous
 * "initiations" for one district slot. Pure data + tiny methods; game time in s.
 */
export class SocialBoard {
  constructor() {
    this.pairCooldowns = {}; // pairKey -> game time when it expires
    this.selfCooldowns = {}; // npcId -> game time when it expires
    this.activeConversations = 0; // registered talking conversations
    this.threads = 0; // in-flight approaches (initiated, not yet talking)
  }

  pairReady(a, b, now) {
    return now >= (this.pairCooldowns[pairKey(a, b)] || 0);
  }

  selfReady(id, now) {
    return now >= (this.selfCooldowns[id] || 0);
  }

  canStart(a, b, now) {
    if (this.activeConversations + this.threads >= (config.social.maxActive ?? 1)) return false;
    if (!this.pairReady(a, b, now)) return false;
    return this.selfReady(a, now) && this.selfReady(b, now);
  }

  /** An approach began: it occupies a district slot until it ends. */
  beginThread() {
    this.threads++;
  }

  /** Free one slot (approach ended without a conversation, or converted). */
  endThread() {
    this.threads = Math.max(0, this.threads - 1);
  }

  /** The conversation itself began (face to face). */
  registerStart() {
    this.activeConversations++;
  }

  /** End a conversation: start both cooldowns, free the district slot. */
  registerEnd(a, b, now) {
    this.activeConversations = Math.max(0, this.activeConversations - 1);
    this.endThread();
    this.pairCooldowns[pairKey(a, b)] = now + (config.social.pairCooldownS ?? 110);
    this.selfCooldowns[a] = now + (config.social.selfCooldownS ?? 55);
    this.selfCooldowns[b] = now + (config.social.selfCooldownS ?? 55);
  }

  /** Cool a pair without a conversation (an approach that never happened). */
  setPairCooldown(a, b, now) {
    this.pairCooldowns[pairKey(a, b)] = now + (config.social.pairCooldownS ?? 110);
  }
}

/**
 * DETERMINISTIC invitation evaluation (no LLM): may the receiving citizen drop
 * what it is doing and wait for the approaching one? An invitation is not a
 * mandatory interruption — it is judged against hard priorities and the
 * receiver's personality/needs:
 *   - charging, critical energy and ANY existing commitment (including player
 *     commitments — those are never silently cleared) decline outright;
 *   - otherwise a sociability/warmth-driven openness score plus compatibility
 *     with the visitor decides. The initiator re-checks every tick, so a
 *     declining receiver whose social need rises can still turn into an
 *     acceptance mid-approach (postponement).
 * @returns {{ accept: boolean, reason: string }}
 */
export function evaluateInvitation(me, from) {
  if (me.mode === 'charge') return { accept: false, reason: 'charging' };
  if (me.needs.energy < CRITICAL.energy) return { accept: false, reason: 'exhausted — needs to rest' };
  if (me._commitment) return { accept: false, reason: 'committed to something else' };
  if (me.convo.active) return { accept: false, reason: 'talking to the player' };
  if (me.social && me.social.active) return { accept: false, reason: 'already in a conversation' };
  if (me.mode === 'follow') return { accept: false, reason: 'following' };
  const p = me.profile.personality;
  const openness = Math.max(0, me.needs.social - 0.35) * 1.2 + p.sociability * 0.5 + p.warmth * 0.3 - (p.cautiousness || 0.5) * 0.2;
  const score = openness + compatibility(me.profile, from.profile) * 0.6;
  const floor = 0.55;
  return score >= floor
    ? { accept: true, reason: `open to the chat (${score.toFixed(2)})` }
    : { accept: false, reason: `not in the mood (${score.toFixed(2)})` };
}

/**
 * DETERMINISTIC initiation decision (no LLM).
 *
 * @param me     the deciding NPC
 * @param now    game time (s)
 * @param ctx    { mode, hasCommitment, playerConvoActive, board,
 *                 candidates: [{ npc, distance }] within initiateRange }
 * @returns { ok:true, target, reason, score } | { ok:false, reason }
 */
export function shouldInitiate(me, now, ctx) {
  const S = config.social;
  if (!S.enabled) return { ok: false, reason: 'social disabled' };
  if (me.social && me.social.active) return { ok: false, reason: 'already in a conversation' };
  if (ctx.playerConvoActive) return { ok: false, reason: 'the player is talking to me' };
  if (ctx.hasCommitment) return { ok: false, reason: 'committed to something else' };
  if (me.mode === 'charge' || me.mode === 'rest' || me.mode === 'wait' || me.mode === 'navigate' || me.mode === 'follow') {
    return { ok: false, reason: `busy (${me.mode})` };
  }
  if (me.needs.social < (S.initiateThreshold ?? 0.68)) {
    return { ok: false, reason: `social need ${Math.round(me.needs.social * 100)}% below threshold` };
  }
  const board = ctx.board;
  if (!board) return { ok: false, reason: 'no social board' };
  if (board.activeConversations >= (S.maxActive ?? 1)) return { ok: false, reason: 'district conversations at cap' };

  let best = null;
  for (const c of ctx.candidates || []) {
    const other = c.npc;
    if (!other || other === me) continue;
    if (c.distance > (S.initiateRange ?? 14)) continue;
    if (other.social && other.social.active) continue; // they are already talking
    // Iteration 5: navigating/committed candidates are ALLOWED — the invitation
    // is theirs to weigh (evaluateInvitation): an accepted receiver stops and
    // waits, a declined one (charging, resting, following, committed, uninterested)
    // ends the chase. Only hard-priority states are skipped here.
    if (other.mode === 'charge' || other.mode === 'rest' || other.mode === 'follow') continue;
    if (!board.canStart(me.profileId, other.profileId, now)) continue;
    const compat = compatibility(me.profile, other.profile);
    if (compat < (S.compatibilityFloor ?? 0.35)) continue;
    // score: need drive + closeness + compatibility + their openness
    const openness = Math.max(0, other.needs.social - 0.3) * 0.8 + other.profile.personality.sociability * 0.4;
    const score = (me.needs.social - (S.initiateThreshold ?? 0.68)) * 1.6 + (1 - c.distance / (S.initiateRange ?? 14)) * 0.5 + compat * 0.8 + openness * 0.5;
    if (!best || score > best.score) best = { npc: other, distance: c.distance, compat, score };
  }
  if (!best) return { ok: false, reason: 'no compatible candidate' };
  return {
    ok: true,
    target: best.npc,
    reason: `social ${Math.round(me.needs.social * 100)}%, ${best.npc.profile.name} is ${best.distance.toFixed(1)} m away (compatibility ${best.compat.toFixed(2)})`,
    score: best.score,
  };
}

const SOCIAL_SCHEMA =
  'Respond with ONLY one JSON object, no code fences and no text around it:\n' +
  '{"speech": "your in-character reply", "intent": "guide|inform|refuse|agree|disagree|clarify|none", ' +
  '"accepted": true/false, "actions": [ {"type": "...", ...params} ], "reason": "optional short reason", ' +
  '"memory": [{"text": "a thing worth remembering", "importance": 0.0-1.0}]}';

/**
 * Build the message list for one social-conversation turn.
 * @param p     { speakerProfile, partnerSummaryText, observationText, memoryContext,
 *                conversation:[{role:'npc'|'partner', text}], userMessage }
 */
export function buildSocialMessages(p) {
  const sys = [];
  sys.push(identityText(p.speakerProfile));
  sys.push('');
  sys.push('=== This moment (Iteration 5: you are talking to another citizen, face to face) ===');
  sys.push(`You stepped over to talk to: ${p.partnerSummaryText}.`);
  sys.push('');
  sys.push('How this conversation works:');
  sys.push('- You are TWO citizens talking in the district. Keep it natural and short: one short sentence per turn, roughly 10-30 spoken tokens, unless the moment truly demands more.');
  sys.push('- Base everything on what you can actually perceive (below) and what you were told in this conversation. You do NOT know the other citizen\'s inner life, memories or private thoughts — only what you observe and what they tell you.');
  sys.push('- Your statements are your OPINIONS, not objective facts. It is fine to disagree, to be unsure, to refuse a small request, or to ask a question back — according to your personality.');
  sys.push('- You may mention nearby places or what you both can see. You may propose a simple physical action only if you genuinely intend to carry it out.');
  sys.push('- Never claim an action already succeeded; the game executes it and reports the real result afterwards.');
  sys.push('- The conversation ends on its own after a few turns; do not drag it out, do not repeat a greeting you already gave.');
  sys.push(SOCIAL_SCHEMA);
  sys.push('');
  sys.push(describeActions());
  sys.push('');
  sys.push('=== What you currently perceive (direct observations only) ===');
  sys.push(p.observationText || '(nothing in particular)');
  if (p.memoryContext) {
    sys.push('');
    sys.push('=== Your recent memory ===');
    sys.push(p.memoryContext);
  }

  const messages = [{ role: 'system', content: sys.join('\n') }];
  const hist = (p.conversation || []).slice(-6);
  for (const turn of hist) {
    if (!turn || !turn.text) continue;
    // partner's words are input to you; your own words are your output
    messages.push({ role: turn.role === 'npc' ? 'assistant' : 'user', content: turn.text });
  }
  messages.push({ role: 'user', content: p.userMessage });
  return messages;
}

/** The opening turn: the initiator greets (grounded, in character, no repetition). */
export function socialGreetingPrompt(partnerSummaryText, alreadyTalkedBefore) {
  if (alreadyTalkedBefore) {
    return `(You already had a conversation with ${partnerSummaryText.split('—')[0].trim()} earlier. Acknowledge that briefly if natural, then start a NEW short topic from what you can both see right now. Do not repeat the old greeting.)`;
  }
  return `(You walked up to ${partnerSummaryText.split('—')[0].trim()} and are greeting them. Start a short conversation in character — refer to something you can both perceive (the place, the time of day, what they are doing). No action needed yet.)`;
}

/** A follow-up turn: respond to the partner's latest statement. */
export function socialReplyPrompt(lastStatement) {
  return `(${lastStatement ? `They just said: "${lastStatement}".` : ''} Respond in character and keep the conversation moving: agree, disagree, ask something, share an opinion, or steer to something you both can see. One to three sentences.)`;
}

/**
 * The opening of a directions request (Iteration 6): the asker walked up to
 * ask; the question reaches the partner as the asker's first spoken sentence,
 * and the partner answers from THEIR own knowledge (their memory context).
 * The place is a hint for the asker's first sentence only.
 */
export function socialAskPrompt(place, partnerSummaryText) {
  const name = partnerSummaryText.split('—')[0].trim();
  const what = place ? ` You are looking for ${place}.` : '';
  return `(You walked up to ${name} to ask for directions.${what} Ask them briefly, in character.)`;
}