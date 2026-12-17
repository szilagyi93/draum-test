// Plasma City — validated action registry (pure).
//
// The LLM may only PROPOSE actions from this registry; the game validates and
// executes them. Nothing here touches the scene: validation takes plain context
// the game assembles (positions, who exists, what is reachable, current mode),
// so the whole registry is testable in Node. Execution lives in the NPC.
//
// Two validation layers:
//   validateShape(action)    — structural: known type, params present/typed/bounded
//   validateSemantics(a, ctx)— live state: target exists, is reachable, the NPC
//                              can do it now, no conflict, within bounds
// An action is reported successful only when it PHYSICALLY completes (the NPC
// arrives, the charge runs), never because a timer expired or the model asked.

import { resolveLocation, getLocation } from './locations.js';
import { isReachable } from './nav-graph.js';

// kind: 'immediate' (done at once) | 'navigate' (walk there, success on arrival)
// | 'mode' (a standing state) | 'stop' (ends a mode)
export const ACTION_TYPES = {
  speak: { kind: 'immediate', params: { text: 'string?' }, description: 'say something (the main speech already covers this)' },
  wait: { kind: 'immediate', params: { seconds: 'number? (0-60)' }, description: 'stand and wait briefly' },
  look_at: { kind: 'immediate', params: { target: 'string (a place or direction)' }, description: 'turn to face a place or direction' },
  move_to: { kind: 'navigate', params: { target: 'string (place id or name)' }, description: 'walk to a place' },
  approach_player: { kind: 'navigate', params: { distance: 'number? (1-4)' }, description: 'move up near the player' },
  approach_npc: { kind: 'navigate', params: { target: 'string (npc name or id)' }, description: 'move up near another character' },
  follow_player: { kind: 'mode', params: { distance: 'number? (1-5)' }, description: 'follow the player around' },
  stop_following: { kind: 'stop', params: {}, description: 'stop following the player' },
  enter_building: { kind: 'navigate', params: { target: 'string (place id)' }, description: 'go inside a building' },
  exit_building: { kind: 'navigate', params: { target: 'string? (place id)' }, description: 'leave a building to the street' },
  use_stairs: { kind: 'navigate', params: { target: 'string (place id)', direction: "'up'|'down'?" }, description: 'take the stairs/ramp to another floor' },
  go_to_rooftop: { kind: 'navigate', params: { target: 'string (place id)' }, description: 'go up to a rooftop' },
  use_charging_station: { kind: 'navigate', params: { target: 'string? (charger id)' }, description: 'go recharge at a charging post' },
  rest: { kind: 'mode', params: { seconds: 'number? (0-60)' }, description: 'rest and recover energy' },
  resume_activity: { kind: 'stop', params: {}, description: 'drop current orders and resume your own routine' },
  ask_for_directions: {
    kind: 'navigate',
    params: { target: 'string (npc name or id — someone you can SEE)', place: 'string? (where you are looking for)' },
    description: 'walk up to a citizen you can see and ask how to get somewhere',
  },
  capture_view: {
    kind: 'immediate',
    params: { target: 'string? (a place or direction to turn toward first)' },
    description:
      'turn (if a target is given) and capture what YOUR eyes see — you receive the actual image; use it only when perception and memory are not enough',
  },
  recall_location: {
    kind: 'immediate',
    params: { target: 'string (a place)' },
    description: 'check what YOU personally know about a place (how you know it, how often you have been)',
  },
};

export const ACTION_TYPE_LIST = Object.keys(ACTION_TYPES);

/** Navigation-ish actions that resolve to a destination location. */
const LOCATION_ACTIONS = new Set(['move_to', 'enter_building', 'exit_building', 'use_stairs', 'go_to_rooftop']);

/** Prompt text describing what the model may propose. */
export function describeActions() {
  const lines = ACTION_TYPE_LIST.map((t) => {
    const a = ACTION_TYPES[t];
    const params = Object.entries(a.params).map(([k, v]) => `${k}: ${v}`).join(', ');
    return `  - ${t}${params ? ` (${params})` : ''}: ${a.description}`;
  });
  return ['Available actions (propose only these; the game validates and executes them):', ...lines].join('\n');
}

