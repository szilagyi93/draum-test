import { Input, Node3D } from 'draum';
import * as THREE from 'three';
import { Siege, weapons } from './siege.js';

const cyan = '#49faff', red = '#ff2858', gold = '#ffb536';
const sounds = { pulse: 'pulseShot', heavy: 'heavyShot', burst: 'shatter', laser: 'hostile', wound: 'actionFail' };

// Reuse one buffer for tracers, warning glyphs, flying fragments and drone parts.
class Field {
  constructor(parent) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.7) }), 512);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.count = 0;
    this.transform = new THREE.Object3D();
    this.tint = new THREE.Color();
    parent.add(this.mesh);
  }

  put(x, y, z, w, h, d, color, angle = 0, pitch = 0) {
    if (this.count >= 512) return;
    const t = this.transform;
    t.position.set(x, y, z);
    t.rotation.set(pitch, angle, 0, 'YXZ');
    t.scale.set(w, h, d);
    t.updateMatrix();
    this.mesh.setMatrixAt(this.count, t.matrix);
    this.mesh.setColorAt(this.count++, this.tint.set(color));
  }

  beam(a, b, size, color) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    this.put(a.x + dx / 2, a.y + dy / 2, a.z + dz / 2, size, size, Math.hypot(dx, dy, dz),
      color, Math.atan2(dx, dz), -Math.atan2(dy, Math.hypot(dx, dz)));
  }

  ring(p, radius, color, phase) {
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6 + phase;
      this.put(p.x + Math.sin(a) * radius, 0.06, p.z + Math.cos(a) * radius,
        radius * 0.37, 0.05, 0.09, color, a);
    }
  }

  drawUnit(n, marked, t) {
    if (n.hp <= 0) return;
    const { x, y, z } = n;
    const boss = n.kind === 'core';
    const scale = boss ? 1.65 : 1;
    const tint = marked ? cyan : n.lock ? gold : red;
    if (n.kind === 'shield') {
      this.put(x, 0.15, z, 0.75, 0.3, 2, '#1b3d5d');
      for (let i = 0; i < 8 * n.hp / n.max; i++) {
        this.put(x, 0.42 + i * 0.25, z, 0.18, 0.12, 1.95, marked ? gold : cyan);
      }
      return;
    }
    const a = t * 1.5 + n.index;
    this.put(x, y, z, scale, scale * 0.72, scale, '#292042', a);
    this.put(x, y, z, scale * 1.05, 0.14, scale * 1.05, tint, a);
    for (let i = 0; i < 4; i++) {
      const r = a + i * Math.PI / 2;
      const px = x + Math.sin(r) * scale * 0.84, pz = z + Math.cos(r) * scale * 0.84;
      this.put(px, y, pz, 0.48 * scale, 0.31, 0.58 * scale, '#343754', r);
      this.put(px, y - 0.19, pz, 0.36 * scale, 0.09, 0.42 * scale, tint, r);
    }
    if (marked) this.ring(n, scale, cyan, t);
    if (n.lock) {
      this.beam(n, n.lock, 0.026, red);
      this.ring(n.lock, boss ? 2.35 : 1.55, red, -t * 2);
    }
  }

  finish() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.count = 0;
  }
}

export class EchoFight extends Node3D {
  ready() {
    this.game = new Siege();
    this.field = new Field(this);
    this.flare = new THREE.PointLight(0xff673a, 0, 9);
    this.add(this.flare);
    this.panel = document.getElementById('echo-hud');
    this.flash = document.getElementById('echo-flash');
    this.effects = [];
    this.hurt = 0;
    this.notice = '';
    this.noticeUntil = 0;
  }

  get engaged() {
    return this.game && ['fight', 'break', 'choice'].includes(this.game.state);
  }

  note(text, seconds) {
    this.notice = text;
    this.noticeUntil = this.tree.time + seconds;
  }

  event(e) {
    if (sounds[e.kind]) this.tree.playSound(sounds[e.kind]);
    if (e.kind === 'burst' || e.kind === 'blast') {
      this.flare.position.set(e.at.x, e.at.y + 0.6, e.at.z);
      this.flare.intensity = 65;
    }
    if (e.kind === 'wound') {
      this.hurt = 0.7;
      return;
    }
    const duration = e.from ? 0.11 : e.kind === 'spark' ? 0.18 : 0.54;
    this.effects.push({ ...e, at: { ...e.at }, from: e.from && { ...e.from }, age: 0, duration });
  }

  drawEffects(dt) {
    this.effects = this.effects.filter(e => (e.age += dt) < e.duration);
    for (const e of this.effects) {
      const { at, kind, age } = e;
      const fade = 1 - age / e.duration;
      if (e.from) {
        this.field.beam(e.from, at, (kind === 'heavy' ? 0.38 : 0.15) * fade,
          kind === 'laser' ? red : kind === 'pulse' ? cyan : gold);
      } else {
        const size = kind === 'spark' ? 0.07 : 0.25;
        if (kind === 'blast') this.field.ring(at, 5.5 * (1 - fade), gold, age);
        for (let i = 0; i < (kind === 'spark' ? 5 : 23); i++) {
          const a = i * 2.4, r = (4 + i % 7) * age;
          this.field.put(at.x + Math.sin(a) * r, at.y + age * (i % 9 - 2) - 8 * age * age,
            at.z + Math.cos(a) * r, size * fade, size * fade, size * 2 * fade,
            [gold, red, '#fff3cb'][i % 3], a + age * 9, a);
        }
      }
    }
  }

