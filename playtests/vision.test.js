import { test } from 'draum/test';

// Iteration 6 — package G: the NPC's own view camera and multimodal inspection.
//
// G0 (capability) was measured against the REAL Basalt before this code existed
// (.tools/vision-check.mjs, stripe-image probe): the running model accepts
// image_url parts, processes image tokens, answers "red left, green middle,
// blue right" correctly from an actual image, and honestly says "I cannot see
// an image" without one. These tests are deterministic (mock provider): they
// prove the GAME side — a real first-person render from the NPC's position and
// orientation, the image riding through the scheduler, staleness protection and
// honest internals — through the real image pipeline (renderer -> render
// target -> readback -> PNG).

const MOCK = { storage: { plasmaMockLlm: '1' } };

async function ready(t) {
  const brain = t.find('Brain');
  await t.until(() => brain.navGrid && brain.navGrid.built, { within: 30 });
  return brain;
}

function stand(npc, x, z) {
  npc.position.set(x, 0.75, z);
  npc.velocity.set(0, 0, 0);
  npc.mode = 'wait';
  npc._waitT = 999;
  npc._commitment = null;
  npc.navigator.cancel();
}

test('the NPC camera captures a real first-person view: position and orientation change it', MOCK, async (t) => {
  const brain = await ready(t);
  const npc = t.find('NPCGarden');
  stand(npc, 3, 13); // the garden pond area
  await t.wait(0.5);

  npc.facing = 0;
  const a = brain.captureView(npc);
  npc.facing = Math.PI;
  const b = brain.captureView(npc);
  t.expect(!!a).toBe(true);
  t.expect(!!b).toBe(true);
  t.expect(a.startsWith('data:image/png;base64,')).toBe(true);
  // a real scene render is never a trivial image
  t.expect(a.length).toBeGreaterThan(2000);
  // the viewpoint is the NPC's own: turning changes what is captured
  t.expect(a).not.toBe(b);
  // and moving the body changes it too — it is not a constant picture
  stand(npc, -20, 0);
  npc.facing = 0;
  const c = brain.captureView(npc);
  t.expect(c).not.toBe(a);
});

test('capture_view: turns toward the target, captures, inspects through the scheduler, records internals', MOCK, async (t) => {
  const brain = await ready(t);
  const npc = t.find('NPCGarden');
  stand(npc, 3, 4);
  await t.wait(0.5);
  brain.mock.manual = true; // hold the inspection turn so the flow is observable

  // capture the request the model's proposal rides on
  let sawImage = false;
  let sawReasoningOff = false;
  const origChat = brain.mock.chat.bind(brain.mock);
  brain.mock.chat = (messages, opts) => {
    const last = messages[messages.length - 1];
    if (Array.isArray(last.content)) {
      sawImage = last.content.some((c) => c.type === 'image_url' && String(c.image_url.url).startsWith('data:image/png'));
    }
    sawReasoningOff = opts.reasoning === false;
    return origChat(messages, opts);
  };

  // the production proposal path: a validated capture_view action
  // (the wrapper stays installed until the request is CHATTED — the pump runs
  // on the next tick, after this synchronous block)
  npc._executeProposal({
    speech: 'Looking now.',
    intent: 'none',
    accepted: true,
    actions: [{ type: 'capture_view', target: 'public_garden' }],
  });

  // it physically turned toward the place FIRST (garden pond at z=13, +z from here)
  t.expect(Math.abs(npc.facing - Math.atan2(3 - npc.position.x, 13 - npc.position.z))).toBeLessThan(0.01);
  // a capture happened, attributed and sized
  t.expect(!!npc._lastCapture).toBe(true);
  t.expect(npc._lastCapture.bytes).toBeGreaterThan(2000);
  const ev = brain.observatory.timeline({ npcId: 'ash', category: 'perception' });
  t.expect(ev.some((e) => e.message.includes('captured its own view'))).toBe(true);

  // the inspection request went through the scheduler WITH the image content
  await t.until(() => brain.mock.pending.length > 0, { within: 3 });
  brain.mock.chat = origChat;
  t.expect(sawImage).toBe(true); // a real PNG data URL rode the request
  t.expect(sawReasoningOff).toBe(true); // inspection uses the no-reasoning profile

  // the description becomes an internal observation — never public speech
  brain.mock.resolveNext({ speech: 'A dark pond with bioluminescent edges.', intent: 'none', accepted: true, actions: [] });
  await t.wait(0.4);
  t.expect(npc.memory.observations.some((o) => o.text.includes('saw with my own eyes'))).toBe(true);
  t.expect(npc._lastCapture.response).toContain('pond');
  brain.mock.manual = false;
});

test('a superseded capture is cancelled in the queue, and a stale description never surfaces', MOCK, async (t) => {
  const brain = await ready(t);
  const npc = t.find('NPCGarden');
  stand(npc, 3, 13);
  await t.wait(0.5);
  brain.mock.manual = true;

  // capture #1 is submitted and held
  npc._captureAndInspect();
  const id1 = npc._captureId;
  await t.wait(0.3); // pumped: the request is in flight, held by the manual mock
  // capture #2: the same NPC's newer request supersedes the in-flight one (P0)
  npc._captureAndInspect();
  const id2 = npc._captureId;
  t.expect(id2).toBe(id1 + 1);
  await t.wait(0.2);
  // the queue cancelled the superseded inspection...
  t.expect(brain.queue.stats.cancelled).toBeGreaterThan(0);
  // ...and the guard drops a late description from ANY stale capture id
  npc._captureId = 99; // a newer capture took over since
  const before = npc.memory.observations.length;
  npc._onCaptureResponse(JSON.stringify({ speech: 'LATE from the old capture.', intent: 'none', accepted: true, actions: [] }), id1);
  npc._onCaptureResponse(JSON.stringify({ speech: 'LATE from capture two.', intent: 'none', accepted: true, actions: [] }), id2);
  t.expect(npc.memory.observations.length).toBe(before); // both dropped, nothing recorded
  // the CURRENT id's response DOES surface
  npc._onCaptureResponse(JSON.stringify({ speech: 'Fresh view: the pond.', intent: 'none', accepted: true, actions: [] }), 99);
  t.expect(npc.memory.observations.some((o) => o.text.includes('Fresh view'))).toBe(true);
  brain.mock.manual = false;
});

test('recall_location: only what this NPC knows, with its provenance', MOCK, async (t) => {
  await ready(t);
  const quill = t.find('NPCMarket');
  const ctx = quill._actionContext();
  const { validateSemantics } = await import('../scripts/ai/actions.js');
  // the visitor recalls his market — and not the café counter he never learned
  const ok = validateSemantics({ type: 'recall_location', target: 'market' }, ctx);
  t.expect(ok.ok).toBe(true);
  const no = validateSemantics({ type: 'recall_location', target: 'charge_cafe_counter' }, ctx);
  t.expect(no.ok).toBe(false);
  t.expect(no.reason).toContain('do not know');
  // execution records the recall with its source and the telling
  quill.memory.knowPlace('public_garden', [3, 0.8, 13], 1, 'told', { toldBy: 'Ash', note: 'the garden is south of the market' });
  const res = quill._executeAction({ type: 'recall_location', target: 'public_garden' }, { locationId: 'public_garden' });
  t.expect(res.ok).toBe(true);
  t.expect(quill.memory.observations.some((o) => o.text.includes('Recalled Public Garden') && o.text.includes('Ash told me'))).toBe(true);
});