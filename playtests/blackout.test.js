import { test } from 'draum/test';

test('blackout requires two different witnesses, a physical scan and a single final decision', async (t) => {
  const { Blackout } = await import('../scripts/ai/blackout.js');
  const { getLocation } = await import('../scripts/ai/locations.js');
  const door = getLocation('helix_tower_entrance').pos;
  const [x, y, z] = door;
  for (const key of ['market', 'clinic', 'helix']) {
    const story = new Blackout();
    t.expect(story.scan({ x, y, z }, door)).toBe(false);
    t.expect(story.match('sable', 'Ki vitte el a cellákat?').key).toBe('sable');
    story.choose('sable', 'sable');
    t.expect(story.choose('sable', 'sable')).toBeNull();
    t.expect(story.choose('marlow', key)).toBeNull();
    story.choose('quill', 'quill');
    t.expect(story.choose('marlow', 'helix')).toBeNull();
    t.expect(story.match('marlow', 'Do not power the clinic')).toBe(undefined);
    t.expect(story.scan({ x, y: y + 6, z }, door)).toBe(false);
    t.expect(story.scan({ x: x + 7, y, z }, door)).toBe(false);
    if (key === 'helix') t.expect(story.scan({ x, y, z }, door)).toBe(true);
    t.expect(!!story.choose('marlow', key)).toBe(true);
    t.expect(story.choose('marlow', 'clinic')).toBeNull();
    t.expect(story.canScan).toBe(false);
    t.expect(!!story.choose(story.contact, 'epilogue')).toBe(true);
    t.expect(story.contact).toBeNull();
  }
});

test('the district switch changes lighting and the eyewitness remembers the verdict', { storage: { plasmaMockLlm: '1' } }, async (t) => {
  const dlg = t.find('Dialogue');
  for (const [name, line] of [['NPCGarden', 'Mi van a piacon?'], ['NPCCafe', 'Mit láttál záráskor?'], ['NPCEast', 'Áramot a klinikának']]) {
    dlg.startConversation(t.find(name));
    dlg.submit(line);
    dlg.close();
  }
  await t.wait(0.3);
  t.expect(t.find('MarketGlow').energy).toBe(0);
  t.expect(t.find('SignLightMarket').energy).toBe(0);
  t.expect(t.find('NPCGarden').memory.toContext().includes('A műtők működnek')).toBe(true);
  t.expect(dlg.story.contact).toBe('ash');
});
