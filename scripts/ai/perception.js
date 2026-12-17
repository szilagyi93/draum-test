// Plasma City — environmental perception (pure, Iteration 6: individual perspective).
//
// Builds the compact observation an NPC sends to the model. The GAME SIDE
// (npc.js) does the filtering — field of view, range, floor, line of sight with
// a ray budget, proximity sense, movement tracking — and hands this module the
// already-personal result: `sighted` (verified by LOS within FOV/range) and
// `sensed` (close but unverified or occluded). What this module assembles is
// ONLY that personal perspective plus the NPC's own KNOWN places — an NPC can
// never claim to see something it did not perceive, and it is not told about
// destinations it does not know (that knowledge lives in its memory, per NPC).
// Direct observations stay separate from beliefs/memories (the prompt adds
// those separately), so the model can tell what it knows from what it assumes.

import { nearbyLocations, getLocation, locationName } from './locations.js';

const NEARBY_RADIUS = 14; // metres: "nearby" for the text
const PLACE_RADIUS = 16; // metres: landmarks reported in the observation

/** Compass direction from a delta (dx east+, dz south+ in three's left-handed Y-up). */
export function compass(dx, dz) {
  const ns = dz < -1 ? 'north' : dz > 1 ? 'south' : '';
  const ew = dx > 1 ? 'east' : dx < -1 ? 'west' : '';
  if (ns && ew) return ns + '-' + ew;
  return ns || ew || 'here';
}

/**
 * Which semantic location (if any) a position is at. Prefers an indoor location
 * whose point is close, else the nearest outdoor place within a few metres.
 */
export function currentLocation(pos) {
  const near = nearbyLocations(pos, 4.5);
  if (near.length) return near[0].id;
  return null;
}

/**
 * Build the observation. `input` is gathered by the game side:
 *   { self:{id,name,pos,facing},
 *     sighted:[{id,name,distance,direction,moving}],   // LOS-verified, in FOV/range
 *     sensed:[{id,name,distance,direction}],           // proximity only / occluded
 *     player:{distance,direction,nearby,inSight}|null,  // already perspective-filtered
 *     time:'night'|'day', hour, activity, goal, needs:{...},
 *     obstacles:[string], outcomes:[string],
 *     knownPlaces:[ids],                                // this NPC's own knowledge
 *     placeRadius }
 * Returns { data, text } — text is the compact block dropped into the prompt.
 */
export function buildObservation(input) {
  const self = input.self;
  const locId = currentLocation(self.pos);
  const loc = locId ? getLocation(locId) : null;

  const sighted = (input.sighted || []).slice().sort((a, b) => a.distance - b.distance);
  const sensed = (input.sensed || []).slice().sort((a, b) => a.distance - b.distance);
  const nearbyNpcs = sighted.map((n) => ({ ...n, distance: round(n.distance) }));

  const places = nearbyLocations(self.pos, input.placeRadius || PLACE_RADIUS).map((l) => ({
    id: l.id,
    name: l.name,
    distance: round(l.distance),
  }));

  // the destinations this NPC may be asked about: its OWN known places, never
  // the whole registry (Iteration 6 individual knowledge)
  const known = (input.knownPlaces || []).map((id) => ({ id, name: locationName(id) }));

  const needs = input.needs || { energy: 1, stress: 0, social: 0, curiosity: 0 };

  const data = {
    self: {
      id: self.id,
      name: self.name,
      pos: [round(self.pos.x), round(self.pos.y), round(self.pos.z)],
      facing: round(((self.facing || 0) * 180) / Math.PI),
      location: locId,
      locationName: loc ? loc.name : 'the open street',
      indoor: loc ? loc.indoor : false,
    },
    time: input.time || 'night',
    hour: input.hour,
    activity: input.activity || 'idle',
    goal: input.goal || '',
    needs: {
      energy: round(needs.energy),
      stress: round(needs.stress),
      social: round(needs.social),
      curiosity: round(needs.curiosity),
    },
    nearbyNpcs, // sighted only: social/utility candidates see real perspectives
    sensedNpcs: sensed,
    player: input.player || null,
    nearbyPlaces: places,
    knownPlaces: known,
    obstacles: input.obstacles || [],
    outcomes: input.outcomes || [],
  };

  return { data, text: toPromptText(data) };
}

function round(v) {
  return Math.round(v * 10) / 10;
}

/** Compact, labelled text block for the prompt. Observed facts only. */
export function toPromptText(d) {
  const L = [];
  L.push(`You are at ${d.self.locationName}${d.self.indoor ? ' (indoors)' : ''}, position (${d.self.pos.join(', ')}).`);
  L.push(`Time: ${d.time}${d.hour != null ? ` (~${d.hour}:00)` : ''}. You are currently: ${d.activity}${d.goal ? ` (goal: ${d.goal})` : ''}.`);
  L.push(`Your state — energy ${pct(d.needs.energy)}, stress ${pct(d.needs.stress)}, sociability urge ${pct(d.needs.social)}, curiosity ${pct(d.needs.curiosity)}.`);
  if (d.nearbyNpcs.length) {
    L.push(
      'People you can SEE right now: ' +
        d.nearbyNpcs
          .map((n) => `${n.name} (${n.distance}m ${n.direction}${n.moving ? ', moving' : ''})`)
          .join(', ') + '.',
    );
  } else {
    L.push('You do not see anyone in your field of view.');
  }
  if (d.sensedNpcs && d.sensedNpcs.length) {
    L.push(
      'You sense someone close but cannot place them (occluded, behind you, or unverified): ' +
        d.sensedNpcs.map((n) => `${n.name} (~${n.distance}m ${n.direction})`).join(', ') + '.',
    );
  }
  if (d.player) {
    L.push(d.player.inSight
      ? `You can see the player — ${d.player.distance}m ${d.player.direction}${d.player.moving ? ', moving' : ''}.`
      : `You sense the player nearby without seeing them — ~${d.player.distance}m ${d.player.direction}.`);
  } else {
    L.push('You neither see nor sense the player right now.');
  }
  if (d.nearbyPlaces.length) {
    L.push(`Places within perception range: ${d.nearbyPlaces.map((p) => `${p.name} (${p.distance}m)`).join(', ')}.`);
  }
  if (d.obstacles.length) L.push(`Physical obstacles you recently hit: ${d.obstacles.join(', ')}.`);
  if (d.outcomes.length) L.push(`Recent action outcomes: ${d.outcomes.join(', ')}.`);
  if (d.knownPlaces.length) {
    L.push(`Places you know of (you may be asked about or go to these): ${d.knownPlaces.map((p) => p.name).join(', ')}.`);
  } else {
    L.push('You do not know of any particular places yet — ask around or explore.');
  }
  L.push('Never claim to see, know or name something that is not in this observation.');
  return L.join('\n');
}

function pct(v) {
  return `${Math.round(v * 100)}%`;
}