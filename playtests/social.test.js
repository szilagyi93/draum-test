import { test } from 'draum/test';

// Iteration 5 — NPC-to-NPC conversation regression tests.
//
// DETERMINISTIC: the mock LLM provider answers the social turns, positions and
// needs are set by the test, and the utility decision (shouldInitiate) is pure.
// These verify: initiation from social need + compatibility + cooldowns, the
// approach→talk→end lifecycle, the district cap, player preemption, eavesdropping
// provenance and the deterministic (no-LLM) nature of the social utility.
// Real-model dialogue quality is a live-integration concern, never a mock's.

const MOCK = { storage: { plasmaMockLlm: '1' } };

const socialResponder = (brain, line) => {
  brain.mock.setResponder(() => ({ speech: line, intent: 'none', accepted: true, actions: [] }));
};

/** Put two citizens face to face on the street spine and wind their social need up. */
function stagePair(t, a, b, social = 0.95) {
  a.position.set(-2, 0.75, 0);
  b.position.set(2, 0.75, 0);
  for (const n of [a, b]) {
    n.home = n.position.clone(); // wander stays local: the pair must not drift apart
    n.radius = 0.4;
    n.needs.social = social;
    n._nextSocialThink = 0;
  }
}

const clearBoard = (brain) => {
  brain.socialBoard.pairCooldowns = {};
  brain.socialBoard.selfCooldowns = {};
  brain.socialBoard.activeConversations = 0;
};

// ---- the utility decision is deterministic (no LLM) ---------------------------------

test('shouldInitiate is pure utility: need, distance, compatibility, cooldowns', MOCK, async (t) => {
  const { shouldInitiate, compatibility } = await import('../scripts/ai/social.js');
  const brain = t.find('Brain');
  const board = brain.socialBoard;
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const sable = t.find('NPCWest');
  const marlow = t.find('NPCEast');

  // low social need: no initiation, and NO model call happened to decide it
  const callsBefore = brain.mock.calls;
  let r = shouldInitiate(vireo, 10, { mode: 'idle', hasCommitment: false, playerConvoActive: false, board, candidates: [] });
  t.expect(r.ok).toBe(false);
  vireo.needs.social = 0.95;
  r = shouldInitiate(vireo, 10, { mode: 'idle', hasCommitment: false, playerConvoActive: false, board, candidates: [{ npc: sable, distance: 3 }] });
  t.expect(r.ok).toBe(true);
  t.expect(r.target.profileId).toBe('sable');
  t.expect(brain.mock.calls).toBe(callsBefore); // the decision cost no inference

  // too far: no initiation
  r = shouldInitiate(vireo, 10, { mode: 'idle', hasCommitment: false, playerConvoActive: false, board, candidates: [{ npc: sable, distance: 40 }] });
  t.expect(r.ok).toBe(false);

  // committed / busy / player-conversation: no initiation
  r = shouldInitiate(vireo, 10, { mode: 'idle', hasCommitment: true, playerConvoActive: false, board, candidates: [{ npc: sable, distance: 3 }] });
  t.expect(r.ok).toBe(false);
  r = shouldInitiate(vireo, 10, { mode: 'idle', hasCommitment: false, playerConvoActive: true, board, candidates: [{ npc: sable, distance: 3 }] });
  t.expect(r.ok).toBe(false);

  // pair cooldown: after one conversation the same pair waits
  board.registerStart();
  board.registerEnd('vireo', 'sable', 10);
  r = shouldInitiate(vireo, 11, { mode: 'idle', hasCommitment: false, playerConvoActive: false, board, candidates: [{ npc: sable, distance: 3 }] });
  t.expect(r.ok).toBe(false);
  r = shouldInitiate(vireo, 10 + 200, { mode: 'idle', hasCommitment: false, playerConvoActive: false, board, candidates: [{ npc: sable, distance: 3 }] });
  t.expect(r.ok).toBe(true);

  // compatibility ordering: two sociable citizens gel better than a recluse pair
  const prof = (id) => brain && t.find(id).profile;
  const sociable = { personality: { sociability: 0.9, warmth: 0.8, patience: 0.7, assertiveness: 0.5 } };
  const recluse = { personality: { sociability: 0.2, warmth: 0.3, patience: 0.4, assertiveness: 0.6 } };
  t.expect(compatibility(sociable, sociable)).toBeGreaterThan(compatibility(recluse, recluse));
  t.expect(compatibility(sociable, recluse)).toBeGreaterThan(compatibility(recluse, recluse));
});

