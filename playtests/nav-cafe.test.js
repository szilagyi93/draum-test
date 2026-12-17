import { test } from 'draum/test';

// Iteration 5 — café-entry navigation root-cause harness.
//
// ISOLATED and DETERMINISTIC: no voice, no LLM, no proxy. Each test teleports
// the citizen to an approach origin, drives the EXACT production execution path
// a validated `move_to charge_cafe_interior` proposal takes (_executeAction →
// navigator → moveAndSlide physics), and walks it out with a fine trail.
// Success = physically inside the café (within 3 m of the interior point, on
// the ground floor) with the navigation settled — not a give-up, not an
// entrance-only arrival. Every failure logs the navigator's route index,
// current waypoint, status, commitment and the colliders touched.

const INTERIOR = [-16, -10.5]; // charge_cafe_interior location point
const REACH = 3.0; // the E2E acceptance radius, unchanged

async function walkOut(t, npc, label) {
  const nav = npc.navigator;
  const routeLen = nav.route ? nav.route.length : 0;
  const trail = [];
  let last = null;
  for (let i = 0; i < 100; i++) {
    await t.wait(0.25);
    const p = npc.position;
    const d = Math.hypot(p.x - INTERIOR[0], p.z - INTERIOR[1]);
    last = {
      i,
      t: +t.find('Brain').tree.time.toFixed(1),
      pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
      d: +d.toFixed(2),
      mode: npc.mode,
      navStatus: nav.status,
      wpIndex: nav.index,
      wpCount: routeLen,
      wp: nav.currentWaypoint() ? [+nav.currentWaypoint().x.toFixed(1), +nav.currentWaypoint().z.toFixed(1)] : null,
      obstacles: npc._obstacles.slice(-2),
      commitment: npc._commitment ? npc._commitment.kind + ':' + (npc._commitment.target || '') : null,
    };
    if (i % 8 === 0 || npc.mode !== 'navigate') trail.push(last);
    if (npc.mode !== 'navigate') break; // settled: arrived / stuck / cancelled
  }
  const p = npc.position;
  const dFinal = Math.hypot(p.x - INTERIOR[0], p.z - INTERIOR[1]);
  const entered = dFinal < REACH && Math.abs(p.y - 0.75) < 1.2;
  t.print(
    `${label}: entered=${entered} final d=${dFinal.toFixed(2)} pos=[${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}] mode=${npc.mode} nav=${nav.status} wp=${nav.index}/${routeLen}`,
  );
  if (!entered) {
    for (const s of trail.slice(-8)) t.print('  trail: ' + JSON.stringify(s));
  }
  return { entered, dFinal, last, trail };
}

async function approachFrom(t, from, label) {
  const npc = t.find('NPCCafe');
  npc.position.set(from[0], 0.75, from[1]);
  npc.velocity.set(0, 0, 0);
  npc.mode = 'idle';
  npc._commitment = null;
  npc._currentAction = null;
  npc._pendingActivity = null;
  npc.navigator.cancel();
  npc._plan = null;
  npc._obstacles.length = 0;
  await t.wait(0.8); // let perception/steering settle on the new spot
  // the exact production path a validated proposal takes (no LLM involved)
  const res = npc._executeAction({ type: 'move_to', target: 'charge_cafe_interior' }, { locationId: 'charge_cafe_interior' });
  t.expect(res.ok).toBe(true);
  return walkOut(t, npc, label);
}

const MOCK = { storage: { plasmaMockLlm: '1' } };

test('café entry from the east street — the exact E2E approach that failed (run 1)', MOCK, async (t) => {
  const r = await approachFrom(t, [2, 2], 'east-street(2,2)#1');
  t.expect(r.entered).toBe(true);
});

test('café entry from the east street — repeated (run 2)', MOCK, async (t) => {
  const r = await approachFrom(t, [2, 2], 'east-street(2,2)#2');
  t.expect(r.entered).toBe(true);
});

test('café entry from the far east street', MOCK, async (t) => {
  const r = await approachFrom(t, [10, 0], 'east-street(10,0)');
  t.expect(r.entered).toBe(true);
});

