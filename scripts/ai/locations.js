import { places } from '../district.js';
// Plasma City — semantic location registry.
//
// Pure module. Maps meaningful places to ACTUAL scene coordinates (metres, the
// same space main.scene.js builds) plus accessibility info, so NPCs and the LLM
// reason about real places ("Charge Café rooftop") instead of hallucinated ones.
//
// Each location: id, name, pos [x,y,z] (a standing point), level (0 street,
// 1 café/tower terrace, 2 roof), indoor/outdoor, accessible (can an NPC reach it
// on foot), navNode (the waypoint graph node used to route there), and a short
// description the model may use. Coordinates are read off main.scene.js.

export const LOCATIONS = {
  ...places,
  // --- street network ---------------------------------------------------
  street_west: {
    name: 'West Street', pos: [-24, 0.8, 0], level: 0, indoor: false, accessible: true,
    navNode: 'street_w', description: 'the western end of the main street, past the café and market',
  },
  street_center: {
    name: 'Central Intersection', pos: [0, 0.8, 0], level: 0, indoor: false, accessible: true,
    navNode: 'street_c', description: 'the middle of the main street, where the crosswalk is',
  },
  street_east: {
    name: 'East Street', pos: [20, 0.8, 0], level: 0, indoor: false, accessible: true,
    navNode: 'street_e', description: 'the eastern end of the main street, by the workshop and noodle bar',
  },

  // --- Charge Café (x -21..-11, z -16..-7) --------------------------------
  charge_cafe_entrance: {
    name: 'Charge Café Entrance', pos: [-16, 0.8, -6], level: 0, indoor: false, accessible: true,
    navNode: 'cafe_entrance', description: 'the glowing door on the north side of the street',
  },
  charge_cafe_interior: {
    name: 'Charge Café Interior', pos: [-16, 0.8, -11], level: 0, indoor: true, accessible: true,
    navNode: 'cafe_interior', description: 'inside the café: counter, charging pods, lounge seats',
  },
  charge_cafe_counter: {
    name: 'Charge Café Counter', pos: [-17.6, 0.8, -13.8], level: 0, indoor: true, accessible: true,
    navNode: 'cafe_counter', description: 'the service counter where drinks and charges are handed over',
  },
  charge_cafe_rooftop: {
    name: 'Charge Café Rooftop', pos: [-16, 7.6, -9.5], level: 2, indoor: false, accessible: true,
    navNode: 'cafe_roof', description: 'the roof terrace over the west stairs, with the charge well and planters',
  },

  // --- Helix Tower (x -7..2, z -16..-7) ----------------------------------
  helix_tower_entrance: {
    name: 'Helix Tower Entrance', pos: [-2.5, 0.8, -6], level: 0, indoor: false, accessible: true,
    navNode: 'tower_entrance', description: 'the residential tower door on the north side of the street',
  },
  helix_tower_rooftop: {
    name: 'Helix Tower Rooftop', pos: [-1, 12.9, -11], level: 2, indoor: false, accessible: true,
    navNode: 'tower_roof', description: 'the roof garden on top of the tower, reached by the east switchback stairs',
  },

  // --- FAB-7 Workshop (x 5..17, z -16..-7) -------------------------------
  workshop_entrance: {
    name: 'FAB-7 Workshop Entrance', pos: [11, 0.8, -6], level: 0, indoor: false, accessible: true,
    navNode: 'workshop_entrance', description: 'the half-open roller door of the workshop',
  },
  workshop_interior: {
    name: 'FAB-7 Workshop Interior', pos: [11, 0.8, -11], level: 0, indoor: true, accessible: true,
    navNode: 'workshop_interior', description: 'inside the workshop: benches, tools, fabrication gear',
  },
  workshop_rooftop: {
    name: 'FAB-7 Workshop Rooftop', pos: [13, 6.3, -11], level: 1, indoor: false, accessible: true,
    navNode: 'workshop_roof', description: 'the workshop roof, reached by the external ramp on the east side',
  },

  // --- clinic, noodle bar, market, garden --------------------------------
  clinic_entrance: {
    name: 'Clinic Entrance', pos: [25, 0.8, -6], level: 0, indoor: false, accessible: true,
    navNode: 'clinic_entrance', description: 'the clinic with a roof helipad, east side of the street',
  },
  noodle_bar: {
    name: 'Synth Noodle Bar', pos: [18, 0.8, 6], level: 0, indoor: false, accessible: true,
    navNode: 'noodle_entrance', description: 'the noodle bar on the south side, glowing amber',
  },
  market: {
    name: 'Neon Market', pos: [-14, 0.8, 10], level: 0, indoor: false, accessible: true,
    navNode: 'market', description: 'the covered night market with six stalls, south side of the street',
  },
  public_garden: {
    name: 'Public Garden', pos: [3, 0.8, 13], level: 0, indoor: false, accessible: true,
    navNode: 'garden', description: 'the public garden with a pond, benches and bioluminescent trees',
  },

  // --- charging stations (street level, added in iteration 4) ------------
  charger_west: {
    name: 'West Charging Post', pos: [-10, 0.8, -5.6], level: 0, indoor: false, accessible: true,
    navNode: 'charger_west', description: 'a public charging post on the north sidewalk by the café',
  },
  charger_east: {
    name: 'East Charging Post', pos: [8, 0.8, 5.6], level: 0, indoor: false, accessible: true,
    navNode: 'charger_east', description: 'a public charging post on the south sidewalk by the garden',
  },
};