test('the district cap allows exactly one NPC-to-NPC conversation at a time', MOCK, async (t) => {
  const brain = t.find('Brain');
  const board = brain.socialBoard;
  clearBoard(brain);
  t.expect(board.canStart('vireo', 'sable', 0)).toBe(true);
  board.registerStart();
  t.expect(board.canStart('ash', 'quill', 0)).toBe(false); // cap reached
  board.registerEnd('vireo', 'sable', 0);
  t.expect(board.canStart('ash', 'quill', 0)).toBe(true); // slot free again
  t.expect(board.canStart('vireo', 'sable', 0)).toBe(false); // but the pair cooled down
});

// ---- the full lifecycle ---------------------------------------------------------------

test('two citizens nearby start a conversation on their own and end it with a reason', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const ash = t.find('NPCGarden');
  socialResponder(brain, 'Good evening — the light over the garden is nice tonight.');
  vireo.memory.conversation.length = 0;
  ash.memory.conversation.length = 0;
  stagePair(t, vireo, ash);
  // the decision is utility-driven; the approach is short (they are 4 m apart)
  await t.until(() => vireo.social.active || ash.social.active, { within: 6 });
  t.expect(vireo.social.active || ash.social.active).toBe(true);
  // the conversation runs (mock turns) and terminates on its own with a reason
  await t.until(() => !vireo.social.active && !ash.social.active, { within: 30 });
  const msgs = brain.observatory.timeline({ category: 'conversation', limit: 60 }).map((e) => e.message);
  t.expect(msgs.some((m) => m.includes('began a conversation with'))).toBe(true);
  t.expect(msgs.some((m) => m.includes('ended the conversation'))).toBe(true);
  // cooldowns registered: the pair will not restart immediately
  t.expect(brain.socialBoard.activeConversations).toBe(0);
  t.expect(brain.socialBoard.threads).toBe(0);
  const pairKey = ['vireo', 'ash'].sort().join('|');
  t.expect(brain.socialBoard.pairCooldowns[pairKey]).toBeGreaterThan(0);
  // both resumed their own lives
  t.expect(vireo.mode !== 'conversation').toBe(true);
  t.expect(ash.mode !== 'conversation').toBe(true);
  // and the dialogue really happened: each citizen remembers their own words
  // and the partner's words (bounded, attributed)
  t.expect(vireo.memory.conversation.some((c) => c.role === 'npc')).toBe(true);
  t.expect(ash.memory.conversation.some((c) => c.role === 'partner' || c.role === 'npc')).toBe(true);
});

test('a social conversation is grounded: the prompt carries perception, not the whole world', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const ash = t.find('NPCGarden');
  let sawMessages = null;
  brain.mock.setResponder((messages) => {
    if (!sawMessages) sawMessages = messages;
    return { speech: 'Nice night for it.', intent: 'none', accepted: true, actions: [] };
  });
  stagePair(t, vireo, ash);
  await t.until(() => !!sawMessages, { within: 10 });
  await t.wait(0.3);
  t.expect(sawMessages).toBeTruthy();
  const sys = sawMessages[0].content;
  // grounded in perception + identity, told it is a face-to-face conversation
  t.expect(sys).toContain('Vireo');
  t.expect(sys).toContain('What you currently perceive');
  t.expect(sys.toLowerCase()).toContain('face to face');
  // the partner is described by what may legitimately be known (name/role), and
  // the model is told explicitly that it does NOT know the partner's inner life
  t.expect(sys).toContain('Ash');
  t.expect(sys).toContain('do NOT know');
  // no omniscient world dump: the full scene/state is never in the prompt
  t.expect(sys.length).toBeLessThan(12000);
});

