import { test } from 'draum/test';

// Iteration 4 — embodied AI regression tests.
//
// These run against the DETERMINISTIC MOCK provider (storage plasmaMockLlm=1),
// which the Observatory and HUD label "mock" so they are never mistaken for the
// real Qwen4 model. They exercise the whole pipeline: prompt → streaming → JSON
// extraction → validation → action execution → physical navigation, plus the
// inference queue, memory, identity isolation, input focus, the Observatory and
// honest backend-unavailable handling. Real-Basalt integration is a separate
// concern (.tools/llm-integration-test.mjs + live play), never covered by mocks.

const MOCK = { storage: { plasmaMockLlm: '1' } };

// wait until an NPC's current turn has produced a final speech (greeting or reply)
const settled = (t, npc, within = 4) =>
  t.until(() => !npc.convo.pending && !npc.convo.streaming && npc.convo.finalSpeech !== '', { within });

// ---- NPC selection & dialogue open/close ------------------------------------

test('pressing talk near a citizen opens a conversation with them', MOCK, async (t) => {
  const player = t.find('Player');
  player.position.set(-22, 1.2, 0); // next to NPCWest (Sable)
  await t.wait(0.2);
  t.press('talk');
  await t.wait(0.3);
  const dlg = t.find('Dialogue');
  t.expect(dlg.active).toBe(true);
  t.expect(dlg.npc.profileId).toBe('sable');
  dlg.close();
  t.expect(dlg.active).toBe(false);
});

test('the dialogue panel shows the citizen name, role and provider', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  dlg.startConversation(t.find('NPCCafe'));
  await t.wait(0.2);
  const name = document.getElementById('dlg-name');
  const role = document.getElementById('dlg-role');
  const provider = document.getElementById('dlg-provider');
  t.expect(name.textContent).toBe('Vireo');
  t.expect(role.textContent).toContain('Café');
  t.expect(provider.textContent).toContain('MOCK'); // provider is always shown
  dlg.close();
});

// ---- input focus -------------------------------------------------------------

test('movement is gated while the dialogue is open, restored after', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const player = t.find('Player');
  player.position.set(0, 1.2, 0);
  await t.wait(0.2);
  dlg.startConversation(t.find('NPCWest'));
  await t.wait(0.1);
  t.expect(dlg.active).toBe(true);
  const p0 = player.position.clone();
  t.hold('forward');
  await t.wait(0.6);
  t.release('forward');
  const moved = player.position.distanceTo(p0);
  t.expect(moved).toBeLessThan(0.2); // typing/holding never steers the player
  dlg.close();
  t.hold('forward');
  await t.wait(0.6);
  t.release('forward');
  t.expect(player.position.distanceTo(p0)).toBeGreaterThan(0.5); // control restored
});

// ---- streaming ---------------------------------------------------------------

test('a reply streams as speech, never as raw JSON or hidden reasoning', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await settled(t, npc);
  const speech = npc.convo.finalSpeech;
  t.expect(speech.length).toBeGreaterThan(0);
  t.expect(speech).not.toContain('{');
  t.expect(speech).not.toContain('"speech"');
  t.expect(speech).not.toContain('reasoning');
  // the log rendered it (wait for the UI tick to paint the speech)
  const log = document.getElementById('dlg-log');
  await t.until(() => log.textContent.includes(speech.slice(0, 12)), { within: 2 });
  dlg.close();
});

// ---- cancellation ------------------------------------------------------------

test('cancelling a generation stops the pending request', MOCK, async (t) => {
  const brain = t.find('Brain');
  brain.mock.manual = true;
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await t.wait(0.2);
  t.expect(npc.convo.pending).toBe(true);
  dlg.cancel();
  await t.wait(0.2);
  t.expect(npc.convo.pending).toBe(false);
  t.expect(npc.convo.finalSpeech).toBe('');
  brain.mock.manual = false;
  dlg.close();
});

