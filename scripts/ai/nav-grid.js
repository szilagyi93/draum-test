import { HALF } from '../district.js';
// Plasma City — geometry-aware navigation grid (pure, Iteration 6).
//
// A multi-surface occupancy grid DERIVED FROM THE ACTUAL COLLISION GEOMETRY:
// the game side (scripts/ai/grid-builder.js) probes every column of the district
// with physics raycasts and fills this structure; nothing here touches draum or
// three. Unlike the hand-authored waypoint graph (nav-graph.js, kept as the
// compatibility fallback), traversable space, stairs, ramps, rooftops and floors
// come from the world itself — semantic destinations stay explicit (locations.js)
// but the PATHS between them are computed.
//
// Model: each column stores up to SURFACES walkable surfaces, sorted top down:
//   slot 0 = the topmost surface (street, roof, stair slope, landing)
//   slot 1+ = surfaces at least MIN_GAP below the previous one, found by
//     sub-rays from fixed heights: a ground floor under a roof (the café, the
//     workshop), a lower flight stacked under an upper one (the tower's east
//     switchback), the street under a balcony, the space under a stair.
// A surface is walkable when the builder proved: floor exists, headroom clears
// the body, the body sphere fits (walls/props block it).
// Connectivity: 8-neighbour steps at ANY slot with |Δheight| <= stepTol (the
// slot is storage, not a wall — the street meets the floor under a door lintel
// at the same height), same-column slot links within vertTol (a slope handing
// off onto a landing), cardinal and corner "seam" skips across a TRUE void at
// walking height (designed junctions narrower than the body — measured at the
// tower's stair platform / roof slab corner, 0.35 m). Diagonals may not cut a
// corner between two blocked neighbours.
// A* is bounded (a pop cap) and returns found:false honestly when there is no
// route — including "the destination is on a floor this column does not have".

import { WAYPOINTS } from './nav-graph.js';

export const NAV_DEFAULTS = {
  cell: 0.6, // metres per column
  half: HALF, // matches the solid perimeter
  stepTol: 0.4, // metres of height change one step may climb (NPC stepHeight 0.4)
  vertTol: 0.7, // same-column slot link height slack
  minGap: 0.9, // a surface must be at least this far below the one above it
  surfaces: 3, // slots per column
  standOffset: 0.75, // an NPC's centre sits this far above the surface it stands on
  snapTol: 1.2, // how far a start/goal standing y may be from a surface height
  searchRadius: 4, // metres: snap a start/goal to the nearest walkable column
  popCap: 80000, // bounded A*: node pops before "no route" (never run away)
};

export class NavGrid {
  /** @param opts partial NAV_DEFAULTS */
  constructor(opts = {}) {
    this.o = { ...NAV_DEFAULTS, ...opts };
    this.cell = this.o.cell;
    this.cols = Math.ceil((this.o.half * 2) / this.cell);
    this.rows = this.cols;
    this.originX = -this.o.half;
    this.originZ = -this.o.half;
    const n = this.cols * this.rows;
    this.surf = this.o.surfaces;
    this.h = []; // [slot] Float32Array surface heights (NaN = none)
    this.walk = []; // [slot] Uint8Array walkable flags
    for (let s = 0; s < this.surf; s++) {
      this.h.push(new Float32Array(n).fill(NaN));
      this.walk.push(new Uint8Array(n));
    }
    this.dynBlocked = new Uint8Array(n); // injected/refreshed obstacle blocks (per column)
    this.built = false;
    this.probed = 0;
  }

  idx(ci, ri) {
    return ri * this.cols + ci;
  }

  inBounds(ci, ri) {
    return ci >= 0 && ri >= 0 && ci < this.cols && ri < this.rows;
  }

  /** World x,z -> column indices (clamped callers check inBounds). */
  columnOf(x, z) {
    return { ci: Math.floor((x - this.originX) / this.cell), ri: Math.floor((z - this.originZ) / this.cell) };
  }

  /** Column indices -> world centre [x, z]. */
  centerOf(ci, ri) {
    return [this.originX + (ci + 0.5) * this.cell, this.originZ + (ri + 0.5) * this.cell];
  }

  heightAt(ci, ri, slot) {
    if (!this.inBounds(ci, ri)) return null;
    const h = this.h[slot][this.idx(ci, ri)];
    return Number.isFinite(h) ? h : null;
  }

