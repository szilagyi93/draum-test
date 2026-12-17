import { test } from 'draum/test';

// Iteration 6 — inference profiles (A) and player-first scheduling (B).
// Deterministic: pure-module contracts (classification, profile resolution,
// request-body construction, queue gating) plus the live wiring through the
// mock provider (what reasoning budget a greeting / casual question / complex
// request / NPC-to-NPC turn actually carries).

const MOCK = { storage: { plasmaMockLlm: '1' } };

// ---- A: deterministic turn classification ------------------------------------

test('turn classification picks the inference profile deterministically', async (t) => {
  const { classifyTurn } = await import('../scripts/ai/profiles.js');
  // greetings, NPC-to-NPC turns and background reflection: instant, no reasoning
  t.expect(classifyTurn('greeting', '')).toBe('instant');
  t.expect(classifyTurn('social', 'hello there')).toBe('instant');
  t.expect(classifyTurn('background', '')).toBe('instant');
  // ordinary questions and casual conversation: instant
  t.expect(classifyTurn('player', 'How was your shift?')).toBe('instant');
  t.expect(classifyTurn('player', 'Do you like this street at night?')).toBe('instant');
  // everyday action decisions: simple (reasoning off, but actions expected)
  t.expect(classifyTurn('player', 'Follow me.')).toBe('simple');
  t.expect(classifyTurn('player', 'Stop following me.')).toBe('simple');
  t.expect(classifyTurn('player', 'Sit down.')).toBe('simple');
  t.expect(classifyTurn('player', 'Go to the café.')).toBe('simple');
  t.expect(classifyTurn('player', 'Wait here.')).toBe('simple');
  t.expect(classifyTurn('player', 'Look at that object.')).toBe('simple');
  // Hungarian directives classify the same (measured defect: HU fell through to instant)
  t.expect(classifyTurn('player', 'Kövess engem, kérlek.')).toBe('simple');
  t.expect(classifyTurn('player', 'Várj itt!')).toBe('simple');
  t.expect(classifyTurn('player', 'Gyere velem.')).toBe('simple');
  // multi-step / sequenced / ambiguous: complex (bounded reasoning)
  t.expect(classifyTurn('player', 'Go to the market, pick something up, and come back before the café closes.')).toBe('complex');
  t.expect(classifyTurn('player', 'First walk to the tower, then wait for me until I arrive.')).toBe('complex');
  t.expect(classifyTurn('player', 'What should I do if the charger is occupied?')).toBe('complex');
  t.expect(classifyTurn('player', 'x'.repeat(200))).toBe('complex'); // over the length bound
  // a destination directive on top of an existing commitment conflicts: planning
  t.expect(classifyTurn('player', 'Go to the garden.', { hasCommitment: true })).toBe('complex');
  t.expect(classifyTurn('player', 'Go to the garden.', { hasCommitment: false })).toBe('simple');
});

test('profile resolution is config-driven with a safe fallback', async (t) => {
  const { resolveProfile } = await import('../scripts/ai/profiles.js');
  const { config, setConfig } = await import('../scripts/ai/config.js');
  const instant = resolveProfile('instant');
  t.expect(instant.reasoning).toBe(false);
  t.expect(instant.slim).toBe(true);
  t.expect(instant.maxTokens).toBeLessThan(resolveProfile('complex').maxTokens);
  t.expect(resolveProfile('complex').reasoning).toBe(true); // bounded reasoning stays ON
  t.expect(resolveProfile('nonsense').name).toBe(config.inference.defaultProfile);
  // runtime override works
  const prev = config.inference.profiles.instant.maxTokens;
  setConfig({ inference: { ...config.inference, profiles: { ...config.inference.profiles, instant: { ...instant, maxTokens: prev + 50 } } } });
  t.expect(resolveProfile('instant').maxTokens).toBe(prev + 50);
  setConfig({ inference: { ...config.inference, profiles: { ...config.inference.profiles, instant: { ...instant, maxTokens: prev } } } });
});

