import { points, links } from '../district.js';
// Plasma City — semantic waypoint navigation graph + A*.
//
// Pure module (no draum/three): positions are plain [x, y, z] arrays in the same
// metre space main.scene.js builds. Draum has no native navmesh, so this is a
// hand-authored semantic waypoint graph: nodes at meaningful, physically
// walkable points (street, sidewalks, doors, interiors, stair/ramp transitions,
// rooftops) and explicit edges for traversable connections — including the
// stairs and ramps, so indoor/outdoor and floor-to-floor routes work in both
// directions. The NPC then WALKS the route with real physics (moveAndSlide);
// nothing teleports.
//
// Waypoints were traced from the scene geometry and the routes the existing
// playtests already prove a character can traverse.

// id: [x, y, z]  (y is the standing centre height of that floor)
export const WAYPOINTS = {
  ...points,
  // street spine (road centre)
  street_w: [-30, 0.7, 0],
  street_w2: [-20, 0.7, 0],
  street_c: [0, 0.7, 0],
  street_e: [20, 0.7, 0],
  street_e2: [30, 0.7, 0],

  // north sidewalk (in front of the café / tower / workshop / clinic).
  // Iteration 5: the sidewalk spine (z=-6) is an obstacle course — holo (-6,-5.9),
  // planters (-8,-6)/(−24.5,-6), vending (-10.8,-6.4), lamp poles (-19/-8, -5.8) —
  // and n_w sat INSIDE a planter's collider. The through-routes therefore run on
  // the kerb lane (z=-4.4, clear road-side strip); the door-side nodes keep their
  // natural positions and connect via short clear edges.
  n_w: [-24, 0.7, -4.6],
  n_cafe: [-16, 0.7, -6],
  n_tower: [-2.5, 0.7, -6],
  n_work: [11, 0.7, -6],
  n_clinic: [25, 0.7, -6],
  n_lane1: [-6, 0.7, -4.4],
  n_lane2: [-12, 0.7, -4.4],
  n_lane3: [-20, 0.7, -4.4],
  n_lane4: [2, 0.7, -4.4],
  n_lane5: [8, 0.7, -4.4],
  // Iteration 5 (demonstrated clips, see ITERATION-5-REPORT §16a): the straight
  // n_lane2→n_cafe line cuts the corner of the CaféSet1 sidewalk seating
  // (box x -13.8..-11.2, z -6.6..-5.0) and the straight cafe_door→cafe_interior
  // line runs through CafeTable2 (x -17.1..-16.1, z -9.4..-8.4). Both now detour.
  n_setb: [-14.8, 0.7, -4.5],
  cafe_mid_e: [-15.2, 0.7, -8.9],

  // south sidewalk (market / garden / noodle bar). Iteration 5: moved to the
  // kerb lane (z=4.9) — the old spine (z=6) clipped the lamp poles (z=5.8),
  // holo (6,5.9) and planter (10,6); garden_west sat inside planter (-4,8);
  // charger_east sat on the lamp pole (8,5.8) (still within charge reach of the
  // post at (8,5.6)).
  s_market: [-14, 0.7, 4.9],
  s_garden_w: [-4, 0.7, 4.9],
  s_garden_e: [8, 0.7, 4.9],
  s_noodle: [18, 0.7, 4.9],

  // --- Charge Café ---
  cafe_entrance: [-16, 0.7, -6.8],
  cafe_door: [-16, 0.7, -7.6],
  cafe_interior: [-16, 0.7, -10.5],
  cafe_counter: [-17.6, 0.7, -13.5],
  // west switchback stairs to the café roof (proven route)
  cafe_stair1_base: [-23.75, 0.7, -7],
  cafe_stair1_top: [-23.75, 4.0, -15],
  cafe_landing: [-23.2, 4.0, -15.8],
  cafe_stair2_base: [-22.0, 4.0, -15],
  cafe_stair2_top: [-22.0, 7.6, -7.2],
  cafe_roof_entry: [-19, 7.6, -7.2],
  cafe_roof: [-16, 7.6, -9.5],
  cafe_roof_well: [-16, 7.6, -11.5],

  // --- Helix Tower east switchback stairs (proven route) ---
  tower_entrance: [-2.5, 0.7, -6.8],
  tower_door: [-2.5, 0.7, -7.6],
  tower_stair_approach: [2.85, 0.7, -6],
  tower_stair1_base: [2.85, 0.7, -7],
  tower_stair1_top: [2.85, 4.5, -15.6],
  tower_landing1: [3.4, 4.5, -16.3],
  tower_stair2_base: [4.35, 4.5, -15.6],
  tower_stair2_top: [4.35, 8.7, -7.6],
  tower_landing2: [3.6, 8.7, -6.9],
  tower_stair3_base: [2.85, 8.7, -7.6],
  tower_stair3_top: [2.85, 12.9, -15.6],
  tower_top_platform: [2.25, 12.9, -16.4],
  tower_roof_entry: [0.8, 12.9, -16.2],
  tower_roof: [-0.5, 12.9, -13],
  tower_roof_garden: [-2.5, 12.9, -10],

  // --- FAB-7 Workshop (roller door) + east ramp (proven route) ---
  workshop_entrance: [11, 0.7, -6.8],
  workshop_door: [11, 0.7, -7.6],
  workshop_interior: [11, 0.7, -11],
  workshop_ramp_base: [18.6, 0.7, -4],
  workshop_ramp_top: [18.6, 6.0, -15.5],
  workshop_ramp_landing: [18.4, 6.2, -16.4],
  workshop_roof_entry: [15.5, 6.3, -15],
  workshop_roof: [13, 6.3, -11],

  // --- clinic, noodle bar, market, garden ---
  clinic_entrance: [25, 0.7, -6.8],
  noodle_entrance: [18, 0.7, 6.8],
  market_entrance: [-14, 0.7, 6.8],
  market: [-14, 0.7, 11],
  garden_west: [-2, 0.7, 9.2],
  garden: [3, 0.7, 13],
  garden_east: [8, 0.7, 12],

  // --- charging posts (street level) ---
  charger_west: [-10, 0.7, -5.6],
  charger_east: [8, 0.7, 4.4],
};