test('café entry from the west kerb lane', MOCK, async (t) => {
  const r = await approachFrom(t, [-24, -4.6], 'west-lane(-24,-4.6)');
  t.expect(r.entered).toBe(true);
});

test('café entry from the road directly south of the entrance', MOCK, async (t) => {
  const r = await approachFrom(t, [-16, 0], 'road(-16,0)');
  t.expect(r.entered).toBe(true);
});

test('café entry from the north kerb lane beside the café', MOCK, async (t) => {
  const r = await approachFrom(t, [-12, -4.4], 'north-lane(-12,-4.4)');
  t.expect(r.entered).toBe(true);
});
// ---- context-faithful repro: the E2E S5 sequence without voice/LLM ----------------
// Conversation open (as in the E2E), first reply carries NO action (the model
// agreed in words only), the second reply carries move_to — the exact state the
// live run was in when the navigation aborted near the café.

test('café entry with a conversation open and a no-action first reply (E2E context)', MOCK, async (t) => {
  const brain = t.find('Brain');
  const npc = t.find('NPCCafe');
  const dlg = t.find('Dialogue');
  const player = t.find('Player');
  npc.position.set(2, 0.75, 2);
  npc.home.set(2, 0.75, 2);
  npc.radius = 0.5;
  npc._commitment = null;
  npc.navigator.cancel();
  npc._plan = null;
  if (npc.mode !== 'idle') npc.mode = 'idle';
  player.position.set(3.6, 1.2, 3.2);
  await t.wait(0.8);

  // scripted replies: 1) words without an action, 2) agreement WITH move_to
  let call = 0;
  brain.mock.setResponder(() => {
    call++;
    if (call <= 2) return { speech: 'Sure thing — tell me what you need and I will sort it.', intent: 'inform', accepted: true, actions: [] };
    return { speech: 'Of course — walking in now.', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'charge_cafe_interior' }] };
  });

  dlg.startConversation(npc); // greeting is call #1 (no action)
  await t.wait(0.5);
  dlg.submit('could you go to the Charge Café?'); // call #2 (no action)
  await t.until(() => !npc.convo.pending && !npc.convo.streaming && npc.convo.finalSpeech !== '', { within: 6 });
  dlg.submit('please, walk in now'); // call #3 (move_to)
  // the action executes on the reply; walk the route out with fine sampling
  const nav = npc.navigator;
  let entered = false;
  let last = null;
  const trail = [];
  let slides = null;
  for (let i = 0; i < 120; i++) {
    await t.wait(0.1);
    const p = npc.position;
    const d = Math.hypot(p.x - INTERIOR[0], p.z - INTERIOR[1]);
    last = {
      i,
      pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
      vel: [+npc.velocity.x.toFixed(2), +npc.velocity.z.toFixed(2)],
      d: +d.toFixed(2),
      mode: npc.mode,
      navStatus: nav.status,
      wpIndex: nav.index,
      wpCount: nav.route ? nav.route.length : 0,
      wp: nav.currentWaypoint() ? [+nav.currentWaypoint().x.toFixed(1), +nav.currentWaypoint().z.toFixed(1)] : null,
      slides: i < 40 ? (npc.getSlideCollisionCount ? npc.getSlideCollisionCount() : null) : undefined,
      slideNames: i < 40 && npc.getSlideCollisionCount ? Array.from({ length: npc.getSlideCollisionCount() }, (_, k) => npc.getSlideCollision(k)?.collider?.name || '?') : undefined,
      obstacles: npc._obstacles.slice(-2),
      commitment: npc._commitment ? npc._commitment.kind + ':' + (npc._commitment.target || '') : null,
      activity: npc.currentActivity,
      convo: npc.convo.active,
      think: +(brain.tree.time - (npc._lastThinkAt || 0)).toFixed(2),
    };
    if (i % 5 === 0 && i < 45) trail.push(last);
    if (d < REACH && npc.mode !== 'navigate') { entered = true; break; }
    if (npc.mode !== 'navigate' && d >= REACH) break; // aborted before arriving
  }
  t.print('context-repro: entered=' + entered + ' last=' + JSON.stringify(last));
  if (!entered) for (const s of trail.slice(-10)) t.print('  trail: ' + JSON.stringify(s));
  t.expect(entered).toBe(true);
  dlg.close();
});

