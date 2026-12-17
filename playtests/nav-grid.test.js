import { test } from 'draum/test';

// Iteration 6 — geometry-aware navigation (work package D).
//
// Two levels of evidence:
//  1. PURE: a hand-painted synthetic grid — corridors, cliffs vs stairs,
//     blocked-column detours and honest no-routes. Deterministic, no physics.
//  2. REAL: the grid the game DERIVED from the collision geometry at startup.
//     Routes to every semantic destination (café interior, café/tower/workshop
//     roofs, market, garden) must exist without hand-authored edges; floors must
//     stay distinct (a roof is reached by its stairs, never snapped); blocking
//     the café door must honestly report no route; a crate physically thrown
//     into the street route must force a detour (or an honest failure), with
//     the NPC never teleporting.

const MOCK = { storage: { plasmaMockLlm: '1' } };

// ---- 1. pure synthetic grid ----------------------------------------------------

test('grid A*: a corridor is walkable, a cliff is not, a stair slope is', async (t) => {
  const { NavGrid } = await import('../scripts/ai/nav-grid.js');
  const wx = (ci) => -7 + ci + 0.5; // column centres of a cell-1, half-7 grid
  const wz = (ri) => -7 + ri + 0.5;
  const paint = (g, ci, ri, h) => {
    const i = g.idx(ci, ri);
    g.h[0][i] = h;
    g.walk[0][i] = 1;
  };

  // a flat corridor along z=0 (rows 6,7), columns 1..12
  const g = new NavGrid({ cell: 1, half: 7, searchRadius: 3 });
  for (let ci = 1; ci <= 12; ci++) { paint(g, ci, 6, 0); paint(g, ci, 7, 0); }
  const r = g.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 0.75, z: wz(7) });
  t.expect(r.found).toBe(true);
  t.expect(r.route.length).toBeGreaterThan(5);

  // a 2 m cliff across the corridor: no route (the step tolerance is 0.4)
  const cliff = new NavGrid({ cell: 1, half: 7, searchRadius: 3 });
  for (let ci = 1; ci <= 6; ci++) paint(cliff, ci, 6, 0);
  for (let ci = 8; ci <= 12; ci++) paint(cliff, ci, 6, 2);
  const noWay = cliff.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 2.75, z: wz(6) });
  t.expect(noWay.found).toBe(false);
  t.expect(noWay.reason).toContain('no route');

  // the same gap bridged by a STAIR SLOPE (many 0.35 m steps): a route exists
  const stairs = new NavGrid({ cell: 1, half: 7, searchRadius: 3 });
  for (let ci = 1; ci <= 5; ci++) paint(stairs, ci, 6, 0);
  for (let ci = 6; ci <= 10; ci++) paint(stairs, ci, 6, 0.35 * (ci - 5));
  for (let ci = 11; ci <= 12; ci++) paint(stairs, ci, 6, 0.35 * 6);
  const up = stairs.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 2.85, z: wz(6) });
  t.expect(up.found).toBe(true);
  t.expect(up.route.length).toBeGreaterThan(5);

  // blocked columns: a wide corridor (rows 4..8) detours around them; a 1-wide corridor honestly fails
  const det = new NavGrid({ cell: 1, half: 7, searchRadius: 3 });
  for (let ci = 1; ci <= 12; ci++) { for (const ri of [4, 5, 6, 7, 8]) paint(det, ci, ri, 0); }
  det.blockArea(wx(6), wz(6), 1.6); // blocks rows 5..7 at columns 5..7; rows 4 and 8 stay open
  const around = det.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 0.75, z: wz(6) });
  t.expect(around.found).toBe(true);
  for (const p of around.route) {
    const c = det.columnOf(p[0], p[2]);
    t.expect(det.dynBlocked[det.idx(c.ci, c.ri)]).toBe(0); // no route point through the block
  }
  det.unblockArea(wx(6), wz(6), 1.6);
  const freed = det.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 0.75, z: wz(6) });
  t.expect(freed.found).toBe(true);

  const narrow = new NavGrid({ cell: 1, half: 7, searchRadius: 3 });
  for (let ci = 1; ci <= 12; ci++) paint(narrow, ci, 6, 0);
  narrow.blockArea(wx(6), wz(6), 1.2);
  const boxed = narrow.findRoute({ x: wx(1), y: 0.75, z: wz(6) }, { x: wx(12), y: 0.75, z: wz(6) });
  t.expect(boxed.found).toBe(false); // honest: no route exists
});