// ---- A: the request body carries the reasoning switch --------------------------

test('reasoning-off adds the chat-template switch; reasoning-on leaves the default', async (t) => {
  const { buildChatBody } = await import('../scripts/ai/llm-client.js');
  const msgs = [{ role: 'user', content: 'hi' }];
  const off = buildChatBody(msgs, { reasoning: false, maxTokens: 240 });
  t.expect(!!off.chat_template_kwargs).toBe(true);
  t.expect(off.chat_template_kwargs.enable_thinking).toBe(false);
  t.expect(off.maxTokens).toBe(240);
  const on = buildChatBody(msgs, { reasoning: true });
  t.expect(on.chat_template_kwargs === undefined).toBe(true);
  const unset = buildChatBody(msgs, {});
  t.expect(unset.chat_template_kwargs === undefined).toBe(true); // the model's default stands
});

test('a slim prompt keeps identity and schema but trims history and memory', async (t) => {
  const { buildMessages } = await import('../scripts/ai/prompt.js');
  const { getProfile } = await import('../scripts/ai/npc-profiles.js');
  const profile = getProfile('ash');
  const conversation = [];
  for (let i = 0; i < 8; i++) conversation.push({ role: i % 2 ? 'npc' : 'player', text: 'turn ' + i });
  const parts = {
    observationText: 'l1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9\nl10\nl11\nl12\nl13\nl14\nl15\nl16',
    memoryContext: 'm1\nm2\nm3\nm4\nm5',
    conversation,
    userMessage: 'hi',
    slim: true,
  };
  const slim = buildMessages(profile, parts);
  const full = buildMessages(profile, { ...parts, slim: false });
  // identity and the action schema survive; the bulk is trimmed
  t.expect(slim[0].content).toContain('You are Ash');
  t.expect(slim[0].content).toContain('Available actions');
  t.expect(slim[0].content).toContain('l14');
  t.expect(slim[0].content).not.toContain('l15');
  t.expect(full[0].content).toContain('l16');
  const slimUsers = slim.filter((m) => m.role === 'user').length;
  const fullUsers = full.filter((m) => m.role === 'user').length;
  t.expect(slimUsers).toBeLessThan(fullUsers); // shorter history in the slim profile
  t.expect(slim[slim.length - 1].content).toBe('hi');
});

// ---- B: the queue suspends nonessential work during a player conversation ------

test('while a player conversation is active, background is skipped and npc work waits', async (t) => {
  // a STANDALONE queue with a holding fake client: no game tick can interfere
  const { InferenceQueue } = await import('../scripts/ai/inference-queue.js');
  const q = new InferenceQueue({ chat: () => ({ result: new Promise(() => {}), cancel() {} }) });
  q.setClock(() => 500);

  // a queued NPC-to-NPC turn and a queued background request
  const npcReq = q.submit({ npcId: 'vireo', priority: 'npc', messages: [{ role: 'user', content: 'social turn' }] });
  const bgReq = q.submit({ npcId: 'ash', priority: 'background', messages: [{ role: 'user', content: 'think' }] });
  t.expect(q.queue.length).toBe(2);
  let bgResult = 'unsettled';
  bgReq.promise.then((v) => { bgResult = v; });

  // the player conversation starts: queued background is cancelled as obsolete
  q.setPlayerConvoActive(true);
  t.expect(q.stats.cancelled).toBeGreaterThan(0);
  t.expect(q.queue.find((r) => r.id === bgReq.id) === undefined).toBe(true);
  await t.wait(0.05); // let the resolved promise's .then run
  t.expect(bgResult).toBeNull();

  // new background submissions are suspended (skipped, never queued — no burst later)
  const deferred = q.submit({ npcId: 'ash', priority: 'background', messages: [{ role: 'user', content: 'think' }] });
  t.expect(deferred.id).toBe(0);
  t.expect(q.stats.deferred).toBeGreaterThan(0);
  t.expect(q.queue.length).toBe(1); // only the npc turn remains, waiting

  // pumping does not start non-player work while the conversation is active…
  q.pump();
  t.expect(q.activeRequest()).toBeNull();
  // …but a direct player request runs immediately (P1)
  const pl = q.submit({ npcId: 'sable', priority: 'player', messages: [{ role: 'user', content: 'talk' }] });
  q.pump();
  t.expect(q.activeRequest().priority).toBe('player');
  pl.cancel();
  t.expect(q.activeRequest()).toBeNull(); // cancelled, and the gated head does not start

  // the conversation ends: the waiting npc turn is served again, nothing bursts
  q.setPlayerConvoActive(false);
  q.pump();
  t.expect(q.activeRequest().priority).toBe('npc');
  t.expect(q.queue.length).toBe(0); // the deferred background never piled up
  t.expect(npcReq.id).not.toBe(0);
});