const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;

/** Structural validation: known type, params present, typed and within bounds. */
export function validateShape(action) {
  if (!action || typeof action !== 'object') return { ok: false, reason: 'action is not an object' };
  const type = action.type;
  const spec = ACTION_TYPES[type];
  if (!spec) return { ok: false, reason: `unknown action type "${type}"` };

  switch (type) {
    case 'wait':
    case 'rest': {
      if (action.seconds !== undefined && !num(action.seconds, 0, 60)) return { ok: false, reason: 'seconds must be a number 0-60' };
      break;
    }
    case 'look_at': {
      if (action.target !== undefined && typeof action.target !== 'string') return { ok: false, reason: 'target must be a string' };
      break;
    }
    case 'move_to':
    case 'enter_building':
    case 'go_to_rooftop': {
      if (typeof action.target !== 'string' || !action.target.trim()) return { ok: false, reason: `${type} needs a string target` };
      break;
    }
    case 'exit_building': {
      if (action.target !== undefined && typeof action.target !== 'string') return { ok: false, reason: 'target must be a string' };
      break;
    }
    case 'use_stairs': {
      if (typeof action.target !== 'string' || !action.target.trim()) return { ok: false, reason: 'use_stairs needs a string target' };
      if (action.direction !== undefined && !['up', 'down'].includes(action.direction)) return { ok: false, reason: "direction must be 'up' or 'down'" };
      break;
    }
    case 'approach_npc': {
      if (typeof action.target !== 'string' || !action.target.trim()) return { ok: false, reason: 'approach_npc needs a string target' };
      break;
    }
    case 'approach_player': {
      if (action.distance !== undefined && !num(action.distance, 1, 4)) return { ok: false, reason: 'distance must be 1-4' };
      break;
    }
    case 'follow_player': {
      if (action.distance !== undefined && !num(action.distance, 1, 5)) return { ok: false, reason: 'distance must be 1-5' };
      break;
    }
    case 'use_charging_station': {
      if (action.target !== undefined && typeof action.target !== 'string') return { ok: false, reason: 'target must be a string' };
      break;
    }
    default:
      break; // speak, stop_following, resume_activity: no required params
  }
  return { ok: true };
}

/**
 * Semantic validation against live game state. `ctx`:
 *   { pos, selfId, selfName, playerExists, npcs:[{id,name,pos}],
 *     chargers:[{id,pos,occupied}], mode (current: 'idle'|'follow'|'navigate'|'charge'|'rest'),
 *     following: bool }
 * Returns { ok, reason?, locationId?, chargerId?, npcTarget? }.
 */
