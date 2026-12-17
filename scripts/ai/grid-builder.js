// Plasma City — navigation grid builder (game side, Iteration 6).
//
// Fills a NavGrid from the ACTUAL COLLISION GEOMETRY with physics raycasts and
// overlap queries — no hand-authored waypoints, no magic numbers traced from the
// scene: what the world's colliders say is what the grid says. Staggered (a
// query budget per tick) so the simulation never stalls; until it is done,
// navigation falls back to the waypoint graph.
//
// Per column (cell centre x,z):
//   1. top ray (y=20 -> y=-1): the topmost surface (street, roof, slope…)
//   2. sub-rays from fixed heights (only when the top is high enough to hide a
//      floor under it): from 5.0 m — a lower flight stacked under an upper one
//      (the tower's east switchback), a terrace under a roof; from 2.4 m — the
//      ground floor of a building (under the café/workshop roofs, whose
//      undersides are at 6.9/5.7 m), the street under a balcony. Hits closer
//      than MIN_GAP to a kept surface are duplicates and dropped; the kept
//      surfaces are sorted top-down into slots.
//   3. per kept surface: an upward headroom ray (body height) and a body sphere
//      at chest height (walls, props, parked crates block the cell). Cliff
//      edges need no special case: a neighbouring column with no floor is
//      simply not walkable, and a step taller than stepTol has no edge.
//
// Dynamic obstacles (crates, barrels — the 'pushable' group): their columns are
// re-probed on a cadence, so a crate pushed into a route blocks it and a crate
// pushed away frees it again.
//
// Ray/overlap masks: layer 1 only (the world and its props). NPCs live on
// layer 2 and the player on layer 4 — a body must never block the grid.

import { config } from './config.js';

const TOP_FROM = 20;
const TOP_TO = -1;
const SUB_RAYS = [5.0, 2.4]; // sub-ray start heights (see above)
const SUB_SKIP_BELOW = 1.5; // a top this low hides nothing worth a sub-ray
const HEADROOM = 1.95; // ray ends here above a surface: the body must fit under it
// Body-fit sphere: slightly SMALLER than the NPC capsule radius (0.3) on purpose.
// The grid is a route PLANNER, not the physics oracle: a planner a hair more
// permissive is safe (moveAndSlide still collides, stuck-detection still
// replans/fails honestly), while a hair stricter sealed off real 0.3 m-wide
// transitions (measured: the café stair-to-roof wedge, where parapet and wall
// faces sit exactly one body-radius from the column centres).
const BODY_R = 0.28;
const WORLD_LAYER = 1;

export class GridBuilder {
  /** @param grid NavGrid @param physics tree.physics (raycast/overlapSphere) */
  constructor(grid, physics) {
    this.grid = grid;
    this.getPhysics = typeof physics === 'function' ? physics : () => physics;
    this.ci = 0;
    this.ri = 0;
    this.done = false;
    this.queries = 0;
    this._bodyLast = new Map(); // key -> last probed position (re-probe the union when it moves)
  }

  /** Process up to `budget` physics queries. Returns { done, queries }. Call every tick. */
  tick(budget) {
    const physics = this.getPhysics();
    if (!physics || !physics.raycast) return { done: false, queries: 0 };
    if (this.done) return { done: true, queries: 0 };
    let used = 0;
    const g = this.grid;
    while (used < budget && this.ri < g.rows) {
      const before = this.queries;
      this._probeColumn(g, physics, this.ci, this.ri);
      used += this.queries - before;
      this.ci++;
      if (this.ci >= g.cols) {
        this.ci = 0;
        this.ri++;
      }
    }
    g.probed = this.ri * g.cols + this.ci;
    if (this.ri >= g.rows) {
      this.done = true;
      g.built = true;
    }
    return { done: this.done, queries: used };
  }

