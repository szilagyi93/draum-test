import { venues } from '../district.js';
// Plasma City — utility-based autonomy (pure, deterministic).
//
// Routine behaviour never calls the model. Each NPC carries a few needs that
// drift over time; every staggered decision tick the brain scores a handful of
// candidate activities against those needs, the NPC's personality and distance,
// and picks the best. The LLM is reserved for conversation, interpreting player
// intent and genuinely unusual situations. Active player commitments win over
// routine — except when a need becomes critical (an exhausted NPC stops to rest
// rather than follow forever).

import { getLocation } from './locations.js';

// how fast each need drifts per second (baseline; modified by context)
export const DECAY = {
  energy: 1 / 240, // ~4 min to drain from full if never resting
  social: 1 / 150, // builds while alone
  curiosity: 1 / 200,
  stress: 1 / 300, // eases on its own when calm
};

export const CRITICAL = { energy: 0.16, stress: 0.9 };

/**
 * Drift one NPC's needs by dt. `ctx`: { resting, charging, walking, crowded,
 * hour, onShift, socializing }. Mutates and returns `needs`.
 */
export function stepNeeds(needs, dt, ctx = {}) {
  needs.energy = clamp(needs.energy - DECAY.energy * dt * (ctx.walking ? 1.5 : 1) + (ctx.resting || ctx.charging ? 0.06 * dt : 0), 0, 1);
  needs.social = clamp(needs.social + (ctx.socializing || ctx.crowded ? -0.04 * dt : DECAY.social * dt), 0, 1);
  needs.curiosity = clamp(needs.curiosity + (ctx.walking ? -0.01 * dt : DECAY.curiosity * dt), 0, 1);
  const stressUp = ctx.crowded ? 0.02 : 0;
  const stressDown = ctx.resting ? 0.05 : ctx.walking ? 0.01 : 0.02;
  needs.stress = clamp(needs.stress + (stressUp - stressDown) * dt, 0, 1);
  return needs;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function distTo(pos, locId) {
  const l = getLocation(locId);
  if (!l) return Infinity;
  return Math.hypot(l.pos[0] - pos.x, l.pos[1] - pos.y, l.pos[2] - pos.z);
}

/** Candidate "interesting" places an explore impulse can pick from. */
const INTERESTING = [...venues.map(v => v.id), 'public_garden', 'market', 'noodle_bar', 'charge_cafe_rooftop', 'helix_tower_rooftop', 'workshop_rooftop', 'street_center'];
const CHARGERS = ['charger_west', 'charger_east'];

/**
 * Score every candidate activity and return the best as
 * { activity, target (location id | null), reason, scores }. `profile` carries
 * personality + home/work; `ctx` carries perception (nearby people, player),
 * current activity and the NPC's position. Deterministic given its inputs.
 *
 * Tuning intent: wandering at home (idle) is the strong default; a drive only
 * wins when it is genuinely high, so healthy NPCs keep to their beat instead of
 * constantly resting or exploring.
 */
export function decideActivity(profile, needs, pos, ctx = {}) {
  const p = profile.personality;
  const scores = {};
  const here = ctx.currentLocation || null;
  const someoneNear = (ctx.nearbyNpcs && ctx.nearbyNpcs.length) || (ctx.playerNearby && ctx.playerNearby);

  // idle: wander near home — the baseline everything must beat
  scores.idle = 0.7 + (ctx.idleBonus || 0);

  // rest: only when tired or stressed
  scores.rest = Math.max(0, 0.42 - needs.energy) * 3.5 + Math.max(0, needs.stress - 0.6) * 2.2 + (ctx.resting ? 0.4 : 0);

  // charge: a low-energy NPC with a reachable post prefers it to resting in
  // place — but only a post this citizen KNOWS (Iteration 6 individual knowledge)
  const knownChargers = (ctx.knownPlaces ? CHARGERS.filter((c) => ctx.knownPlaces.includes(c)) : CHARGERS)
    .filter((c) => !ctx.reachableChargers || ctx.reachableChargers.includes(c));
  let chargeTarget = null;
  let chargeBest = Infinity;
  for (const c of knownChargers) {
    const d = distTo(pos, c);
    if (d < chargeBest) {
      chargeBest = d;
      chargeTarget = c;
    }
  }
  scores.charge = needs.energy < 0.45 && chargeTarget ? (0.45 - needs.energy) * 3.5 + Math.max(0, 1 - chargeBest / 30) : -1;

  // work: only for a NPC with a workplace, and only while "on shift"
  scores.work = profile.workLocation && ctx.onShift ? 0.85 + p.diligence * 0.8 + (here === profile.workLocation ? 0.4 : 0) : -1;

  // explore: only the curious
  scores.explore = Math.max(0, needs.curiosity - 0.45) * 2.2 + Math.max(0, p.curiosity - 0.5) * 1.6 - (needs.energy < 0.3 ? 1.5 : 0);

  // socialize: when the social need has built up, ideally with someone around
  scores.socialize = Math.max(0, needs.social - 0.5) * 2.2 + p.sociability * 0.4 + (someoneNear ? 0.6 : -0.7);

  // pick the best
  let best = null;
  let bestScore = -Infinity;
  for (const [activity, score] of Object.entries(scores)) {
    if (score > bestScore) {
      bestScore = score;
      best = activity;
    }
  }

  let target = null;
  let reason = '';
  switch (best) {
    case 'rest':
      target = needs.energy < 0.2 && profile.homeLocation ? profile.homeLocation : null; // rest in place, or head home if desperate
      reason = `energy ${Math.round(needs.energy * 100)}%`;
      break;
    case 'charge':
      target = chargeTarget;
      reason = `energy low, ${chargeTarget} is ${Math.round(chargeBest)}m away`;
      break;
    case 'work':
      target = profile.workLocation || null;
      reason = 'on shift';
      break;
    case 'explore': {
      // exploration considers only places this citizen knows: initial knowledge,
      // observed nearby, told or visited (Iteration 6). An unfamiliar area can
      // still be explored once it is perceived — perception feeds the knowledge.
      const pool = INTERESTING.filter((id) => id !== here && (!ctx.knownPlaces || ctx.knownPlaces.includes(id)));
      const opts = pool.map((id) => ({ id, d: distTo(pos, id) })).sort((a, b) => a.d - b.d);
      target = opts.length ? opts[0].id : null;
      reason = 'curious';
      break;
    }
    case 'socialize':
      target = ctx.approachTarget || null;
      reason = someoneNear ? 'someone is nearby' : 'feeling lonely';
      break;
    default:
      target = null;
      reason = 'keeping to its beat';
      break;
  }

  return { activity: best, target, reason, scores, score: bestScore };
}

/**
 * Should an active commitment (following / walking to a player request) yield to
 * a critical need? ND-style: exhaustion or max stress breaks orders.
 */
export function commitmentYields(needs) {
  return needs.energy < CRITICAL.energy || needs.stress > CRITICAL.stress;
}