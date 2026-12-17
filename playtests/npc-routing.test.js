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