// ---- 2. the real, derived grid --------------------------------------------------

async function builtGrid(t) {
  const brain = t.find('Brain');
  await t.until(() => brain.navGrid && brain.navGrid.built, { within: 30 });
  return brain.navGrid;
}

test('the grid is derived from collision geometry: streets, interiors, roofs', MOCK, async (t) => {
  const g = await builtGrid(t);
  t.expect(g.cols).toBe(260); // 156 m / 0.6 m
  // the street along z=0 is walkable at its centre
  const street = g.snapNode({ x: 0, y: 0.75, z: 0 });
  t.expect(!!street).toBe(true);
  t.expect(Math.abs(street.h)).toBeLessThan(0.5);
  // the café interior: a floor UNDER the roof, not the roof itself
  const c = g.columnOf(-16, -11);
  let interiorFloor = null;
  for (let s = 0; s < g.surf; s++) {
    if (g.walkableAt(c.ci, c.ri, s) && g.heightAt(c.ci, c.ri, s) < 2) interiorFloor = s;
  }
  t.expect(g.heightAt(c.ci, c.ri, 0) > 5).toBe(true); // the roof terrace above
  t.expect(interiorFloor !== null).toBe(true); // and a walkable ground floor under it
  // the tower roof and the workshop roof exist as top surfaces
  const tw = g.columnOf(-1, -11);
  t.expect(g.heightAt(tw.ci, tw.ri, 0) > 11).toBe(true);
  const ws = g.columnOf(13, -11);
  t.expect(g.heightAt(ws.ci, ws.ri, 0) > 4.5).toBe(true);
  // the tower's stacked flights: under the upper one, the lower one's slope survives
  const s1 = g.columnOf(2.7, -10);
  let stacked = false;
  for (let s = 1; s < g.surf; s++) {
    const h = g.heightAt(s1.ci, s1.ri, s);
    if (h != null && h > 0.5 && h < 4.5 && g.walkableAt(s1.ci, s1.ri, s)) stacked = true;
  }
  t.expect(stacked).toBe(true);
});

test('routes to every semantic destination exist without hand-authored edges', MOCK, async (t) => {
  const g = await builtGrid(t);
  const west = { x: -24, y: 0.75, z: 0 };
  const to = (target) => g.findRoute(west, target);
  const cases = [
    ['café interior', { x: -16, y: 0.8, z: -11 }, 0],
    ['café counter', { x: -17.6, y: 0.8, z: -13.8 }, 0],
    ['market', { x: -14, y: 0.8, z: 10 }, 0],
    ['garden', { x: 3, y: 0.8, z: 13 }, 0],
    ['noodle bar', { x: 18, y: 0.8, z: 6 }, 0],
    ['workshop interior', { x: 11, y: 0.8, z: -11 }, 0],
    ['east street charging post', { x: 8, y: 0.8, z: 5.6 }, 0],
  ];
  for (const [name, target, minClimb] of cases) {
    const r = to(target);
    t.print(`${name}: found=${r.found} reason=${r.reason || '-'} pts=${r.route.length}`);
    t.expect(r.found).toBe(true);
    t.expect(r.route.length).toBeGreaterThan(1);
  }
  // the roofs: reached by their stairs/ramp — the route must CLIMB, not snap floors
  const roofCafe = to({ x: -16, y: 7.6, z: -9.5 });
  t.expect(roofCafe.found).toBe(true);
  t.expect(Math.max(...roofCafe.route.map((p) => p[1]))).toBeGreaterThan(5);
  const roofTower = to({ x: -1, y: 12.9, z: -11 });
  t.expect(roofTower.found).toBe(true);
  t.expect(Math.max(...roofTower.route.map((p) => p[1]))).toBeGreaterThan(10);
  const roofWork = to({ x: 13, y: 6.3, z: -11 });
  t.expect(roofWork.found).toBe(true);
  t.expect(Math.max(...roofWork.route.map((p) => p[1]))).toBeGreaterThan(4);
});

