import { test } from 'draum/test';

test('Hungarian hints require consent and preserve free conversation', async (t) => {
  const { parseHungarianDirective: parse, reconcileDirective } = await import('../scripts/ai/directives.js');
  const { validateProposal } = await import('../scripts/ai/llm-contract.js');
  for (const [phrase, type] of [
    ['Kövess engem!', 'follow_player'], ['Kérlek, gyere ide.', 'approach_player'],
    ['Légy szíves, állj meg!', 'wait'], ['Ne kövess tovább!', 'stop_following'],
  ]) {
    const hint = parse(phrase);
    t.expect(hint.type).toBe(type);
    const raw = { speech: 'Rendben.', accepted: true, intent: 'agree', actions: [] };
    const decide = (v) => reconcileDirective(hint, validateProposal(v).proposal, v);
    t.expect(decide(raw).actions[0].type).toBe(type);
    for (const refusal of [{ accepted: false }, { accepted: 'false' }, { intent: 'refuse' }, { intent: 'clarify' }]) {
      t.expect(decide({ ...raw, ...refusal, actions: [hint] }).actions.length).toBe(0);
    }
  }
  t.expect(parse('Elmennél a piacra?').target).toBe('market');
  t.expect(parse('Szeretném, hogyha követni lenge, hogy fontos dolgot akarok neked mutatni.').type).toBe('follow_player');
  t.expect(parse('Segítesz nekem, követcemgem, megmutatom!').type).toBe('follow_player');
  t.expect(parse('Nem szeretném, hogy kövess, csak kérdeztem.')).toBeNull();
  for (const text of ['Ne menj a piacra!', 'Miért követsz?', 'Kövess, aztán várj!', 'Szia!'])
    t.expect(parse(text)).toBeNull();
});

test('preemption does not start another NPC ahead of the player', async (t) => {
  const { InferenceQueue } = await import('../scripts/ai/inference-queue.js');
  const q = new InferenceQueue({ chat: () => ({ result: new Promise(() => {}), cancel() {} }) });
  q.submit({ priority: 'npc', npcId: 'first' });
  q.pump();
  q.submit({ priority: 'npc', npcId: 'second' });
  q.submit({ priority: 'player', npcId: 'direct' });
  for (let i = 0; i < 12; i++) q.submit({ priority: 'npc', npcId: 'other' + i });
  q.pump();
  t.expect(q.activeRequest().npcId).toBe('direct');
  t.expect(q.stats.dropped).toBeGreaterThan(0);
});

test('a Hungarian agreement without actions follows, then waits after close', { storage: { plasmaMockLlm: '1' } }, async (t) => {
  const npc = t.find('NPCGarden');
  const dlg = t.find('Dialogue');
  dlg.startConversation(npc);
  await t.until(() => !!npc.convo.finalSpeech, { within: 4 });
  for (const [text, mode] of [['Kövess engem!', 'follow'], ['Állj meg!', 'wait']]) {
    t.find('Brain').mock.enqueue({ speech: 'Rendben.', intent: 'agree', accepted: true, actions: [] });
    dlg.submit(text);
    await t.until(() => npc.mode === mode, { within: 4 });
  }
  dlg.close();
  await t.wait(0.2);
  t.expect(npc.mode).toBe('wait');
  t.expect(npc.memory.hasCommitment('follow')).toBe(false);
});

test('only autonomous requests use the free gateway, with one pre-delivery fallback', async (t) => {
  const { config } = await import('../scripts/ai/config.js');
  const { LlmClient } = await import('../scripts/ai/llm-client.js');
  const original = config.freeAlbEnabled;
  const client = new LlmClient();
  let requests = 0, local = 0, xhr;
  client._gatewayRequest = () => {
    requests++;
    xhr = {
      open() {}, setRequestHeader() {}, abort() { this.onabort(); },
      send(data) { this.body = JSON.parse(data); },
    };
    return xhr;
  };
  client._localTurn = () => {
    local++;
    return { result: Promise.resolve('local'), cancel() {} };
  };
  const albMessages = [{ role: 'user', content: 'city' }];
  const send = priority => client.chat([{ role: 'user', content: 'private' }], { priority, albMessages });
  try {
    config.freeAlbEnabled = true;
    t.expect(await send('player').result).toBe('local');
    t.expect(requests).toBe(0);
    const social = send('npc');
    t.expect(xhr.body.model).toBe('free-only');
    t.expect(xhr.body.messages[0].content).toBe('city');
    xhr.status = 429;
    xhr.onload();
    t.expect(await social.result).toBe('local');
    const interrupted = send('background');
    interrupted.cancel();
    t.expect(await interrupted.result.catch(e => e.cancelled)).toBe(true);
    t.expect(local).toBe(2);
  } finally {
    config.freeAlbEnabled = original;
  }
});


test('autonomous charging chooses only a routeable known post and rests if none can be reached', async (t) => {
  const { decideActivity } = await import('../scripts/ai/utility.js');
  const { getProfile } = await import('../scripts/ai/npc-profiles.js');
  const profile = getProfile('sable');
  const needs = { energy: 0.1, stress: 0.1, social: 0.1, curiosity: 0.1 };
  const ctx = { knownPlaces: ['charger_west', 'charger_east'], reachableChargers: ['charger_east'] };
  const reachable = decideActivity(profile, needs, { x: 0, y: 0.8, z: 0 }, ctx);
  t.expect(reachable.activity).toBe('charge');
  t.expect(reachable.target).toBe('charger_east');
  const none = decideActivity(profile, needs, { x: 0, y: 0.8, z: 0 },
    { ...ctx, reachableChargers: [] });
  t.expect(none.activity).toBe('rest');
  t.expect(['charger_west', 'charger_east'].includes(none.target)).toBe(false);
});

test('English requests respect consent and leave questions alone', async (t) => {
  const { parseEnglishDirective: parse, reconcileDirective } = await import('../scripts/ai/directives.js');
  t.expect(parse('Stop right now.').type).toBe('wait');
  t.expect(parse('Please come here.').type).toBe('approach_player');
  t.expect(parse('Why did you follow me?')).toBeNull();
  t.expect(parse("Don't go to the garden.")).toBeNull();
  const hint = parse('Could you please follow me?');
  const reply = { intent: 'agree', accepted: true, actions: [] };
  t.expect(reconcileDirective(hint, reply, reply).actions[0].type).toBe('follow_player');
  t.expect(reconcileDirective(hint, reply, { accepted: false }).actions.length).toBe(0);
});

test('the shared walk requires both characters on the ground at each stop', async (t) => {
  const { reachedTogether, getLocation, WALK_STOPS } = await import('../scripts/ai/locations.js');
  for (const id of WALK_STOPS) {
    const [x, y, z] = getLocation(id).pos;
    const player = { x, y, z };
    t.expect(reachedTogether(id, player, { x: x + 2, y, z })).toBe(true);
    t.expect(reachedTogether(id, player, { x, y: y + 4, z })).toBe(false);
    t.expect(reachedTogether(id, { x: x + 8, y, z }, player)).toBe(false);
  }
});