// ---- isolated repros for the live-run failures (run #6) -------------------------------

test('repro: enter_building the café entrance from the east street', MOCK, async (t) => {
  const npc = t.find('NPCCafe');
  npc.position.set(2, 0.75, 2);
  npc.home.set(2, 0.75, 2);
  npc.radius = 0.5;
  npc._commitment = null;
  npc.navigator.cancel();
  npc._plan = null;
  if (npc.mode !== 'idle') npc.mode = 'idle';
  npc._obstacles.length = 0;
  await t.wait(0.8);
  const res = npc._executeAction({ type: 'enter_building', target: 'charge_cafe_entrance' }, { locationId: 'charge_cafe_entrance' });
  t.expect(res.ok).toBe(true);
  let arrived = null;
  for (let i = 0; i < 80; i++) {
    await t.wait(0.25);
    const p = npc.position;
    const d = Math.hypot(p.x + 16, p.z + 6.8);
    if (npc.mode !== 'navigate') { arrived = { d: +d.toFixed(2), pos: [+p.x.toFixed(1), +p.z.toFixed(1)], i }; break; }
  }
  t.print(`repro-entrance: arrived=${JSON.stringify(arrived)} mode=${npc.mode}`);
  t.expect(arrived).toBeTruthy();
  t.expect(arrived.d).toBeLessThan(2.0); // physically at the entrance
});

test('repro: go_to_rooftop from inside the café (the S7 position)', MOCK, async (t) => {
  const npc = t.find('NPCCafe');
  npc.position.set(-14.3, 0.75, -8); // exactly where run #6's S7 left her
  npc.home.set(-16, 0.75, -11);
  npc.radius = 0.5;
  npc._commitment = null;
  npc.navigator.cancel();
  npc._plan = null;
  npc._obstacles.length = 0;
  await t.wait(0.8);
  const res = npc._executeAction({ type: 'go_to_rooftop', target: 'charge_cafe_rooftop' }, { locationId: 'charge_cafe_rooftop' });
  t.expect(res.ok).toBe(true);
  let roofed = null;
  const trail = [];
  for (let i = 0; i < 120; i++) {
    await t.wait(0.25);
    const p = npc.position;
    if (i % 8 === 0) trail.push([+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1), npc.mode, npc.navigator.status, npc.navigator.index]);
    if (p.y > 5.0 && Math.hypot(p.x + 16, p.z + 9.5) < 5.0) { roofed = { pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], i }; break; }
    if (npc.mode !== 'navigate' && p.y < 2) { trail.push(['ABORT', +p.x.toFixed(1), +p.z.toFixed(1), npc.mode, npc.navigator.status]); break; }
  }
  t.print(`repro-roof: roofed=${JSON.stringify(roofed)} mode=${npc.mode} trail=${JSON.stringify(trail.slice(-6))}`);
  t.expect(roofed).toBeTruthy();
});

test('repro: the exact S7 walk — counter to rooftop over the west stairs', MOCK, async (t) => {
  const npc = t.find('NPCCafe');
  npc.position.set(-17.6, 0.75, -13.5); // charge_cafe_counter (her work spot)
  npc.home.set(-17.6, 0.75, -13.5);
  npc.radius = 0.5;
  npc._commitment = null;
  npc.navigator.cancel();
  npc._plan = null;
  await t.wait(0.8);
  const res = npc._executeAction({ type: 'go_to_rooftop', target: 'charge_cafe_rooftop' }, { locationId: 'charge_cafe_rooftop' });
  t.expect(res.ok).toBe(true);
  let roofed = null;
  for (let i = 0; i < 140; i++) {
    await t.wait(0.25);
    const p = npc.position;
    if (p.y > 5.0 && Math.hypot(p.x + 16, p.z + 9.5) < 5.0) { roofed = { pos: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)], i }; break; }
    if (npc.mode !== 'navigate' && p.y < 2) break;
  }
  t.print(`repro-roof-counter: roofed=${JSON.stringify(roofed)} mode=${npc.mode} pos=[${npc.position.x.toFixed(1)},${npc.position.y.toFixed(1)},${npc.position.z.toFixed(1)}]`);
  t.expect(roofed).toBeTruthy();
});
