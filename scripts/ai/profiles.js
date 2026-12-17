// Plasma City — inference profile selection (pure, Iteration 6).
//
// Which reasoning budget a request gets, decided DETERMINISTICALLY on the game
// side (never by the model): greetings and casual conversation must not spend
// reasoning tokens; an everyday action decision needs none; only genuinely
// complex situations (multi-step goals, ambiguity, conflicting commitments)
// justify bounded reasoning. The profile names map to config.inference.profiles.

import { config } from './config.js';

/** Everyday action directives: a short instruction to do one simple physical thing (EN + HU). */
const DIRECTIVE = [
  /follow me/i, /stop following/i, /don'?t follow/i, /wait( | here|$)/i, /sit down/i, /stand/i,
  /go to\b/i, /walk to\b/i, /head (to|over)\b/i, /come( with| here)?\b/i, /meet me\b/i,
  /look at\b/i, /recharge\b/i, /charge (at|up|yourself)\b/i, /rest\b/i, /stop\b/i, /halt\b/i,
  // Hungarian (the district's citizens speak it; measured: an HU directive must
  // not fall through to the casual profile)
  /kövess( engem)?/i, /kövesd( engem)?/i, /gyere( ide| velem)?/i, /várj( itt)?/i, /ülj le/i,
  /menj (el|oda|erre)/i, /nézd meg/i, /állj meg/i, /tölts/i, /pihenj/i,
];

/** Markers of a request that needs planning: multi-step, sequenced, conditional. */
const COMPLEX_MARKERS = [
  /\b(and then|after that|first\b.*\bthen|before|while|until|once)\b/i,
  /\b(plan|schedule|arrange|organise|organize|coordinate)\b/i,
  /\b(which|where should|what should|how should|should i|should you)\b/i,
  /\b(if|unless|otherwise|instead|rather than)\b.*\b(you|we|i)\b/i,
];

/**
 * Classify one request into an inference profile name.
 * `kind`: 'greeting' | 'player' | 'social' | 'background'.
 * `ctx` (player only): { hasCommitment, conflict, turnCount }.
 * Deterministic; returns 'instant' | 'simple' | 'complex'.
 */
export function classifyTurn(kind, text, ctx = {}) {
  if (kind === 'greeting' || kind === 'social' || kind === 'background') return 'instant';
  // kind === 'player'
  const t = String(text || '').trim();
  if (!t) return 'instant';
  const minChars = (config.inference && config.inference.complexMinChars) || 120;

  // a conflicting commitment (already following/walking somewhere, asked elsewhere) needs interpretation
  if (ctx.conflict) return 'complex';
  if (t.length > minChars) return 'complex';
  for (const re of COMPLEX_MARKERS) if (re.test(t)) return 'complex';

  const directive = DIRECTIVE.some((re) => re.test(t));
  if (directive) {
    // a directive on top of an existing commitment is a conflicting request: planning
    if (ctx.hasCommitment && /(go|walk|head|meet|follow|come|gyere|menj|kövess)\b/i.test(t)) return 'complex';
    return 'simple';
  }
  return 'instant'; // ordinary question / casual conversation
}

/** Resolve a profile name to its settings (config-driven; unknown names fall back). */
export function resolveProfile(name) {
  const inf = config.inference || {};
  const profiles = inf.profiles || {};
  const fallbackName = inf.defaultProfile || 'instant';
  const p = profiles[name] || profiles[fallbackName] || {};
  return {
    name: profiles[name] ? name : fallbackName,
    reasoning: p.reasoning !== false, // default ON when unspecified (safe)
    maxTokens: p.maxTokens || config.maxTokens || 500,
    temperature: p.temperature != null ? p.temperature : config.temperature,
    slim: !!p.slim,
  };
}