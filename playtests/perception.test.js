import { test } from 'draum/test';

// Iteration 6 — individual perception (E) and individual spatial memory (F).
// Each NPC sees from its own perspective (FOV, range, floor, line of sight,
// proximity sense, movement) and knows only its own places (initial knowledge,
// observed, told, visited — each with provenance). Physical collision sensing
// stays separate: an NPC that bumps into something knows it is solid, not what.

const MOCK = { storage: { plasmaMockLlm: '1' } };

// ---- pure: spatial memory ------------------------------------------------------

test('spatial memory: sources, provenance, confidence, familiarity, persistence hook', async (t) => {
  const { Memory } = await import('../scripts/ai/memory.js');
  const m = new Memory(null, 'ash');
  // initial knowledge (who they are)
  m.knowPlace('public_garden', [3, 0.8, 13], 0, 'initial');
  t.expect(m.familiar('public_garden')).toBe(true);
  t.expect(m.recall('public_garden').source).toBe('initial');
  // a re-observation does not saturate confidence (perception runs 2x/second)
  const c0 = m.recall('public_garden').confidence;
  m.knowPlace('public_garden', [3, 0.8, 13], 1, 'observed');
  m.knowPlace('public_garden', [3, 0.8, 13], 2, 'observed');
  t.expect(m.recall('public_garden').confidence).toBe(c0); // same rank: no growth
  t.expect(m.recall('public_garden').lastSeen).toBe(2);
  // told: provenance is the speaker, confidence is what a report earns
  m.knowPlace('market', [-14, 0.8, 10], 3, 'told', { toldBy: 'Vireo', note: 'the market is south' });
  const mk = m.recall('market');
  t.expect(mk.source).toBe('told');
  t.expect(mk.toldBy).toBe('Vireo');
  t.expect(mk.confidence).toBeLessThan(0.9); // a report, not a fact
  // visited: the strongest provenance
  m.visitPlace('public_garden', 4);
  t.expect(m.recall('public_garden').source).toBe('visited');
  t.expect(m.recall('public_garden').visits).toBe(1);
  t.expect(m.visitedPlaceIds()).toContain('public_garden');
  // unknown places are unknown
  t.expect(m.recall('helix_tower_rooftop')).toBe(null);
  t.expect(m.familiar('helix_tower_rooftop')).toBe(false);
  t.expect(m.knownPlaceIds().includes('helix_tower_rooftop')).toBe(false);
  // the prompt context carries the provenance
  const ctx = m.toContext();
  t.expect(ctx).toContain('Vireo told you about it');
  t.expect(ctx).toContain('you have been there');
  // serialize/hydrate round-trip (the PostgreSQL-ready interface)
  const snap = m.serialize();
  const m2 = new Memory(null, 'ash');
  m2.hydrate(snap);
  t.expect(m2.recall('market').toldBy).toBe('Vireo');
  t.expect(m2.recall('public_garden').visits).toBe(1);
  // a store hook is called on mutation and never breaks the game
  let saved = null;
  const m3 = new Memory({ save: (id, data) => (saved = { id, data }), load: () => null }, 'quill');
  m3.knowPlace('market', [-14, 0.8, 10], 0, 'observed');
  t.expect(saved && saved.id).toBe('quill');
});

// ---- pure: the perspective-filtered observation ---------------------------------

test('the observation reports sighted people, sensed presence and known places only', async (t) => {
  const { buildObservation } = await import('../scripts/ai/perception.js');
  const obs = buildObservation({
    self: { id: 'ash', name: 'Ash', pos: { x: 0, y: 0.75, z: 0 }, facing: 0 },
    sighted: [{ id: 'vireo', name: 'Vireo', distance: 8.2, direction: 'north', moving: true }],
    sensed: [{ id: 'marlow', name: 'Marlow', distance: 4.0, direction: 'south' }],
    player: { distance: 12, direction: 'east', nearby: false, inSight: true },
    time: 'night',
    activity: 'idle',
    goal: '',
    needs: { energy: 0.8, stress: 0.2, social: 0.5, curiosity: 0.5 },
    obstacles: [],
    outcomes: [],
    knownPlaces: ['public_garden', 'market'],
  });
  const text = obs.text;
  t.expect(text).toContain('Vireo (8.2m north, moving)');
  t.expect(text).toContain('sense someone close but cannot place them');
  t.expect(text).toContain('Marlow');
  t.expect(text).toContain('You can see the player');
  t.expect(text).toContain('Public Garden');
  t.expect(text).toContain('Neon Market');
  // an unregistered destination is NOT in the observation
  t.expect(text).not.toContain('Charge Café Rooftop');
  t.expect(text).toContain('Never claim to see');
  t.expect(obs.data.nearbyNpcs.length).toBe(1);
  t.expect(obs.data.sensedNpcs.length).toBe(1);
});

