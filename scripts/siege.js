// The combat strip is the unobstructed central carriageway. Aim assist works
// in the street plane, so the chase camera can keep its normal pitch.
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const weapons = [
  { name: 'SZIKRA', damage: 12, interval: 0.125, heat: 7, range: 32, blast: 0 },
  { name: 'MENNYDÖRGÉS', damage: 54, interval: 0.85, heat: 36, range: 23, blast: 5.5 },
];

function coverBetween(from, to, shields) {
  const d = distance(from, to);
  if (!d) return null;
  let first = null, nearest = d;
  for (const shield of shields) {
    if (shield.hp <= 0 || shield === to) continue;
    const dx = shield.x - from.x, dz = shield.z - from.z;
    const along = (dx * (to.x - from.x) + dz * (to.z - from.z)) / d;
    if (along <= 0 || along >= nearest) continue;
    if (Math.abs(dx * (to.z - from.z) - dz * (to.x - from.x)) / d <= 1) {
      nearest = along;
      first = shield;
    }
  }
  return first;
}

export class Siege {
  state = 'idle';
  targets = [];
  shields = [];
  events = [];
  weapon = 0;
  clock = 0;

  start() {
    this.state = 'fight';
    this.hp = 100;
    this.heat = 0;
    this.locked = false;
    this.cool = 0;
    this.wave = 0;
    this.clock = 0;
    this.events = [];
    this.shields = [[-7, 2], [6, -2], [13, 2], [-15, -2]].map(([x, z]) =>
      ({ x, z, y: 1.15, hp: 75, max: 75, kind: 'shield' }));
    this.nextWave();
  }

  nextWave() {
    this.wave++;
    this.state = 'fight';
    const positions = this.wave === 1 ? [12, 19, 24] : this.wave === 2 ? [-24, -18, 19, 25] : [20];
    this.targets = positions.map((x, i) => {
      const boss = this.wave === 3;
      const hp = boss ? 400 : 60;
      return { x, z: (i % 2 ? -1 : 1) * 2.8, y: boss ? 2.4 : 1.65,
        hp, max: hp, kind: boss ? 'core' : 'drone', delay: 1.3 + i * 0.56, lock: null, index: i };
    });
  }

  aim(p, yaw) {
    const forwardX = -Math.sin(yaw), forwardZ = -Math.cos(yaw);
    const range = weapons[this.weapon].range;
    let best = null, score = Infinity;
    for (const target of this.targets) {
      const d = distance(p, target);
      if (target.hp <= 0 || d > range) continue;
      const dot = ((target.x - p.x) * forwardX + (target.z - p.z) * forwardZ) / (d || 1);
      const cost = d + (1 - dot) * 16;
      if ((d < 1.6 || dot > 0.84) && cost < score) {
        best = target;
        score = cost;
      }
    }
    const end = best || { x: p.x + forwardX * range, z: p.z + forwardZ * range, y: 1.5 };
    return coverBetween(p, end, this.shields) || end;
  }

  hit(target, amount) {
    if (!(target.hp > 0)) return;
    target.hp = Math.max(0, target.hp - amount);
    this.events.push({ kind: target.hp ? 'spark' : 'burst', at: { ...target } });
    if (!target.hp) target.lock = null;
  }

  shoot(p, yaw) {
    const gun = weapons[this.weapon], end = this.aim(p, yaw);
    this.cool = gun.interval;
    this.heat = Math.min(100, this.heat + gun.heat);
    if (this.heat >= 100) this.locked = true;
    this.events.push({ kind: this.weapon ? 'heavy' : 'pulse', from: p, at: end });
    // Misses cannot damage a target beyond the street or through a building.
    if (!end.kind) return;
    this.hit(end, gun.damage);
    if (!gun.blast) return;
    this.events.push({ kind: 'blast', at: end });
    for (const other of [...this.targets, ...this.shields]) {
      if (other !== end && distance(other, end) <= gun.blast) this.hit(other, 32);
    }
  }

  tick(dt, p, yaw, fire) {
    this.events.length = 0;
    if (!['fight', 'break'].includes(this.state)) return;
    this.clock += dt;
    this.cool -= dt;
    this.heat = Math.max(0, this.heat - dt * (this.locked ? 36 : 20));
    if (this.heat <= 15) this.locked = false;
    if (this.state === 'break') {
      this.timer -= dt;
      if (this.timer <= 0) this.nextWave();
      return;
    }
    if (fire && this.cool <= 0 && !this.locked) this.shoot(p, yaw);
    for (const enemy of this.targets) {
      if (enemy.hp <= 0) continue;
      const boss = enemy.kind === 'core';
      enemy.delay -= dt;
      if (enemy.lock) {
        if (enemy.delay > 0) continue;
        const stop = coverBetween(enemy, enemy.lock, this.shields);
        this.events.push({ kind: 'laser', from: enemy, at: stop || enemy.lock });
        if (stop) this.hit(stop, boss ? 48 : 25);
        else if (distance(p, enemy.lock) < (boss ? 2.35 : 1.55) && p.y < 2.1) {
          this.hp = Math.max(0, this.hp - (boss ? 24 : 12));
          this.events.push({ kind: 'wound', at: p });
        }
        enemy.lock = null;
        enemy.delay = boss ? 0.85 : 2.4;
      } else {
        const delta = p.x - enemy.x;
        if (Math.abs(delta) > 8) enemy.x += Math.sign(delta) * dt * (boss ? 3 : 2);
        enemy.z = 3.2 * Math.sin(this.clock * (boss ? 1.5 : 0.85) + enemy.index * 2.3);
        enemy.y = (boss ? 2.5 : 1.75) + 0.25 * Math.sin(this.clock * 3 + enemy.index);
        if (enemy.delay <= 0 && distance(p, enemy) < 26) {
          enemy.lock = { x: p.x, y: 0.09, z: p.z };
          enemy.delay = boss ? 0.85 : 1.1;
        }
      }
    }
    if (this.hp <= 0) this.state = 'lost';
    else if (this.targets.every(n => !n.hp)) {
      if (this.wave === 3) this.state = 'choice';
      else {
        this.state = 'break';
        this.timer = 5;
        this.hp = Math.min(100, this.hp + 25);
      }
    }
  }

  resolve(publish) {
    if (this.state !== 'choice') return null;
    this.state = 'done';
    this.result = publish
      ? 'Adásban vagy. A Helix lopott emlékekből építette a járőröket. A város hallja a bizonyítékot. A te hangodon.'
      : 'A másolatok kiszabadultak a hálózatról. Egy üzenet maradt a helyükön. „Köszönöm, hogy visszaadtad a nevemet.”';
    return this.result;
  }
}
