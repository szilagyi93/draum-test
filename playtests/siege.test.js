import { test } from 'draum/test';

test('cover intercepts both sides until shattered, then the line of fire opens', async t => {
  const { Siege } = await import('../scripts/siege.js');
  const g = new Siege();
  g.start();
  const p = { x: 0, y: 1, z: -2 };
  const enemy = g.targets[0];
  enemy.z = -2;
  const cover = g.shields[1];
  t.expect(g.aim(p, -Math.PI / 2) === cover).toBe(true);
  enemy.lock = { ...p };
  enemy.delay = 0;
  g.tick(1 / 60, p, 0, false);
  t.expect(g.hp).toBe(100);
  t.expect(cover.hp).toBe(50);
  g.weapon = 1;
  g.tick(1 / 60, p, -Math.PI / 2, true);
  t.expect(cover.hp).toBe(0);
  t.expect(g.aim(p, -Math.PI / 2) === enemy).toBe(true);
});

test('loss, restart, dodge and both endings of Echo', async t => {
  const { Siege } = await import('../scripts/siege.js');
  const g = new Siege();
  g.start();
  for (let i = 0; i < 1800; i++) g.tick(1 / 60, { x: 0, y: 1, z: 0 }, 0, false);
  t.expect(g.state).toBe('lost');
  const endings = [];
  for (const publish of [true, false]) {
    g.start();
    t.expect(g.hp).toBe(100);
    t.expect(g.shields.every(s => s.hp === s.max)).toBe(true);
    g.weapon = publish ? 0 : 1;
    for (let i = 0; i < 3600 && g.state !== 'choice'; i++) {
      const p = { x: 0, y: 1, z: Math.sin(i / 24) * 3.9 };
      const target = g.targets.find(n => n.hp > 0);
      const yaw = target ? Math.atan2(-target.x, p.z - target.z) : 0;
      g.tick(1 / 60, p, yaw, true);
    }
    t.expect(g.state).toBe('choice');
    endings.push(g.resolve(publish));
    t.expect(g.resolve(!publish)).toBeNull();
  }
  t.expect(endings[0] !== endings[1]).toBe(true);
});