/** All location ids. */
export function locationIds() {
  return Object.keys(LOCATIONS);
}

/** Look up a location; null when the id is unknown. */
export function getLocation(id) {
  return LOCATIONS[id] || null;
}

/** Human label for an id (falls back to the id itself). */
export function locationName(id) {
  const l = LOCATIONS[id];
  return l ? l.name : id;
}

/**
 * Locations whose standing point is within `radius` metres of `pos` (planar),
 * sorted nearest first. Used for perception ("nearby places") and for matching
//  a free-text destination to a real one.
 */
export function nearbyLocations(pos, radius = 12) {
  const out = [];
  for (const [id, l] of Object.entries(LOCATIONS)) {
    const d = Math.hypot(l.pos[0] - pos.x, l.pos[2] - pos.z);
    if (d <= radius) out.push({ id, ...l, distance: d });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

/**
 * Fuzzy-match a free-text destination the model (or player) produced to a real
 * location id. Returns the best id, or null. Deliberately generous: it lowercases,
 * strips punctuation and matches on distinctive tokens, so "the cafe roof",
 * "charge cafe rooftop" and "cafe_rooftop" all resolve. This is the ONLY place
 * free text is mapped to places — the model still chooses whether to act.
 */
export function resolveLocation(text) {
  if (!text) return null;
  if (LOCATIONS[text]) return text; // exact id
  const norm = String(text).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const tokens = new Set(norm.split(' ').filter(Boolean));
  let best = null;
  let bestScore = 0;
  for (const [id, l] of Object.entries(LOCATIONS)) {
    const hay = new Set(
      (id + ' ' + l.name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter(Boolean),
    );
    let score = 0;
    for (const t of tokens) {
      if (hay.has(t)) score += 2;
      else if ([...hay].some((h) => h.startsWith(t.slice(0, 4)) && t.length >= 4)) score += 1;
    }
    // prefer accessible, and shorter id matches
    if (l.accessible) score += 0.5;
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return bestScore >= 2 ? best : null;
}
// Optional shared walk. Both bodies must reach the same ground-level stop.
export const WALK_STOPS = ['charge_cafe_entrance', 'market', 'public_garden'];

export function reachedTogether(id, player, companion) {
  const [x, y, z] = LOCATIONS[id].pos;
  return [player, companion].every(p => Math.abs(p.y - y) < 1.5 && Math.hypot(p.x - x, p.z - z) <= 3.5);
}