test('a stalled turn (no tokens) is cancelled honestly and the conversation stays usable', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  brain.mock.manual = true; // the model holds every response: nothing streams
  dlg.startConversation(npc);
  await t.wait(0.2);
  t.expect(npc.convo.pending).toBe(true);
  // deterministic clock control: the turn has now waited far past the stall
  // thresholds without a single token
  npc.convo.requestedAt -= 40;
  npc.convo.tokenAt = null;
  await t.wait(0.3);
  t.expect(npc.convo.pending).toBe(false); // recovered, not hung
  t.expect(npc.convo.lastError).toContain('stalled');
  // the failure is recorded (attributable), never a fake success
  const ev = brain.observatory.timeline({ npcId: npc.profileId, category: 'llm' });
  t.expect(ev.some((e) => e.outcome === 'failed' && /stalled/.test(e.message))).toBe(true);
  // the conversation stays usable: the next turn is answered normally
  brain.mock.manual = false;
  brain.mock.setResponder(() => ({ speech: 'Sorry — what did you say?', intent: 'none', accepted: true, actions: [] }));
  dlg.submit('sorry, what did you say?');
  await t.until(() => npc.convo.finalSpeech !== '', { within: 3 });
  t.expect(npc.convo.lastError).toBe(null);
  t.expect(npc.convo.finalSpeech).toContain('Sorry');
  dlg.close();
});

test('tokens of a superseded turn never pollute the new turn', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  brain.mock.manual = true;
  dlg.startConversation(npc); // the greeting is held (manual pending #1)
  await t.wait(0.2);
  dlg.submit('first thing'); // supersedes the greeting (manual pending #2)
  await t.wait(0.1);
  npc.convo.streamRaw = '';
  npc.convo.tokenAt = null;
  // resolving the SUPERSEDED turn must not leak its tokens into the new one
  brain.mock.resolveNext({ speech: 'OLD TURN TOKENS.', intent: 'none', accepted: true, actions: [] });
  await t.wait(0.1);
  t.expect(npc.convo.streamRaw).not.toContain('OLD TURN');
  t.expect(npc.convo.tokenAt).toBe(null);
  // the current turn's tokens do accumulate and the reply completes
  brain.mock.resolveNext({ speech: 'NEW TURN TOKENS.', intent: 'none', accepted: true, actions: [] });
  await t.until(() => npc.convo.finalSpeech !== '', { within: 2 });
  t.expect(npc.convo.streamRaw).toContain('NEW TURN');
  t.expect(npc.convo.finalSpeech).toContain('NEW TURN');
  brain.mock.manual = false;
  dlg.close();
});

// ---- action validation -------------------------------------------------------

test('a valid movement proposal is validated and the NPC sets off', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCGarden');
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('could you walk to the market?');
  await t.until(() => npc.mode === 'navigate', { within: 3 });
  t.expect(npc._commitment.kind).toBe('navigate');
  t.expect(npc._commitment.target).toBe('market');
  dlg.close();
});

test('an impossible destination is rejected, not faked as success', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await settled(t, npc);
  brain.mock.enqueue({ speech: 'To the moon!', intent: 'guide', accepted: true, actions: [{ type: 'move_to', target: 'the_moon' }] });
  dlg.submit('go to the moon');
  await t.wait(0.6);
  t.expect(npc.mode).not.toBe('navigate'); // no fake journey
  const rejected = brain.observatory.timeline({ npcId: 'sable', category: 'action' }).some((e) => e.outcome === 'failed');
  t.expect(rejected).toBe(true);
  dlg.close();
});

test('an unknown action type is rejected safely', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await settled(t, npc);
  brain.mock.enqueue({ speech: 'Hmm.', intent: 'none', accepted: true, actions: [{ type: 'summon_drone' }] });
  dlg.submit('do the thing');
  await t.wait(0.6);
  const rejected = brain.observatory.timeline({ npcId: 'sable', category: 'action' }).some((e) => e.outcome === 'failed');
  t.expect(rejected).toBe(true);
  dlg.close();
});

// ---- identity isolation & memory --------------------------------------------

test('one citizen\'s conversation never leaks into another\'s memory', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const ash = t.find('NPCGarden');
  const sable = t.find('NPCWest');
  dlg.startConversation(ash);
  await settled(t, ash);
  ash.memory.addConversation('player', 'SECRET-ASH-TURN');
  dlg.close();
  t.expect(ash.memory).not.toBe(sable.memory);
  t.expect(ash.memory.recentConversation().some((c) => c.text.includes('SECRET-ASH'))).toBe(true);
  t.expect(sable.memory.recentConversation().some((c) => c.text.includes('SECRET-ASH'))).toBe(false);
});

test('an NPC remembers a follow commitment until it is cancelled', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCGarden');
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('follow me');
  await t.until(() => npc.mode === 'follow', { within: 3 });
  t.expect(npc.memory.hasCommitment('follow')).toBe(true);
  dlg.close();
  // the commitment survives closing the panel
  t.expect(npc.mode).toBe('follow');
  t.expect(npc.memory.hasCommitment('follow')).toBe(true);
  // and it is remembered in the prompt context
  t.expect(npc.memory.toContext()).toContain('follow');
});