test('the player arriving ends an NPC-to-NPC conversation and takes priority', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const ash = t.find('NPCGarden');
  // manual mock: the social turns stay pending so the conversation is mid-flight
  brain.mock.manual = true;
  stagePair(t, vireo, ash);
  await t.until(() => vireo.social.active || ash.social.active, { within: 8 });
  await t.wait(0.5); // the greeting turn is held pending: the conversation is live
  // the player walks up and talks to whichever citizen is mid-conversation
  // (Iteration 6: the initiator is whoever perceived the partner first)
  const active = vireo.social.active ? vireo : ash;
  const dlg = t.find('Dialogue');
  const player = t.find('Player');
  player.position.set(active.position.x + 1, 1.2, active.position.z);
  await t.wait(0.1);
  dlg.startConversation(active);
  await t.wait(0.2);
  t.expect(active.social.active).toBe(false);
  const ended = brain.observatory.timeline({ category: 'conversation', limit: 30 }).some((e) => e.message.includes('the player arrived'));
  t.expect(ended).toBe(true);
  // the player's request is the active generation now
  const q = brain.queue;
  brain.mock.resolveNext({ speech: 'Of course.', intent: 'none', accepted: true, actions: [] });
  await t.wait(0.3);
  t.expect(dlg.active).toBe(true);
  brain.mock.manual = false;
  dlg.close();
});

test('a player request preempts an in-flight NPC-to-NPC generation in the queue', MOCK, async (t) => {
  const brain = t.find('Brain');
  const q = brain.queue;
  q.setClock(() => brain.tree.time);
  brain.mock.manual = true;
  // an npc-tier generation is in flight
  const npcReq = q.submit({ npcId: 'vireo', priority: 'npc', messages: [{ role: 'user', content: 'social turn' }] });
  q.pump();
  t.expect(q.activeRequest().priority).toBe('npc');
  // a player request preempts it
  const pl = q.submit({ npcId: 'sable', priority: 'player', messages: [{ role: 'user', content: 'talk' }] });
  q.pump();
  t.expect(q.activeRequest().priority).toBe('player');
  await t.wait(0.1);
  t.expect(npcReq.promise.then).toBeTruthy();
  const v = await npcReq.promise;
  t.expect(v).toBeNull(); // cancelled, not an error shown to anyone
  pl.cancel();
  brain.mock.manual = false;
});

test('eavesdropping keeps provenance: who spoke, who heard, that it is reported', MOCK, async (t) => {
  const vm = t.find('Voice');
  const speaker = t.find('NPCCafe');
  const listener = t.find('NPCGarden');
  const far = t.find('NPCEast');
  speaker.memory.heard.length = 0;
  listener.memory.heard.length = 0;
  far.memory.heard.length = 0;
  // the speaker is at the café; the listener stands nearby, the far citizen across the district
  speaker.position.set(-16, 0.75, -10);
  listener.position.set(-10, 0.75, -6); // within overheardRange (13 m)
  far.position.set(24, 0.75, 0);        // far outside it
  await t.wait(0.6); // perception refresh
  // register a spoken sentence the way the speak path does, then acknowledge
  // its delivery (what playback does when the sentence actually finished playing)
  vm.streams.set('test-stream', { streamId: 'test-stream', npcId: 'vireo', gen: 0, ended: false, epoch: 0, sentences: [{ seq: 0, text: 'The café roof catches the best light.', played: false }] });
  vm._onSentencePlayed({ streamId: 'test-stream', seq: 0, speakerId: 'vireo', epoch: 0, chars: 10 });
  await t.wait(0.2);
  const heard = listener.memory.heard;
  t.expect(heard.length).toBeGreaterThanOrEqual(1);
  const entry = heard[heard.length - 1];
  t.expect(entry.speaker).toBe('Vireo');
  t.expect(entry.text).toContain('café roof');
  t.expect(entry.distance).toBeGreaterThan(0);
  // the far citizen heard nothing
  t.expect(far.memory.heard.length).toBe(0);
  // provenance in the prompt context: labelled as reported, not observed
  const ctx = listener.memory.toContext();
  t.expect(ctx).toContain('reported, not observed');
  // and it shows up in the Observatory as an overheard event
  const ev = t.find('Brain').observatory.timeline({ category: 'conversation', limit: 30 });
  t.expect(ev.some((e) => e.message.includes('overheard'))).toBe(true);
});