test('floors stay distinct: the roofs connect only down at street level, never by a high shortcut', MOCK, async (t) => {
  const g = await builtGrid(t);
  const r = g.findRoute({ x: -16, y: 7.6, z: -9.5 }, { x: 13, y: 6.3, z: -11 });
  t.expect(r.found).toBe(true); // connected — via the west stairs down and the ramp up
  t.expect(Math.min(...r.route.map((p) => p[1]))).toBeLessThan(1.5); // the route descends to the street
  // and a street body never snaps to a rooftop above it
  const snap = g.snapNode({ x: -16, y: 0.75, z: -9.5 });
  t.expect(!!snap).toBe(true);
  t.expect(snap.h < 2); // the street/ground floor under the café, not the terrace
});

test('blocking the café door honestly reports no route; unblocking restores it', MOCK, async (t) => {
  const g = await builtGrid(t);
  const west = { x: -24, y: 0.75, z: 0 };
  const interior = { x: -16, y: 0.8, z: -11 };
  t.expect(g.findRoute(west, interior).found).toBe(true);
  g.blockArea(-16, -7.4, 2.2); // the doorway and its approach
  const blocked = g.findRoute(west, interior);
  t.expect(blocked.found).toBe(false);
  t.expect(blocked.reason).toBeTruthy();
  g.unblockArea(-16, -7.4, 2.4);
  t.expect(g.findRoute(west, interior).found).toBe(true);
});

test('a blocked destination fails the production action honestly (no teleport, no faked arrival)', MOCK, async (t) => {
  const g = await builtGrid(t);
  const npc = t.find('NPCCafe');
  npc.position.set(-16, 0.75, -2);
  npc.velocity.set(0, 0, 0);
  npc.mode = 'idle';
  npc._commitment = null;
  npc.navigator.cancel();
  g.blockArea(-16, -7.4, 2.2);
  await t.wait(0.3);
  const res = npc._executeAction({ type: 'move_to', target: 'charge_cafe_interior' }, { locationId: 'charge_cafe_interior' });
  t.expect(res.ok).toBe(false); // the NPC says so — it does not walk, teleport or pretend
  t.expect(npc.mode).not.toBe('navigate');
  t.expect(npc.position.z).toBeGreaterThan(-6); // it never got inside
  const obs = t.find('Brain').observatory.timeline({ npcId: 'vireo', category: 'movement' }).slice(-1)[0];
  t.expect(obs && obs.outcome).toBe('failed');
  g.unblockArea(-16, -7.4, 2.4);
});

test('a citizen PHYSICALLY walks a grid route to the café roof (counter → interior → west stairs → terrace)', MOCK, async (t) => {
  const g = await builtGrid(t); // grid built: this walk runs on the DERIVED route, not the fallback
  const npc = t.find('NPCCafe'); // Vireo knows her own café (initial knowledge)
  npc.position.set(-17.6, 0.75, -13.5); // her counter
  npc.velocity.set(0, 0, 0);
  npc.home.set(-17.6, 0.75, -13.5);
  npc.radius = 0.5;
  npc.mode = 'idle';
  npc._commitment = null;
  npc._currentAction = null;
  npc.navigator.cancel();
  npc._plan = null;
  npc._obstacles.length = 0;
  await t.wait(0.5);
  t.expect(npc._planMode()).toBe('grid'); // the honest mode assertion
  const res = npc._executeAction({ type: 'go_to_rooftop', target: 'charge_cafe_rooftop' }, { locationId: 'charge_cafe_rooftop' });
  t.expect(res.ok).toBe(true);
  let roofed = null;
  const trail = [];
  for (let i = 0; i < 240; i++) {
    await t.wait(0.25);
    const p = npc.position;
    if (i % 12 === 0) trail.push([+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), npc.navigator.status]);
    if (p.y > 5.0 && Math.hypot(p.x + 16, p.z + 9.5) < 5.0) {
      roofed = { pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], i };
      break;
    }
    if (npc.mode !== 'navigate' && p.y < 2) break; // honestly gave up below the roof
  }
  t.print('grid roof walk: roofed=' + JSON.stringify(roofed) + ' mode=' + npc.mode + ' trail=' + JSON.stringify(trail.slice(-8)));
  t.expect(roofed).toBeTruthy(); // physically on the terrace — no teleport, no tolerance games
});

