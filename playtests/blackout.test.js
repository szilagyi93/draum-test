import { test } from 'draum/test';

test('Blackout: reach beacon, recruit allies, hack both relays and return memories', async t => {
  const mission = t.find('Blackout');
  const player = t.find('Player');
  t.hold('forward');
  await t.until(() => player.position.x >= 6.5, {within: 3});
  t.release('forward');
  await t.wait(.2);
  t.press('linkRelay');
  await t.wait(.2);
  t.expect(mission.step).toBe(1);
  mission.intel('ash','KOBALT');
  t.expect(mission.codes.size).toBe(0);
  mission.intel('marlow','A kód KOBALT.');
  mission.intel('sable','prizma');
  t.expect(mission.codes.size).toBe(2);
  for (const [x,z] of [[23,-2],[-23,2]]) {
    player.position.set(x,1,z);
    await t.wait(.3);
    t.hold('linkRelay');
    await t.wait(1.8);
    t.release('linkRelay');
  }
  t.expect(mission.step).toBe(3);
  player.position.set(0,1,0);
  await t.wait(.3);
  t.press('linkRelay');
  await t.wait(.1);
  t.expect(mission.result.includes('hazatértek')).toBe(true);
});