test('conversation length is bounded: maxTurns ends it, cooldowns prevent chatter', MOCK, async (t) => {
  const { config } = await import('../scripts/ai/config.js');
  const brain = t.find('Brain');
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const ash = t.find('NPCGarden');
  // Distinct lines exercise the turn cap independently of duplicate suppression.
  let line = 0;
  brain.mock.setResponder(() => ({ speech: 'Another subject ' + (++line), intent: 'none', accepted: true, actions: [] }));
  stagePair(t, vireo, ash, 0.99); // keep the social need high so maxTurns, not need, ends it
  const maxTurns = config.social.maxTurns;
  const callsBefore = brain.mock.calls;
  await t.until(() => vireo.social.active || ash.social.active, { within: 8 });
  await t.until(() => !vireo.social.active && !ash.social.active, { within: 40 });
  // the conversation ended on its own with the length cap as the reason
  const endedMsgs = brain.observatory.timeline({ category: 'conversation', limit: 60 }).filter((e) => e.message.includes('ended the conversation'));
  t.expect(endedMsgs.length).toBeGreaterThanOrEqual(1);
  t.expect(endedMsgs.some((e) => e.message.includes('ran its course'))).toBe(true);
  // and it was BOUNDED: the model was called at most ~2 turns per participant
  t.expect(brain.mock.calls - callsBefore).toBeLessThanOrEqual(2 * maxTurns + 2);
  // and the pair is on cooldown: an immediate restart is refused
  const { shouldInitiate } = await import('../scripts/ai/social.js');
  vireo.needs.social = 0.99;
  const r = shouldInitiate(vireo, brain.tree.time, {
    mode: 'idle', hasCommitment: false, playerConvoActive: false, board: brain.socialBoard,
    candidates: [{ npc: ash, distance: 2 }],
  });
  t.expect(r.ok).toBe(false);
});

test('NPCs do not greet each other twice in a row: the second meeting references the past', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const vireo = t.find('NPCCafe');
  const ash = t.find('NPCGarden');
  const prompts = [];
  // one responder that captures every user prompt AND answers (the capturing
  // responder must not be replaced by socialResponder — it is the answer too)
  brain.mock.setResponder((messages) => {
    const last = messages[messages.length - 1];
    if (last && last.role === 'user') prompts.push(last.content);
    return { speech: 'Hello again, actually.', intent: 'none', accepted: true, actions: [] };
  });
  stagePair(t, vireo, ash);
  await t.until(() => vireo.social.active || ash.social.active, { within: 8 });
  await t.until(() => !vireo.social.active && !ash.social.active, { within: 30 });
  // let the pair cooldown expire so a second meeting can happen
  clearBoard(brain);
  brain.socialBoard.pairCooldowns = {};
  brain.socialBoard.selfCooldowns = {};
  prompts.length = 0;
  vireo.needs.social = 0.95;
  ash.needs.social = 0.95;
  vireo._nextSocialThink = 0;
  ash._nextSocialThink = 0;
  stagePair(t, vireo, ash);
  await t.until(() => prompts.length >= 1, { within: 10 });
  await t.wait(0.5);
  // the initiator's greeting must acknowledge the earlier conversation
  const greeting = prompts.find((p) => p.includes('already had a conversation'));
  t.expect(!!greeting).toBe(true);
});

// ---- invitation evaluation (Iteration 5 refinement) -------------------------------

test('an approached citizen weighs the invitation: accepting waits and the conversation starts', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const ash = t.find('NPCGarden'); // initiator: socially hungry
  const vireo = t.find('NPCCafe'); // receiver: low social need but warm/sociable
  socialResponder(brain, 'Evening — good light tonight, isn\'t it?');
  stagePair(t, ash, vireo, 0.95);
  vireo.needs.social = 0.3; // the invitation must win on personality, not need
  vireo._nextSocialThink = 999; // vireo never initiates by herself
  await t.until(() => ash.social.active, { within: 8 });
  t.expect(ash.social.phase).toBe('approach');
  // vireo accepts: she stops her routine and waits — the conversation begins
  await t.until(() => ash.social.phase === 'talking' && vireo.social.phase === 'talking', { within: 12 });
  t.expect(ash.mode).toBe('conversation');
  t.expect(vireo.mode).toBe('conversation');
  await t.until(() => !ash.social.active && !vireo.social.active, { within: 30 });
});