  process(dt) {
    const player = this.tree.find('Player'), cam = this.tree.find('Camera');
    if (!player || !cam) return;
    const g = this.game;
    const dialogue = this.tree.find('Dialogue');
    const paused = dialogue?.active || this.tree.find('ObservatoryUI')?.visible || this.tree.find('Megacity')?.mapOpen;
    if (this.panel) this.panel.hidden = !!paused;
    this.flare.intensity = Math.max(0, this.flare.intensity - dt * 210);
    if (paused) {
      if (this.flash) this.flash.style.opacity = '0';
      return;
    }

    const { x, y, z } = player.position;
    const p = { x, y: y + 0.35, z };
    const inside = Math.abs(x) < 28 && Math.abs(z) < 4.4 && y < 5;
    if (Input.isActionJustPressed('siege')) {
      if (this.engaged) {
        g.state = 'idle';
        this.effects = [];
        this.note('Vonal bontva. B · Újrakezdés', 3);
      } else if (!inside) this.note('VISSZHANG  /  Menj a központi főútra a Helix elé, majd nyomj B-t.', 6);
      else {
        g.start();
        // Replays keep the first decision in the district's shared history.
        g.replay = !!this.outcome;
        this.noticeUntil = 0;
        this.effects = [];
      }
    }
    if (this.engaged && !inside && g.state !== 'choice') {
      g.state = 'idle';
      this.note('Elhagytad a lezárt főutat. B · Újrakezdés a központban', 5);
    }
    if (g.state === 'choice') {
      const publish = Input.isActionJustPressed('broadcast');
      if (publish || Input.isActionJustPressed('release')) {
        const ending = g.resolve(publish);
        if (g.replay) {
          this.note('SZIMULÁCIÓ  /  ' + ending, 12);
          return;
        }
        this.outcome = ending;
        if (publish) this.tree.find('Megacity')?.broadcastEvidence();
        else this.companion = true;
        for (const npc of this.tree.getNodesInGroup('npc')) npc.memory.addObservation(this.outcome);
        this.note(this.outcome, 14);
        this.tree.playSound('actionOk');
      }
    }
    if (g.state === 'fight' || g.state === 'break') {
      if (Input.isActionJustPressed('pulse')) g.weapon = 0;
      if (Input.isActionJustPressed('heavy')) g.weapon = 1;
      g.tick(dt, p, cam.yaw, Input.isActionPressed('fire'));
      for (const e of g.events) this.event(e);
    }

    const marked = g.state === 'fight' ? g.aim(p, cam.yaw) : null;
    if (this.engaged) {
      for (const n of [...g.shields, ...g.targets]) this.field.drawUnit(n, n === marked, g.clock);
    }
    if (this.companion && !this.engaged) {
      const t = this.tree.time;
      const ox = x + 0.9 * Math.cos(cam.yaw), oz = z - 0.9 * Math.sin(cam.yaw);
      const oy = y + 0.85 + Math.sin(t * 3) * 0.11;
      this.field.put(ox, oy, oz, 0.37, 0.37, 0.37, '#30506f', t);
      this.field.put(ox, oy, oz, 0.4, 0.09, 0.4, cyan, t);
      this.field.put(ox, oy - 0.23, oz, 0.17, 0.08, 0.17, gold, t);
    }
    this.drawEffects(dt);
    this.field.finish();
    this.hurt = Math.max(0, this.hurt - dt * 2.5);
    if (this.flash) this.flash.style.opacity = String(this.hurt);
    if (this.panel) {
      const label = this.status(p, marked, dialogue?.story?.result, cam.yaw);
      if (this.panel.textContent !== label) this.panel.textContent = label;
    }
  }

  status(p, target, verdict, yaw) {
    const g = this.game;
    if (g.state === 'lost') return 'JELVESZTÉS   /   B · Próbáld újra';
    if (g.state === 'choice') return 'A feketedobozban a saját emlékeid futnak. A drónok téged másoltak.\nY · Bizonyíték adásba    X · Szabadítsd ki a másolatokat';
    if (g.state === 'break') {
      const reveal = g.wave === 1 ? 'Sable  /  Várj! Az egyik roncsból a te hangod szól.' :
        'Helix napló  /  A cellákat a járőrök emberi emlékeinek futtatására loptuk.';
      return reveal + '\n+25 pajzs   /   Következő hullám ' + Math.ceil(g.timer) + ' mp';
    }
    if (g.state !== 'fight') return this.tree.time < this.noticeUntil ? this.notice : '';
    const name = target.kind === 'shield' ? 'FEDEZÉK' : target.kind === 'core' ? 'MAG' : 'DRÓN';
    const radar = g.targets.filter(n => n.hp > 0).map(n => {
      const angle = yaw - Math.atan2(p.x - n.x, p.z - n.z);
      const arrow = ['↑','↗','→','↘','↓','↙','←','↖'][((Math.round(angle * 4 / Math.PI) % 8) + 8) % 8];
      return n.lock ? '!' + arrow : arrow;
    }).join(' ');
    const lock = radar + '   /   ' + (target.kind ? name + ' ' + target.hp + ' HP' : 'Fordulj a drónok felé');
    const intro = { clinic: 'A törölt emlékek visszajeleznek.', market: 'A mentőkonvojt követik.', helix: 'Sable kódját keresik.' };
    const message = g.clock < 4 ? intro[verdict] || 'Helix  /  Tanúk eltávolítása folyamatban.' : lock;
    return (g.replay ? 'SZIMULÁCIÓ   ' : 'VISSZHANG   ') + g.wave + '/3   •   PAJZS ' + g.hp + '   •   ' + weapons[g.weapon].name +
      '   ' + (g.locked ? 'HŰTÉS' : Math.ceil(g.heat) + '%') + '\n' + message +
      '\n1 / 2 fegyver    Bal klikk / J tüzelés    B kilépés';
  }
}
