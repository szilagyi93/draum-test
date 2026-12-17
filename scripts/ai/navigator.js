// Plasma City — route follower (pure).
//
// Turns a waypoint route (from nav-graph.findRoute) into a desired horizontal
// velocity the NPC applies with real physics (moveAndSlide). It never moves the
// body itself — the game-side NPC feeds its current position in each tick and
// applies the returned velocity, so collisions, slopes and floors are respected.
//
// ARRIVAL IS PHYSICAL, NEVER A WAYPOINT IDENTITY. Snapping the start and goal to
// the same waypoint (an empty route) does NOT mean the NPC is there: it may be
// metres from that waypoint's actual position. So arrival is decided only by the
// real horizontal distance to the destination AND a vertical tolerance (so a body
// on the street never "arrives" at a rooftop node above it). When the waypoint
// route ends, the NPC walks the remaining distance straight to the destination;
// if it is outside the interaction radius it keeps going rather than reporting
// success. Stuck is detected from lack of progress and reported so the NPC can
// repath or give up.

import { planWaypointRoute, WAYPOINTS } from './nav-graph.js';

const WAYPOINT_REACH = 0.55; // metres: close enough to call a mid-route waypoint reached
const Y_TOLERANCE = 2.5; // metres: same-floor height slack for the arrival check
const STUCK_MOVE = 0.02; // metres of progress per tick that counts as "moving"
const STUCK_TIME = 0.8; // seconds without progress before "stuck"
const SLOW_DOWN = 1.3; // metres: begin easing into the final destination

function asPos(t) {
  if (Array.isArray(t)) return { x: t[0], y: t[1], z: t[2] };
  if (typeof t === 'string' && WAYPOINTS[t]) return { x: WAYPOINTS[t][0], y: WAYPOINTS[t][1], z: WAYPOINTS[t][2] };
  return t; // {x,y,z}
}

export class Navigator {
  /**
   * @param reachRadius metres from the destination that count as arrived
   * @param planner optional (fromPos, target) -> { route:[[x,y,z]...], found }:
   * the Iteration-6 grid plugs its own geometry-derived planner in here; the
   * default is the hand-authored waypoint graph (compatibility fallback).
   */
  constructor(reachRadius = 0.9, planner = null) {
    this.reachRadius = reachRadius;
    this._planner = planner;
    this.reset();
  }

  /** The active route planner (waypoint graph by default). */
  _plan(fromPos, target) {
    return this._planner ? this._planner(fromPos, target) : planWaypointRoute(fromPos, target);
  }

  reset() {
    this.route = null;
    this.index = 0;
    this.status = 'idle'; // idle | walking | arrived | stuck | noroute
    this.targetPos = null;
    this._lastPos = null;
    this._stuckT = 0;
    this._repaths = 0;
    this.lastReplanReason = null; // why the route was recomputed (Observatory)
  }

  _distXZ(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  /** True when `p` is physically at the destination: near in xz AND on its floor. */
  _atTarget(p) {
    if (!this.targetPos) return false;
    return this._distXZ(p, this.targetPos) <= this.reachRadius && Math.abs(p.y - this.targetPos.y) <= Y_TOLERANCE;
  }

  /**
   * Plan a route to a waypoint id or world position. Returns the status. An empty
   * waypoint route is NOT arrival: the NPC walks the final leg straight to the
   * destination and only reports arrived when it is physically there.
   */
  setTarget(fromPos, target) {
    this.reset();
    const from = asPos(fromPos);
    this.targetPos = asPos(target);
    const r = this._plan(from, target);
    this._routeResult = r;
    if (!r.found) {
      this.status = 'noroute';
      return this.status;
    }
    this.route = r.route;
    this.index = 0;
    this._lastPos = { x: from.x, y: from.y, z: from.z };
    if (this._atTarget(from)) {
      this.status = 'arrived';
      return this.status;
    }
    this.status = 'walking';
    return this.status;
  }

  cancel() {
    this.reset();
  }

  /**
   * Advance one tick. `pos` is the NPC's current position; `speed` the walk speed.
   * Returns { vx, vz, status }. Arrival is checked first (physical distance), so a
   * body pressed against a destination obstacle still counts as arrived.
   */
  update(dt, pos, speed) {
    const p = asPos(pos);
    if (this.status !== 'walking') return { vx: 0, vz: 0, status: this.status };

    // 1. physical arrival at the real destination (xz + floor height)
    if (this._atTarget(p)) {
      this.status = 'arrived';
      return { vx: 0, vz: 0, status: 'arrived' };
    }

    // 2. stuck detection (only matters when we are genuinely far from the goal)
    if (this._lastPos) {
      const moved = Math.hypot(p.x - this._lastPos.x, p.z - this._lastPos.z);
      if (moved < STUCK_MOVE * Math.max(dt, 1 / 60) * 60) this._stuckT += dt;
      else this._stuckT = 0;
    }
    this._lastPos = { x: p.x, y: p.y, z: p.z };
    if (this._stuckT > STUCK_TIME) {
      if (this._repaths < 1 && this.targetPos) {
        this._repaths++;
        const r = this._plan(p, this.targetPos);
        if (r.found) {
          this.route = r.route;
          this.index = 0;
          this._stuckT = 0;
          this.lastReplanReason = 'stuck: no progress — replanned';
          this._lastPos = { x: p.x, y: p.y, z: p.z };
          return { vx: 0, vz: 0, status: 'walking' };
        }
        this.lastReplanReason = `stuck: no progress — and ${r.reason || 'no route'} from here`;
      }
      this.status = 'stuck';
      return { vx: 0, vz: 0, status: 'stuck' };
    }

    // 3. steer: current waypoint, or straight at the destination once the route ends
    if (this.index < this.route.length) {
      const wp = this.route[this.index];
      if (Math.hypot(wp[0] - p.x, wp[2] - p.z) <= WAYPOINT_REACH) this.index++;
    }
    let gx;
    let gz;
    if (this.index < this.route.length) {
      const wp = this.route[this.index];
      gx = wp[0];
      gz = wp[2];
    } else {
      gx = this.targetPos.x;
      gz = this.targetPos.z;
    }
    let dx = gx - p.x;
    let dz = gz - p.z;
    const d = Math.hypot(dx, dz) || 1;
    dx /= d;
    dz /= d;
    let mag = speed;
    const dTarget = this._distXZ(p, this.targetPos);
    if (dTarget < SLOW_DOWN) mag = speed * Math.max(0.25, dTarget / SLOW_DOWN);
    return { vx: dx * mag, vz: dz * mag, status: 'walking' };
  }

  /** The point the NPC is currently heading for (for the HUD / Observatory). */
  currentWaypoint() {
    if (this.status !== 'walking') return null;
    if (this.index < this.route.length) {
      const wp = this.route[this.index];
      return { x: wp[0], y: wp[1], z: wp[2] };
    }
    return this.targetPos ? { x: this.targetPos.x, y: this.targetPos.y, z: this.targetPos.z } : null;
  }
}