// ---- live: the perspective is real ------------------------------------------------

async function scene(t) {
  const brain = t.find('Brain');
  await t.until(() => brain.navGrid && brain.navGrid.built, { within: 30 });
  return brain;
}

// park an NPC deterministically: standing still, no utility decisions, no wandering
function park(npc, x, y, z, facing) {
  npc.position.set(x, y, z);
  npc.velocity.set(0, 0, 0);
  npc.mode = 'wait';
  npc._waitT = 999;
  npc._nextThink = 1e9;
  npc._commitment = null;
  npc.navigator.cancel();
  if (facing != null) npc.facing = facing;
}

test('field of view, occlusion and floor separate what an NPC perceives', MOCK, async (t) => {
  await scene(t);
  const ash = t.find('NPCGarden');
  const vireo = t.find('NPCCafe');
  const npc = t.find('NPCWest'); // Sable — the observing NPC
  park(npc, -22, 0.75, -11, Math.PI / 2); // facing EAST (+x)
  park(ash, -18, 0.75, -11); // 4 m east, INSIDE the café (the west wall occludes)
  park(vireo, -26, 0.75, -11); // 4 m west, behind Sable
  await t.wait(0.8);

  // facing EAST (+x): Ash is in view (but the café west wall occludes the LOS);
  // Vireo is behind (out of FOV, within proximity sense)
  await t.wait(0.8);
  let obs = npc._observation;
  const seenIds = obs.data.nearbyNpcs.map((n) => n.id);
  const sensedIds = obs.data.sensedNpcs.map((n) => n.id);
  t.expect(seenIds.includes('vireo')).toBe(false); // behind: never sighted
  t.expect(sensedIds.includes('vireo')).toBe(true); // but close enough to sense
  // Ash sits behind the café's west wall: the LOS ray hits it — occluded, sensed only
  t.expect(seenIds.includes('ash')).toBe(false);
  t.expect(sensedIds.includes('ash')).toBe(true);

  // facing WEST: Vireo is in view with clear LOS on the open street
  npc.facing = -Math.PI / 2;
  await t.wait(0.8);
  obs = npc._observation;
  t.expect(obs.data.nearbyNpcs.map((n) => n.id)).toContain('vireo');

  // a body on another floor is not perceived at all (the café roof, 7 m up)
  park(ash, -16, 7.95, -9.5);
  await t.wait(0.8);
  obs = npc._observation;
  t.expect(obs.data.nearbyNpcs.map((n) => n.id)).not.toContain('ash');
  t.expect(obs.data.sensedNpcs.map((n) => n.id)).not.toContain('ash');
});

test('the body turns where it faces, and movement between sightings is noticed', MOCK, async (t) => {
  await scene(t);
  const npc = t.find('NPCWest');
  park(npc, -22, 0.75, 0, Math.PI / 2);
  await t.wait(0.4);
  t.expect(Math.abs(npc.rotation.y - Math.PI / 2)).toBeLessThan(0.15); // the body follows
  // movement tracking (the same helper perception uses)
  t.expect(npc._trackMovement('x', { x: 0, z: 0 }, 10, 0.5)).toBe(false);
  t.expect(npc._trackMovement('x', { x: 1.2, z: 0 }, 11, 0.5)).toBe(true);
  t.expect(npc._trackMovement('x', { x: 1.3, z: 0 }, 12, 0.5)).toBe(false); // still
});