// ---- A+B live wiring: the budget each real request kind carries ----------------

test('greetings, casual questions and complex requests carry the right reasoning budget', MOCK, async (t) => {
  const brain = t.find('Brain');
  const dlg = t.find('Dialogue');
  const npc = t.find('NPCWest');
  // capture what the provider actually receives
  const seen = [];
  const origChat = brain.mock.chat.bind(brain.mock);
  brain.mock.chat = (messages, opts) => {
    seen.push({ reasoning: opts.reasoning, maxTokens: opts.maxTokens });
    return origChat(messages, opts);
  };

  dlg.startConversation(npc);
  await t.until(() => !npc.convo.pending && npc.convo.finalSpeech !== '', { within: 4 });
  t.expect(seen.length).toBe(1);
  t.expect(seen[0].reasoning).toBe(false); // greeting: instant profile

  npc.submitMessage('How is the weather up there?'); // casual question: instant
  await t.until(() => !npc.convo.pending && npc.convo.finalSpeech !== '', { within: 4 });
  t.expect(seen[1].reasoning).toBe(false);

  npc.submitMessage('Follow me.'); // everyday action decision: simple, reasoning off
  await t.until(() => !npc.convo.pending && npc.convo.finalSpeech !== '', { within: 4 });
  t.expect(seen[2].reasoning).toBe(false);
  t.expect(seen[2].maxTokens).toBe(320);

  npc.submitMessage('First go to the market, then meet me at the café before it closes, and bring something back.');
  await t.until(() => !npc.convo.pending && npc.convo.finalSpeech !== '', { within: 4 });
  t.expect(seen[3].reasoning).toBe(true); // complex: bounded reasoning allowed
  t.expect(seen[3].maxTokens).toBe(600);

  brain.mock.chat = origChat;
  dlg.close();
});

test('NPC-to-NPC turns use the instant profile (short, no reasoning)', MOCK, async (t) => {
  const brain = t.find('Brain');
  const q = brain.queue;
  brain.mock.manual = true; // hold every response: only the submission is observed
  const seen = [];
  const origSubmit = q.submit.bind(q);
  q.submit = (opts) => {
    seen.push({ priority: opts.priority, reasoning: opts.reasoning, maxTokens: opts.maxTokens });
    return origSubmit(opts);
  };
  // drive one social turn through the real code path
  const a = t.find('NPCCafe');
  const b = t.find('NPCWest');
  a._startSocialApproach(b, 'test');
  b.onSocialPartnerStart(a);
  a.social.phase = 'talking';
  a._socialTurn();
  const social = seen.filter((s) => s.priority === 'npc');
  t.expect(social.length).toBe(1);
  t.expect(social[0].reasoning).toBe(false); // instant profile
  t.expect(social[0].maxTokens).toBe(240);
  a.endSocialConversation('test done'); // also notifies b (onSocialEnd)
  t.expect(b.social.active).toBe(false);
  q.submit = origSubmit;
  brain.mock.manual = false;
});