// traversable connections (bidirectional unless prefixed 'one:').
// Stairs/ramps are edges between the waypoints at their ends.
export const EDGES = [
  ...links,
  // street spine
  ['street_w', 'street_w2'], ['street_w2', 'street_c'], ['street_c', 'street_e'], ['street_e', 'street_e2'],
  // north sidewalk: door-side ties to the street + the clear kerb-lane routes
  // (the direct z=-6 spine edges ran through the holo/planter/vending colliders)
  ['n_w', 'street_w'], ['n_cafe', 'street_w2'], ['n_tower', 'street_c'], ['n_work', 'street_e'], ['n_clinic', 'street_e2'],
  ['n_tower', 'n_lane1'], ['n_lane1', 'n_lane2'], ['n_lane2', 'n_setb'], ['n_setb', 'n_cafe'], ['n_lane2', 'n_lane3'], ['n_lane3', 'n_w'],
  ['n_tower', 'n_lane4'], ['n_lane4', 'n_lane5'], ['n_lane5', 'n_work'],
  // south sidewalk: kerb-lane spine + ties (the old z=6 spine clipped lamps/holo/planter)
  ['s_market', 's_garden_w'], ['s_garden_w', 'street_c'], ['s_noodle', 'street_e'],
  ['s_market', 'street_w2'], ['s_garden_e', 'charger_east'], ['charger_east', 'street_e'], ['s_garden_e', 'garden_east'],
  // café door + interior
  ['n_cafe', 'cafe_entrance'], ['cafe_entrance', 'cafe_door'], ['cafe_door', 'cafe_mid_e'], ['cafe_mid_e', 'cafe_interior'], ['cafe_interior', 'cafe_counter'],
  // café west stairs -> roof
  ['n_w', 'cafe_stair1_base'],
  ['cafe_stair1_base', 'cafe_stair1_top'], ['cafe_stair1_top', 'cafe_landing'], ['cafe_landing', 'cafe_stair2_base'],
  ['cafe_stair2_base', 'cafe_stair2_top'], ['cafe_stair2_top', 'cafe_roof_entry'], ['cafe_roof_entry', 'cafe_roof'],
  ['cafe_roof', 'cafe_roof_well'],
  // tower entrance + east switchback stairs -> roof
  ['n_tower', 'tower_entrance'], ['tower_entrance', 'tower_door'],
  ['n_tower', 'tower_stair_approach'], ['tower_stair_approach', 'tower_stair1_base'],
  ['tower_stair1_base', 'tower_stair1_top'], ['tower_stair1_top', 'tower_landing1'], ['tower_landing1', 'tower_stair2_base'],
  ['tower_stair2_base', 'tower_stair2_top'], ['tower_stair2_top', 'tower_landing2'], ['tower_landing2', 'tower_stair3_base'],
  ['tower_stair3_base', 'tower_stair3_top'], ['tower_stair3_top', 'tower_top_platform'], ['tower_top_platform', 'tower_roof_entry'],
  ['tower_roof_entry', 'tower_roof'], ['tower_roof', 'tower_roof_garden'],
  // workshop door + east ramp -> roof
  ['n_work', 'workshop_entrance'], ['workshop_entrance', 'workshop_door'], ['workshop_door', 'workshop_interior'],
  ['street_e', 'workshop_ramp_base'],
  ['workshop_ramp_base', 'workshop_ramp_top'], ['workshop_ramp_top', 'workshop_ramp_landing'],
  ['workshop_ramp_landing', 'workshop_roof_entry'], ['workshop_roof_entry', 'workshop_roof'],
  // clinic, noodle, market, garden
  ['n_clinic', 'clinic_entrance'],
  ['s_noodle', 'noodle_entrance'],
  ['s_market', 'market_entrance'], ['market_entrance', 'market'],
  ['s_garden_w', 'garden_west'], ['garden_west', 'garden'], ['garden', 'garden_east'],
  // charging posts (charger_west reached from the kerb lane; the direct
  // n_tower edge ran through the (-8,-6) planter)
  ['charger_west', 'n_lane2'],
];