test('an NPC may only be asked to go where it KNOWS the place — honestly declined otherwise', MOCK, async (t) => {
  await scene(t);
  const quill = t.find('NPCMarket'); // the visitor: knows the market, nothing else yet
  park(quill, 0, 0.75, 0); // central intersection — away from his market
  await t.wait(0.8);
  const ctx = quill._actionContext();
  // the registry can route anywhere, but Quill knows only his own places:
  // his market, plus what he has observed around the intersection — never the café roof
  t.expect(ctx.knownPlaces).toContain('market');
  t.expect(ctx.knownPlaces).not.toContain('charge_cafe_rooftop');
  t.expect(ctx.knownPlaces).not.toContain('helix_tower_rooftop');
  const { validateSemantics } = await import('../scripts/ai/actions.js');
  const unknown = validateSemantics({ type: 'move_to', target: 'charge_cafe_rooftop' }, ctx);
  t.expect(unknown.ok).toBe(false);
  t.expect(unknown.reason).toContain('do not know');
  const known = validateSemantics({ type: 'move_to', target: 'charger_west' }, ctx);
  t.expect(known.ok).toBe(true); // observed on the way: he knows it now
  // the production proposal path declines it (no walk, no fake arrival, recorded)
  quill._executeProposal({
    speech: 'off I go',
    intent: 'guide',
    accepted: true,
    actions: [{ type: 'move_to', target: 'charge_cafe_rooftop' }],
  });
  const last = quill.memory.actions[quill.memory.actions.length - 1];
  t.expect(last.outcome).toBe('failed');
  t.expect(last.reason).toContain('do not know');
  t.expect(quill.mode).not.toBe('navigate');

  // and the visitor learns: told by a citizen, with provenance. The noodle bar
  // is out of his observation range (he cannot see or reach it in his head —
  // only Vireo's report gives him it), so the told belief is the only source.
  t.expect(quill.memory.recall('noodle_bar')).toBe(null);
  quill._noteToldPlace('the noodle bar glows amber on the south side, east of the garden', 'Vireo');
  const told = quill.memory.recall('noodle_bar');
  t.expect(!!told).toBe(true);
  t.expect(told.source).toBe('told');
  t.expect(told.toldBy).toBe('Vireo');
  // and now he may be asked to go there — the report made him familiar with it
  const afterTell = validateSemantics({ type: 'move_to', target: 'noodle_bar' }, quill._actionContext());
  t.expect(afterTell.ok).toBe(true);
});

test('ask_for_directions: validated against the perspective, approaches, asks, and the answer is a told belief', MOCK, async (t) => {
  await scene(t);
  const brain = t.find('Brain');
  const ash = t.find('NPCGarden');
  const vireo = t.find('NPCCafe');
  // both park beside each other on the north kerb lane, Ash facing Vireo (+x)
  park(ash, -16, 0.75, -4.4, Math.PI / 2);
  park(vireo, -14, 0.75, -4.4);
  await t.wait(0.8);
  // the perspective sees the candidate
  const ctx = ash._actionContext();
  t.expect(ctx.npcs.some((n) => n.id === 'vireo')).toBe(true);
  const { validateSemantics } = await import('../scripts/ai/actions.js');
  const ok = validateSemantics({ type: 'ask_for_directions', target: 'Vireo', place: 'the tower rooftop' }, ctx);
  t.expect(ok.ok).toBe(true);
  t.expect(ok.npcTarget).toBe('vireo');
  const blind = validateSemantics({ type: 'ask_for_directions', target: 'Marlow' }, ctx);
  t.expect(blind.ok).toBe(false); // Marlow is nowhere in Ash's perspective
  // execution: Ash walks to Vireo with the question in hand
  const res = ash._executeAction({ type: 'ask_for_directions', target: 'vireo', place: 'the tower rooftop' }, ok);
  t.expect(res.ok).toBe(true);
  t.expect(ash.mode).toBe('navigate');
  t.expect(ash._askPlace).toBe('the tower rooftop');
  // the told-belief path: a citizen's statement about a place is recorded as told
  vireo._noteToldPlace('the tower roof is up the east switchback stairs', 'Ash');
  t.expect(!!vireo.memory.recall('helix_tower_rooftop')).toBe(true);
  // clean up: end any conversation the approach may have started
  ash.endSocialConversation('test done');
  vireo.endSocialConversation('test done');
  ash._commitment = null;
  ash.navigator.cancel();
  ash.mode = 'idle';
});