  _probeColumn(g, physics, ci, ri) {
    const [x, z] = g.centerOf(ci, ri);
    const i = g.idx(ci, ri);
    const top = physics.raycast([x, TOP_FROM, z], [x, TOP_TO, z], { mask: WORLD_LAYER });
    this.queries++;
    // candidate surfaces: { h, ok } — topmost first, then sub-ray hits
    const cands = [];
    if (top) {
      const h = top.point.y;
      cands.push({ h, ok: this._surfaceOk(physics, x, z, h) });
      if (h > SUB_SKIP_BELOW) {
        for (const from of SUB_RAYS) {
          const sub = physics.raycast([x, from, z], [x, TOP_TO, z], { mask: WORLD_LAYER });
          this.queries++;
          if (!sub) continue;
          const sh = sub.point.y;
          // a duplicate of a kept surface (or of an earlier candidate) is dropped
          if (cands.some((c) => Math.abs(c.h - sh) < g.o.minGap)) continue;
          cands.push({ h: sh, ok: this._surfaceOk(physics, x, z, sh) });
        }
      }
    }
    // sort top-down, keep surfaces at least MIN_GAP apart
    cands.sort((a, b) => b.h - a.h);
    const kept = [];
    for (const c of cands) {
      if (kept.length && kept[kept.length - 1].h - c.h < g.o.minGap) continue;
      kept.push(c);
      if (kept.length >= g.surf) break;
    }
    for (let s = 0; s < g.surf; s++) {
      if (s < kept.length) {
        g.h[s][i] = kept[s].h;
        g.walk[s][i] = kept[s].ok ? 1 : 0;
      } else {
        g.h[s][i] = NaN;
        g.walk[s][i] = 0;
      }
    }
  }

  /** Headroom + body-fit checks for one candidate surface at height h. */
  _surfaceOk(physics, x, z, h) {
    const head = physics.raycast([x, h + 0.15, z], [x, h + HEADROOM, z], { mask: WORLD_LAYER });
    this.queries++;
    if (head) return false; // no room to stand
    const body = physics.overlapSphere([x, h + 0.55, z], BODY_R, { mask: WORLD_LAYER });
    this.queries++;
    if (body && body.length) return false; // a wall, prop or crate is in the way
    return true;
  }

  /**
   * Re-probe the columns around dynamic bodies (crates, barrels): a pushed
   * crate blocks its surroundings, a moved-away one frees them again.
   * `bodies`: [{ key, x, y, z }] — the union of the old and new positions is
   * re-probed so nothing stays blocked where the body used to be.
   */
  refreshDynamic(bodies, radius = 1.6) {
    const physics = this.getPhysics();
    if (!physics || !physics.raycast || !this.done) return 0;
    const g = this.grid;
    const rad = Math.ceil(radius / g.cell);
    let probed = 0;
    for (const b of bodies) {
      const last = this._bodyLast.get(b.key);
      this._bodyLast.set(b.key, { x: b.x, y: b.y, z: b.z });
      const spots = last && (Math.abs(last.x - b.x) > 0.05 || Math.abs(last.z - b.z) > 0.05) ? [last, b] : [b];
      for (const s of spots) {
        const { ci, ri } = g.columnOf(s.x, s.z);
        for (let dz = -rad; dz <= rad; dz++) {
          for (let dx = -rad; dx <= rad; dx++) {
            const c = ci + dx;
            const r = ri + dz;
            if (!g.inBounds(c, r)) continue;
            this._probeColumn(g, physics, c, r);
            probed++;
          }
        }
      }
    }
    return probed;
  }
}

/** The dynamic bodies to refresh: nodes in the 'pushable' group (scene-tagged). */
export function dynamicBodies(tree) {
  const out = [];
  if (!tree || !tree.getNodesInGroup) return out;
  for (const n of tree.getNodesInGroup('pushable')) {
    out.push({ key: n.name || String(n.getId ? n.getId() : out.length), x: n.position.x, y: n.position.y, z: n.position.z });
  }
  return out;
}

export const GRID_CONFIG_DEFAULTS = { dynamicRefreshS: 1.5, buildBudget: 2500 };

export function gridTuning() {
  const nav = config.navigation || {};
  return {
    buildBudget: nav.buildBudget || GRID_CONFIG_DEFAULTS.buildBudget,
    dynamicRefreshS: nav.dynamicRefreshS || GRID_CONFIG_DEFAULTS.dynamicRefreshS,
    dynamicObstacles: nav.dynamicObstacles !== false,
  };
}