// ---- inference queue ---------------------------------------------------------

test('the queue runs one generation at a time and a player request preempts background', MOCK, async (t) => {
  const brain = t.find('Brain');
  const q = brain.queue;
  brain.mock.manual = true;
  let bgResult = 'unsettled';
  const bg = q.submit({ npcId: 'ash', priority: 'background', messages: [{ role: 'user', content: 'think' }] });
  bg.promise.then((v) => {
    bgResult = v;
  });
  q.pump();
  t.expect(q.activeRequest().priority).toBe('background');
  const pl = q.submit({ npcId: 'sable', priority: 'player', messages: [{ role: 'user', content: 'talk' }] });
  q.pump();
  t.expect(q.activeRequest().priority).toBe('player'); // preempted
  await t.wait(0.1);
  t.expect(bgResult).toBeNull(); // the background request was cancelled
  pl.cancel();
  brain.mock.manual = false;
});

test('background reasoning is rate-limited by a per-NPC cooldown', MOCK, async (t) => {
  const brain = t.find('Brain');
  const q = brain.queue;
  q.setClock(() => 100);
  const first = q.submit({ npcId: 'ash', priority: 'background', messages: [{ role: 'user', content: 'a' }] });
  t.expect(first.id).not.toBe(0);
  // serve it so the cooldown starts
  q.pump();
  brain.mock.manual = false;
  await t.wait(0.2);
  // immediately again: within the cooldown, so it is skipped (id 0)
  const second = q.submit({ npcId: 'ash', priority: 'background', messages: [{ role: 'user', content: 'b' }] });
  t.expect(second.id).toBe(0);
  t.expect(q.stats.cooldownSkips).toBeGreaterThan(0);
});

// ---- backend unavailable -----------------------------------------------------

test('with the backend unreachable the provider is honest and no speech is fabricated', async (t) => {
  // no mock flag: real mode. headless blocks the proxy, so it must report unavailable.
  const brain = t.find('Brain');
  await t.wait(1.0);
  t.expect(brain.providerName).toBe('unavailable');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await t.until(() => npc.convo.lastError !== null, { within: 6 });
  t.expect(npc.convo.finalSpeech).toBe(''); // no fake reply
  const logEl = document.getElementById('dlg-log');
  await t.until(() => logEl.textContent.includes('unavailable'), { within: 2 });
  dlg.close();
});

// ---- Observatory -------------------------------------------------------------

test('the Observatory publishes NPC state and an event timeline', MOCK, async (t) => {
  const brain = t.find('Brain');
  const obs = brain.observatory;
  await t.wait(0.4);
  const st = obs.getNpcState('sable');
  t.expect(st).toBeTruthy();
  t.expect(st.name).toBe('Sable');
  t.expect(st.needs).toBeTruthy();
  t.expect(st.provider).toBe('mock');
  t.expect(obs.timeline({}).length).toBeGreaterThan(0);
  const dlg = t.find('Dialogue');
  dlg.startConversation(t.find('NPCWest'));
  await t.until(() => obs.timeline({ npcId: 'sable', category: 'conversation' }).length > 0, { within: 3 });
  // evidence discipline: a player statement is not recorded as an execution
  dlg.submit('follow me');
  await settled(t, t.find('NPCWest'));
  const execAsStatement = obs.timeline({ npcId: 'sable' }).some((e) => e.source === 'statement_player');
  t.expect(execAsStatement).toBe(true);
  dlg.close();
});

// ---- physical navigation (real physics, mock decisions) ----------------------

test('an NPC physically navigates to a requested place on the street', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  npc.position.set(-22, 0.9, 0);
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('could you go to the central intersection?');
  await t.until(() => npc.mode === 'navigate', { within: 3 });
  await t.until(() => Math.hypot(npc.position.x, npc.position.z) < 3, { within: 40 });
  dlg.close();
});

test('an NPC walks into the Charge Café through its door', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  npc.position.set(-16, 0.9, -6); // on the north sidewalk, in front of the café door
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('could you go to the cafe?');
  await t.until(() => npc.mode === 'navigate', { within: 3 });
  await t.until(() => npc.position.z < -8.5, { within: 40 }); // inside (café spans z -16..-7)
  dlg.close();
});

test('an NPC climbs the west stairs to the Charge Café rooftop', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  npc.position.set(-23, 0.9, -5); // near the café west stairs
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('go up to the cafe rooftop');
  await t.until(() => npc.mode === 'navigate', { within: 3 });
  await t.until(() => npc.position.y > 7.2, { within: 50 }); // reached the roof terrace
  dlg.close();
});