  walkableAt(ci, ri, slot) {
    if (!this.inBounds(ci, ri) || slot < 0 || slot >= this.surf) return false;
    const i = this.idx(ci, ri);
    if (this.dynBlocked[i]) return false;
    return this.walk[slot][i] === 1;
  }

  /** Test/injection hook: block (and later free) the columns within r metres of a world point. */
  blockArea(x, z, r) {
    const { ci, ri } = this.columnOf(x, z);
    const rad = Math.ceil(r / this.cell);
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const c = ci + dx;
        const rr = ri + dz;
        if (!this.inBounds(c, rr)) continue;
        const [wx, wz] = this.centerOf(c, rr);
        if (Math.hypot(wx - x, wz - z) <= r) this.dynBlocked[this.idx(c, rr)] = 1;
      }
    }
  }

  unblockArea(x, z, r) {
    const { ci, ri } = this.columnOf(x, z);
    const rad = Math.ceil(r / this.cell);
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const c = ci + dx;
        const rr = ri + dz;
        if (this.inBounds(c, rr)) this.dynBlocked[this.idx(c, rr)] = 0;
      }
    }
  }

  /**
   * Snap a standing position to a walkable surface: the column whose surface is
   * closest to `standingY` (default: pos.y - standOffset), else the nearest
   * walkable column within searchRadius. Returns { ci, ri, slot, x, z, h } or null.
   */
  snapNode(pos, standingY) {
    const y = standingY != null ? standingY : pos.y - this.o.standOffset;
    const { ci, ri } = this.columnOf(pos.x, pos.z);
    let best = null;
    let bestScore = Infinity;
    const rad = Math.ceil(this.o.searchRadius / this.cell);
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const c = ci + dx;
        const r = ri + dz;
        if (!this.inBounds(c, r)) continue;
        for (let slot = 0; slot < this.surf; slot++) {
          if (!this.walkableAt(c, r, slot)) continue;
          const h = this.heightAt(c, r, slot);
          if (h == null || Math.abs(h - y) > this.o.snapTol) continue;
          const [wx, wz] = this.centerOf(c, r);
          const score = Math.hypot(wx - pos.x, wz - pos.z) + Math.abs(h - y);
          if (score < bestScore) {
            bestScore = score;
            best = { ci: c, ri: r, slot, x: wx, z: wz, h };
          }
        }
      }
    }
    return best;
  }

  /** Resolve a route target: a waypoint id, [x,y,z] or {x,y,z}. Returns a world point or null. */
  static targetPoint(target) {
    if (typeof target === 'string') return WAYPOINTS[target] ? WAYPOINTS[target].slice() : null;
    if (Array.isArray(target)) return target.slice();
    if (target && typeof target === 'object') return [target.x, target.y, target.z];
    return null;
  }

  /**
   * Bounded A* between two standing positions/targets. Returns
   * { route: [[x, surfaceY, z], ...], found, cost, reason? } — route points are
   * column centres (the follower walks them, then the final leg to the exact
   * target). found:false carries an honest reason.
   */
  findRoute(fromPos, target) {
    const tpArr = NavGrid.targetPoint(target);
    if (!tpArr) return { route: [], found: false, cost: Infinity, reason: 'unknown target' };
    const tp = { x: tpArr[0], y: tpArr[1], z: tpArr[2] };
    const start = this.snapNode(fromPos);
    if (!start) return { route: [], found: false, cost: Infinity, reason: 'nowhere to stand from here' };
    // the target's y is a STANDING height (waypoint/location convention, ~0.75
    // above its surface); snap against it directly, and against the surface
    // convention as a fallback, so both target styles resolve
    const goal = this.snapNode(tp, tp.y) || this.snapNode(tp, tp.y - this.o.standOffset);
    if (!goal) return { route: [], found: false, cost: Infinity, reason: 'nowhere to stand at the target' };
    if (start.ci === goal.ci && start.ri === goal.ri && start.slot === goal.slot) {
      return { route: [], found: true, cost: 0 };
    }

    const cols = this.cols;
    const surf = this.surf;
    const key = (ci, ri, slot) => (ri * cols + ci) * surf + slot;
    const open = new MinHeap();
    const g = new Map();
    const came = new Map();
    const closed = new Set();
    const startKey = key(start.ci, start.ri, start.slot);
    g.set(startKey, 0);
    const goalKey = key(goal.ci, goal.ri, goal.slot);
    const hFn = (ci, ri, slot) => {
      const [wx, wz] = this.centerOf(ci, ri);
      const h = this.heightAt(ci, ri, slot);
      return Math.hypot(wx - goal.x, wz - goal.z) + (h != null ? Math.abs(h - goal.h) * 0.5 : 0);
    };
    open.push(startKey, hFn(start.ci, start.ri, start.slot));
    let pops = 0;

    while (open.size) {
      const cur = open.pop();
      if (closed.has(cur)) continue;
      closed.add(cur);
      if (cur === goalKey) {
        // walk the came-from chain back to the start, then map every node but
        // the start to its route point (the NPC is already standing there)
        const keys = [];
        let k = cur;
        let guard = this.o.popCap + 1;
        while (k !== undefined && guard-- > 0) {
          keys.unshift(k);
          k = came.get(k);
        }
        const route = [];
        for (const nk of keys.slice(1)) {
          const slot = nk % surf;
          const cellIdx = (nk - slot) / surf;
          const ci = cellIdx % cols;
          const ri = Math.floor(cellIdx / cols);
          const [wx, wz] = this.centerOf(ci, ri);
          const h = this.heightAt(ci, ri, slot);
          route.push([wx, h != null ? h : 0, wz]);
        }
        return { route, found: true, cost: g.get(goalKey) };
      }
      if (++pops > this.o.popCap) break; // bounded: never run away on a huge grid
      const slot = cur % surf;
      const cellIdx = (cur - slot) / surf;
      const ci = cellIdx % cols;
      const ri = Math.floor(cellIdx / cols);
      const curG = g.get(cur);
      const curH = this.heightAt(ci, ri, slot);

      const tryStep = (nci, nri, nslot, tol, extra) => {
        if (!this.walkableAt(nci, nri, nslot)) return;
        const nH = this.heightAt(nci, nri, nslot);
        if (nH == null) return;
        if (curH != null && Math.abs(nH - curH) > tol) return;
        const nk = key(nci, nri, nslot);
        if (closed.has(nk)) return;
        const [wx, wz] = this.centerOf(nci, nri);
        const [px, pz] = this.centerOf(ci, ri);
        const step = Math.hypot(wx - px, wz - pz) + extra + (curH != null ? Math.abs(nH - curH) * 0.5 : 0);
        const tentative = curG + step;
        if (g.has(nk) && tentative >= g.get(nk)) return;
        g.set(nk, tentative);
        came.set(nk, cur);
        open.push(nk, tentative + hFn(nci, nri, nslot));
      };

      // 8-neighbour steps at any slot; diagonals may not cut a corner
      for (const [dcx, dcr] of DIAGS) {
        const nci = ci + dcx;
        const nri = ri + dcr;
        if (!this.inBounds(nci, nri)) continue;
        if (dcx !== 0 && dcr !== 0) {
          let orthoA = false;
          let orthoB = false;
          for (let s = 0; s < surf; s++) {
            if (this.walkableAt(nci, ri, s)) orthoA = true;
            if (this.walkableAt(ci, nri, s)) orthoB = true;
          }
          if (!orthoA || !orthoB) continue;
        }
        for (let s = 0; s < surf; s++) tryStep(nci, nri, s, this.o.stepTol, 0);
      }
      // same-column slot links (a slope handing off onto a landing, a floor under a low overhang)
      for (let s = 0; s < surf; s++) {
        if (s === slot) continue;
        tryStep(ci, ri, s, this.o.vertTol, 0.3);
      }

      // Skip "seam" steps: designed junctions where two same-height surfaces
      // meet across a gap narrower than the body (measured: the tower stair
      // platform meets the roof slab corner to corner across 0.35 m — the
      // physical capsule bridges it, and the proven waypoint routes cross
      // exactly there). A seam is a TRUE VOID at walking height: every column
      // between here and the target must have no surface near this height in
      // any slot. A blocked column (a wall, a door with an injected obstacle)
      // HAS a surface there — that is an obstruction to route around, never a
      // seam to bridge.
      const voidAt = (mci, mri) => {
        if (!this.inBounds(mci, mri)) return false;
        for (let s = 0; s < surf; s++) {
          const mh = this.heightAt(mci, mri, s);
          if (mh == null) continue;
          // a surface AT walking height, or rising ABOVE it (a wall), is an
          // obstruction — never a seam. A surface far BELOW (the tower terrace
          // under the stair platform) or nothing at all is a true void.
          if (curH != null && (Math.abs(mh - curH) <= this.o.stepTol || mh > curH + this.o.stepTol)) return false;
        }
        return true;
      };
      const pushSeam = (nci, nri, dist) => {
        for (let s2 = 0; s2 < surf; s2++) {
          if (!this.walkableAt(nci, nri, s2)) continue;
          const nH = this.heightAt(nci, nri, s2);
          if (nH == null || curH == null || Math.abs(nH - curH) > this.o.stepTol) continue;
          const nk = key(nci, nri, s2);
          if (closed.has(nk)) continue;
          const tentative = curG + dist + Math.abs(nH - curH) * 0.5;
          if (g.has(nk) && tentative >= g.get(nk)) continue;
          g.set(nk, tentative);
          came.set(nk, cur);
          open.push(nk, tentative + hFn(nci, nri, s2));
        }
      };
      const [cxw, czw] = this.centerOf(ci, ri);
      for (const [sx, sz] of SEAM_STEPS) {
        const nci = ci + sx;
        const nri = ri + sz;
        if (!this.inBounds(nci, nri)) continue;
        // cheap pre-filter: the target must offer a surface at this height
        let targetOk = false;
        for (let s2 = 0; s2 < surf && !targetOk; s2++) {
          const nH = this.heightAt(nci, nri, s2);
          targetOk = nH != null && curH != null && Math.abs(nH - curH) <= this.o.stepTol;
        }
        if (!targetOk) continue;
        // the seam is the STRAIGHT LINE from here to the target: every column
        // the line crosses in between must be a true void at walking height
        // (a bounding box would over-reject: it includes cells beside the
        // target that merely happen to sit at this height — measured at the
        // tower platform/roof-slab corner).
        const [nxw, nzw] = this.centerOf(nci, nri);
        const steps = Math.ceil(Math.hypot(nxw - cxw, nzw - czw) / (this.cell * 0.34));
        let seam = true;
        const seen = new Set();
        for (let i = 1; i < steps && seam; i++) {
          const t = i / steps;
          const c = this.columnOf(cxw + (nxw - cxw) * t, czw + (nzw - czw) * t);
          if ((c.ci === ci && c.ri === ri) || (c.ci === nci && c.ri === nri)) continue;
          const ck = c.ri * cols + c.ci;
          if (seen.has(ck)) continue;
          seen.add(ck);
          if (!voidAt(c.ci, c.ri)) seam = false;
        }
        if (!seam) continue;
        const cardinal = sx === 0 || sz === 0;
        pushSeam(nci, nri, this.cell * (cardinal ? 2 : Math.hypot(sx, sz)));
      }
    }
    return { route: [], found: false, cost: Infinity, reason: 'no route' };
  }
}