test('a declined invitation stops the chase and releases the reservation', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const ash = t.find('NPCGarden'); // initiator
  const marlow = t.find('NPCEast'); // gruff, socially uninterested receiver
  stagePair(t, ash, marlow, 0.95);
  marlow.needs.social = 0.2; // below any invitation floor for his personality
  marlow._nextSocialThink = 999; // he never initiates
  await t.until(() => ash.social.active, { within: 8 });
  // marlow declines; ash must stop chasing and the board must be released
  await t.until(() => !ash.social.active, { within: 15 });
  const msgs = brain.observatory.timeline({ category: 'conversation', limit: 40 }).map((e) => e.message);
  t.expect(ash.social.reason).toContain('declined'); // the cleared state keeps the reason
  t.expect(msgs.some((m) => m.includes('declined'))).toBe(true);
  t.expect(brain.socialBoard.threads).toBe(0); // reservation released
  const pairKey = ['ash', 'marlow'].sort().join('|');
  t.expect(brain.socialBoard.pairCooldowns[pairKey]).toBeGreaterThan(0); // cool pair
  t.expect(marlow.social.active).toBe(false);
  t.expect(marlow.mode).not.toBe('conversation'); // his own life continues
});

test('an incoming invitation never clears an active commitment', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const ash = t.find('NPCGarden');
  const quill = t.find('NPCMarket'); // mid-wait with a commitment
  stagePair(t, ash, quill, 0.95);
  quill.mode = 'wait';
  quill._waitT = 60;
  quill._commitment = { kind: 'wait', actionType: 'wait' };
  quill._nextSocialThink = 999;
  await t.until(() => ash.social.active, { within: 8 });
  await t.until(() => !ash.social.active, { within: 15 }); // declined: committed
  // the commitment and the mode SURVIVED the invitation untouched
  t.expect(quill._commitment).toBeTruthy();
  t.expect(quill._commitment.kind).toBe('wait');
  t.expect(quill.mode).toBe('wait');
  const msgs = brain.observatory.timeline({ category: 'conversation', limit: 40 }).map((e) => e.message);
  t.expect(msgs.some((m) => m.includes('declined'))).toBe(true);
});

test('evaluateInvitation: charging, critical energy and commitments decline outright', MOCK, async (t) => {
  const { evaluateInvitation } = await import('../scripts/ai/social.js');
  const marlow = t.find('NPCEast');
  const ash = t.find('NPCGarden');
  // charging retains priority
  marlow.mode = 'charge';
  marlow.needs.energy = 0.9;
  marlow.needs.social = 0.95;
  let r = evaluateInvitation(marlow, ash);
  t.expect(r.accept).toBe(false);
  t.expect(r.reason).toContain('charging');
  // critical energy retains priority even with a high social need
  marlow.mode = 'idle';
  marlow.needs.energy = 0.1;
  r = evaluateInvitation(marlow, ash);
  t.expect(r.accept).toBe(false);
  t.expect(r.reason).toContain('exhausted');
  // an existing commitment declines (and is never the reason to clear it)
  marlow.needs.energy = 0.9;
  marlow._commitment = { kind: 'follow', actionType: 'follow_player' };
  r = evaluateInvitation(marlow, ash);
  t.expect(r.accept).toBe(false);
  t.expect(r.reason).toContain('committed');
  marlow._commitment = null;
  // a socially hungry sociable citizen accepts
  marlow.needs.social = 0.9;
  r = evaluateInvitation(marlow, ash);
  t.expect(r.accept).toBe(true);
  // a grudge-quiet recluse declines at low need
  marlow.needs.social = 0.2;
  r = evaluateInvitation(marlow, ash);
  t.expect(r.accept).toBe(false);
});

test('a repeating speaker ends the thread before repeating an action', MOCK, async (t) => {
  const brain = t.find('Brain');
  clearBoard(brain);
  const a = t.find('NPCCafe'), b = t.find('NPCGarden');
  socialResponder(brain, 'Same again.');
  stagePair(t, a, b, 0.99);
  await t.until(() => brain.observatory.timeline({ category: 'conversation', limit: 60 })
    .some(e => e.message.includes('empty or repeated reply')), { within: 40 });
  t.expect(brain.socialBoard.activeConversations).toBe(0);
  t.expect(brain.socialBoard.threads).toBe(0);
});