// adjacency: id -> [{ to, cost }]
const ADJ = (() => {
  const adj = {};
  for (const id of Object.keys(WAYPOINTS)) adj[id] = [];
  for (const [a, b] of EDGES) {
    if (!WAYPOINTS[a] || !WAYPOINTS[b]) continue;
    const cost = dist(WAYPOINTS[a], WAYPOINTS[b]);
    adj[a].push({ to: b, cost });
    adj[b].push({ to: a, cost });
  }
  return adj;
})();

function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/** Nearest waypoint to a world position; penalises a different floor so a street
 *  body never snaps to a rooftop node directly above it. */
export function nearestWaypoint(pos) {
  let best = null;
  let bestScore = Infinity;
  for (const [id, p] of Object.entries(WAYPOINTS)) {
    const xz = Math.hypot(p[0] - pos.x, p[2] - pos.z);
    const yPen = Math.abs(p[1] - pos.y) * 2.5;
    const score = xz + yPen;
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

/**
 * A* over the waypoint graph from a world position to a target (waypoint id or
 * world position). Returns { route: [[x,y,z],...], found, cost, fromNode, toNode }
 * where route is the sequence of waypoint positions to walk (excluding the
 * snapped start, including the goal). Empty route + found:false when unreachable.
 */
export function findRoute(fromPos, target) {
  const startId = nearestWaypoint(fromPos);
  let goalId;
  if (typeof target === 'string') goalId = WAYPOINTS[target] ? target : null;
  else goalId = nearestWaypoint(target);
  if (!startId || !goalId) return { route: [], found: false, cost: Infinity, fromNode: startId, toNode: goalId };
  if (startId === goalId) return { route: [], found: true, cost: 0, fromNode: startId, toNode: goalId };

  // A* (the graph is small; a simple open list is fine)
  const open = new Set([startId]);
  const cameFrom = {};
  const g = { [startId]: 0 };
  const f = { [startId]: h(startId, goalId) };
  const closed = new Set();

  while (open.size) {
    // pick the lowest-f node
    let current = null;
    let bestF = Infinity;
    for (const id of open) {
      if (f[id] < bestF) {
        bestF = f[id];
        current = id;
      }
    }
    if (current === goalId) {
      const route = reconstruct(cameFrom, current);
      return { route, found: true, cost: g[current], fromNode: startId, toNode: goalId };
    }
    open.delete(current);
    closed.add(current);
    for (const { to, cost } of ADJ[current] || []) {
      if (closed.has(to)) continue;
      const tentative = g[current] + cost;
      if (g[to] === undefined || tentative < g[to]) {
        cameFrom[to] = current;
        g[to] = tentative;
        f[to] = tentative + h(to, goalId);
        open.add(to);
      }
    }
  }
  return { route: [], found: false, cost: Infinity, fromNode: startId, toNode: goalId };
}

function h(a, b) {
  return dist(WAYPOINTS[a], WAYPOINTS[b]);
}

function reconstruct(cameFrom, current) {
  const path = [current];
  let node = current;
  const guard = Object.keys(WAYPOINTS).length + 1;
  for (let i = 0; i < guard && cameFrom[node]; i++) {
    node = cameFrom[node];
    path.unshift(node);
  }
  // drop the start node; walk the rest
  return path.slice(1).map((id) => WAYPOINTS[id].slice());
}

/** Is a target waypoint id known and (via the graph) reachable from a position? */
export function isReachable(fromPos, targetId) {
  if (!WAYPOINTS[targetId]) return false;
  const r = findRoute(fromPos, targetId);
  return r.found;
}

const PLAN_REACH = 0.55; // metres: close enough to skip walking to the start node

/**
 * The waypoint-graph route planner (the Iteration-5 compatibility fallback):
 * findRoute plus the approach to the start node, as a plain point list the
 * Navigator can follow. Used by nav-grid's planner slot when the derived grid
 * is not (yet) available. `fromPos`: {x,y,z}; `target`: waypoint id or position.
 */
export function planWaypointRoute(fromPos, target) {
  const from = Array.isArray(fromPos) ? { x: fromPos[0], y: fromPos[1], z: fromPos[2] } : fromPos;
  const r = findRoute(from, target);
  if (!r.found) return { route: [], found: false, cost: Infinity };
  const waypoints = [];
  const startNode = r.fromNode;
  if (startNode && WAYPOINTS[startNode]) {
    const sp = WAYPOINTS[startNode];
    if (Math.hypot(sp[0] - from.x, sp[2] - from.z) > PLAN_REACH) waypoints.push([sp[0], sp[1], sp[2]]);
  }
  for (const p of r.route) waypoints.push(p.slice());
  return { route: waypoints, found: true, cost: r.cost };
}