test('an NPC follows the player and stops when asked', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCGarden');
  const player = t.find('Player');
  player.position.set(-20, 1.2, 0);
  npc.position.set(-24, 0.9, 0);
  await t.wait(0.3);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('follow me');
  await t.until(() => npc.mode === 'follow', { within: 3 });
  dlg.close();
  // move the player down the street; the NPC must tail and close the gap
  player.position.set(-10, 1.2, 0);
  await t.until(() => Math.hypot(npc.position.x - player.position.x, npc.position.z - player.position.z) < 4, { within: 20 });
  // stop following
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('stop following me');
  await settled(t, npc); // wait for the reply so the action has run
  t.expect(npc.memory.hasCommitment('follow')).toBe(false);
  t.expect(npc._commitment ? npc._commitment.kind : null).not.toBe('follow');
  dlg.close();
});

test('an NPC recharges at a charging post and the post shows occupied', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  npc.needs.energy = 0.6; // above the autonomous-charge threshold: only the player's request charges
  npc.position.set(-11, 0.9, -5.5); // right by the west charging post
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('go recharge at the charging station');
  await t.until(() => npc.mode === 'charge', { within: 25 });
  const station = t.tree.getNodesInGroup('charger').find((c) => c.chargerId === 'charger_west');
  t.expect(station.occupied).toBe(true);
  t.expect(station.occupiedBy.profileId).toBe('sable');
  const e0 = npc.needs.energy;
  await t.wait(2);
  t.expect(npc.needs.energy).toBeGreaterThan(e0); // energy rises while charging
  dlg.close();
});

test('charging runs to completion and then releases the post', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  const station = () => t.tree.getNodesInGroup('charger').find((c) => c.chargerId === 'charger_west');
  npc.needs.energy = 0.5;
  npc.position.set(-11, 0.9, -5.5);
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('go recharge at the charging station');
  await t.until(() => npc.mode === 'charge', { within: 20 });
  t.expect(station().occupied).toBe(true);
  await t.until(() => npc.mode !== 'charge', { within: 12 }); // chargeTime is 6 s
  t.expect(station().occupied).toBe(false); // released on completion
  t.expect(npc.currentActivity).not.toBe('charging');
  t.expect(npc.needs.energy).toBeGreaterThan(0.9);
  dlg.close();
});

test('interrupting charging with a new order releases the post', MOCK, async (t) => {
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCGarden');
  const station = () => t.tree.getNodesInGroup('charger').find((c) => c.chargerId === 'charger_west');
  npc.needs.energy = 0.4;
  npc.position.set(-11, 0.9, -5.5);
  await t.wait(0.2);
  dlg.startConversation(npc);
  await settled(t, npc);
  dlg.submit('go recharge at the charging station');
  await t.until(() => npc.mode === 'charge', { within: 20 });
  t.expect(station().occupied).toBe(true);
  dlg.submit('follow me instead'); // a new order interrupts the charge
  await t.wait(0.5);
  t.expect(station().occupied).toBe(false); // post released on interruption
  t.expect(npc.mode).not.toBe('charge');
  t.expect(npc._commitment ? npc._commitment.kind : null).not.toBe('charge');
  dlg.close();
});

test('an NPC refuses a request it cannot honour and says so', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  dlg.startConversation(npc);
  await settled(t, npc);
  // Sable is cautious; a vague, pushy request gets a refusal from the model side.
  brain.mock.enqueue({ speech: 'I don\'t take orders from strangers. Make it make sense.', intent: 'refuse', accepted: false, actions: [] });
  dlg.submit('do exactly as I say');
  await settled(t, npc);
  t.expect(npc.convo.finalSpeech.toLowerCase()).toContain('strangers');
  t.expect(npc.mode).not.toBe('navigate'); // nothing executed
  dlg.close();
});
test('a nearby citizen is named by the talk-to focus hint', MOCK, async (t) => {
  const player = t.find('Player');
  player.position.set(-22, 1.2, 0); // within talk range of NPCWest (Sable)
  await t.wait(0.3);
  const focus = document.getElementById('npc-focus');
  t.expect(focus.style.display).toBe('block');
  t.expect(focus.textContent).toContain('Sable');
  player.position.set(0, 1.2, 0); // away from everyone
  await t.wait(0.3);
  t.expect(focus.style.display).toBe('none');
});