const DIAGS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

// Seam skip directions: cardinal skip-2 and diagonal (2,1)/(1,2) skips.
const SEAM_STEPS = [
  [2, 0], [-2, 0], [0, 2], [0, -2],
  [1, 2], [1, -2], [-1, 2], [-1, -2],
  [2, 1], [2, -1], [-2, 1], [-2, -1],
];

/** A small binary heap (f-score ordering) — the grid is big enough to need one. */
class MinHeap {
  constructor() {
    this.k = [];
    this.f = [];
  }
  get size() {
    return this.k.length;
  }
  push(key, f) {
    this.k.push(key);
    this.f.push(f);
    let i = this.k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p] <= this.f[i]) break;
      this.swap(p, i);
      i = p;
    }
  }
  pop() {
    const top = this.k[0];
    const lk = this.k.pop();
    const lf = this.f.pop();
    if (this.k.length) {
      this.k[0] = lk;
      this.f[0] = lf;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.k.length && this.f[l] < this.f[m]) m = l;
        if (r < this.k.length && this.f[r] < this.f[m]) m = r;
        if (m === i) break;
        this.swap(m, i);
        i = m;
      }
    }
    return top;
  }
  swap(a, b) {
    [this.k[a], this.k[b]] = [this.k[b], this.k[a]];
    [this.f[a], this.f[b]] = [this.f[b], this.f[a]];
  }
}