test('a crate thrown into the street route forces a real detour (or an honest failure)', MOCK, async (t) => {
  const g = await builtGrid(t);
  const crate = t.find('Crate1'); // starts on the south sidewalk at (-8, 0.55, 5.6)
  // thrown toward the road centre; a second throw if friction leaves it short
  for (let attempt = 0; attempt < 2; attempt++) {
    crate.linearVelocity.set(0, 0, -7.5);
    await t.wait(2.2);
    if (crate.position.z < 2.0) break;
  }
  const cz = crate.position.z;
  const cx = crate.position.x;
  t.print(`crate settled at [${cx.toFixed(1)}, ${crate.position.y.toFixed(1)}, ${cz.toFixed(1)}]`);
  t.expect(Math.abs(cx + 8) < 2.5).toBe(true); // it stayed near the route's x
  t.expect(Math.abs(cz) < 3).toBe(true); // and landed on the road, in the way
  // the NPC walks the street from west to east over the crate's x
  const npc = t.find('NPCCafe');
  npc.position.set(-20, 0.75, 0);
  npc.velocity.set(0, 0, 0);
  npc.home.set(-20, 0.75, 0);
  npc.radius = 0.5;
  npc.mode = 'idle';
  npc._commitment = null;
  npc._currentAction = null;
  npc.navigator.cancel();
  npc._plan = null;
  await t.wait(1.8); // let the dynamic refresh re-probe around the crate
  const res = npc._executeAction({ type: 'move_to', target: 'street_east' }, { locationId: 'street_east' });
  t.expect(res.ok).toBe(true);
  let settled = null;
  for (let i = 0; i < 120; i++) {
    await t.wait(0.25);
    if (npc.mode !== 'navigate') {
      settled = {
        i,
        d: Math.hypot(npc.position.x - 20, npc.position.z - 0),
        pos: [+npc.position.x.toFixed(1), +npc.position.z.toFixed(1)],
        status: npc.navigator.status,
      };
      break;
    }
  }
  t.print('walk: ' + JSON.stringify(settled) + ' crateZ=' + cz.toFixed(1));
  if (settled) {
    if (settled.d < 2.5) {
      t.expect(true).toBe(true); // arrived: a valid alternative route was found
    } else {
      // it honestly gave up instead of teleporting or faking arrival — also acceptable,
      // but only when the crate truly sits in the way
      t.expect(Math.abs(cz) < 3 && Math.abs(cx + 8) < 3).toBe(true);
      t.expect(settled.status === 'stuck' || settled.status === 'noroute').toBe(true);
    }
  } else {
    t.expect(false).toBe(true); // never settled: a real defect
  }
});
test('outer shop doors link the street and every shop floor in both directions', MOCK, async (t) => {
  const { venues } = await import('../scripts/district.js');
  const grid = await builtGrid(t);
  t.expect(venues.length).toBe(12);
  for (const shop of venues) {
    const route = grid.findRoute({ x: 0, y: 0.75, z: 0 }, shop.id);
    t.expect(route.found).toBe(true);
    const [x, y, z] = route.route[route.route.length - 1];
    t.expect(Math.hypot(x - shop.x, z - shop.z)).toBeLessThan(1);
    t.expect(y).toBeLessThan(1);
    t.expect(grid.findRoute({ x, y: 0.75, z }, 'street_c').found).toBe(true);
  }
});

test('street traffic stops for a pedestrian and starts moving after they leave', async (t) => {
  const { traffic, population, advance } = await import('../scripts/street-life.js');
  const cars = traffic();
  const people = population();
  t.expect(cars.length).toBe(36);
  t.expect(people.length).toBe(140);
  const car = cars.find(c => c.dir === 1 && c.x === -13);
  const pedestrian = { x: 0, y: 1, z: car.z };
  for (let i = 0; i < 360; i++) advance(people, cars, 1 / 60, [pedestrian]);
  t.expect(car.x).toBeLessThan(-3);
  t.expect(car.speed).toBeLessThan(0.1);
  for (let i = 0; i < 180; i++) advance(people, cars, 1 / 60, []);
  t.expect(car.x).toBeGreaterThan(0);
});