export function validateSemantics(action, ctx) {
  const type = action.type;

  // location-targeted actions must resolve to a real, accessible, reachable place
  if (LOCATION_ACTIONS.has(type)) {
    const locId = resolveLocation(action.target);
    if (!locId) return { ok: false, reason: `"${action.target}" is not a place you know` };
    const loc = getLocation(locId);
    if (!loc) return { ok: false, reason: 'unknown place' };
    if (!loc.accessible) return { ok: false, reason: `${loc.name} is not reachable on foot` };
    // Iteration 6 individual knowledge: the navigation system may be able to
    // route anywhere, but THIS citizen may only go where it knows the place —
    // initial knowledge, observed, told or visited. An unfamiliar destination
    // is honestly declined (and ask_for_directions exists for that).
    if (ctx.knownPlaces && !ctx.knownPlaces.includes(locId)) {
      return { ok: false, reason: `you do not know "${action.target}" — ask someone for directions, or explore first` };
    }
    if (locId === ctx.currentLocation && (type === 'move_to' || type === 'go_to_rooftop' || type === 'enter_building')) {
      return { ok: false, reason: `already at ${loc.name}` };
    }
    if (!isReachable(ctx.pos, loc.navNode)) return { ok: false, reason: `no route to ${loc.name} from here` };
    return { ok: true, locationId: locId };
  }

  switch (type) {
    case 'approach_npc': {
      const t = String(action.target).toLowerCase();
      const other = (ctx.npcs || []).find((n) => n.id !== ctx.selfId && (n.name.toLowerCase() === t || n.id === t));
      if (!other) return { ok: false, reason: `I don't see anyone called "${action.target}" near me` };
      return { ok: true, npcTarget: other.id };
    }
    case 'approach_player':
    case 'follow_player': {
      if (!ctx.playerExists) return { ok: false, reason: 'the player is not here' };
      return { ok: true };
    }
    case 'stop_following': {
      if (!ctx.following) return { ok: false, reason: 'I am not following anyone' };
      return { ok: true };
    }
    case 'ask_for_directions': {
      const t = String(action.target || '').toLowerCase();
      const other = (ctx.npcs || []).find(
        (n) => n.id !== ctx.selfId && n.id !== 'Player' && (n.name.toLowerCase() === t || n.id === t),
      );
      if (!other) return { ok: false, reason: `I cannot see anyone called "${action.target}" to ask` };
      return { ok: true, npcTarget: other.id, place: typeof action.place === 'string' ? action.place.slice(0, 120) : '' };
    }
    case 'capture_view': {
      if (action.target !== undefined && typeof action.target !== 'string') {
        return { ok: false, reason: 'target must be a string' };
      }
      return { ok: true, target: typeof action.target === 'string' ? action.target.slice(0, 80) : null };
    }
    case 'recall_location': {
      const locId = resolveLocation(action.target);
      if (!locId) return { ok: false, reason: `"${action.target}" is not a place you know` };
      const loc = getLocation(locId);
      if (!loc) return { ok: false, reason: 'unknown place' };
      // individual knowledge: you can only recall what YOU know about it
      if (ctx.knownPlaces && !ctx.knownPlaces.includes(locId)) {
        return { ok: false, reason: `you do not know "${action.target}" — ask someone for directions` };
      }
      return { ok: true, locationId: locId };
    }
    case 'use_charging_station': {
      const free = (ctx.chargers || []).filter((c) => !c.occupied && c.reachable !== false);
      if (!free.length) {
        const blocked = (ctx.chargers || []).some(c => !c.occupied);
        return { ok: false, reason: blocked ? 'no route to a free charging post' : 'every charging post is occupied right now' };
      }
      let charger = null;
      if (action.target) {
        const t = String(action.target).toLowerCase();
        charger = free.find((c) => c.id === t || c.id.includes(t.replace(/\s+/g, '_')));
        if (!charger) return { ok: false, reason: `"${action.target}" is not a free charging post` };
      } else {
        // nearest free post
        charger = free
          .map((c) => ({ c, d: Math.hypot(c.pos[0] - ctx.pos.x, c.pos[2] - ctx.pos.z) }))
          .sort((a, b) => a.d - b.d)[0].c;
      }
      return { ok: true, chargerId: charger.id };
    }
    case 'wait':
    case 'rest':
    case 'look_at':
    case 'speak':
    case 'resume_activity':
      return { ok: true };
    default:
      return { ok: false, reason: 'unsupported action' };
  }
}

/** Conflicts between two proposed actions (only one can run). */
export function findConflict(a, b) {
  if (!a || !b) return null;
  const navKinds = new Set(['navigate', 'mode']);
  const ka = ACTION_TYPES[a.type]?.kind;
  const kb = ACTION_TYPES[b.type]?.kind;
  if (navKinds.has(ka) && navKinds.has(kb) && a.type !== b.type) return `${a.type} and ${b.type} conflict`;
  if ((a.type === 'follow_player' && b.type === 'use_charging_station') || (a.type === 'use_charging_station' && b.type === 'follow_player')) {
    return 'cannot follow and charge at once';
  }
  return null;
}