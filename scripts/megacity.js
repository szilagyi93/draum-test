import { Input, Node3D } from 'draum';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rectTexture, mulberry } from '../assets/cyberkit.js';
import { blocks, walls, avenues, venues } from './district.js';
import { population, traffic, advance } from './street-life.js';

const neon = ['#ff4282', '#25edff', '#ffd157', '#ae77ff', '#55ffc3', '#ff6947'];
const metal = ['#35405b', '#25354d', '#503651', '#283149', '#294756'];
const signs = ['NIGHT BUS', 'NOVA', 'FREQ 09', 'KERNEL', 'NEXUS', 'SLEEP', 'DATA', 'ION'];

// One instanced draw per material. Reuse transforms and the GPU buffers every tick.
class Boxes {
  constructor(parent, capacity, material) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), material, capacity);
    this.mesh.frustumCulled = false;
    this.matrix = new THREE.Matrix4();
    this.color = new THREE.Color();
    this.count = 0;
    parent.add(this.mesh);
  }

  put(x, y, z, w, h, d, color) {
    this.matrix.makeScale(w, h, d).setPosition(x, y, z);
    this.mesh.setMatrixAt(this.count, this.matrix);
    this.mesh.setColorAt(this.count++, this.color.set(color));
  }

  flush() {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.count = 0;
  }
}

function facade() {
  const rand = mulberry(981);
  return rectTexture(256, 512, ctx => {
    ctx.fillStyle = '#090d1c';
    ctx.fillRect(0, 0, 256, 512);
    for (let y = 6; y < 512; y += 32) {
      for (let x = 4; x < 256; x += 32) {
        ctx.fillStyle = rand() < 0.62 ? '#1a2336' : rand() < 0.7 ? '#68a6cd' : '#ffc386';
        ctx.fillRect(x, y, 24, 16);
        ctx.fillStyle = '#090f23';
        ctx.fillRect(x + 15, y, 2, 16);
      }
    }
  });
}

function marquees(parent) {
  const panels = [];
  const atlas = rectTexture(2048, 2048, ctx => {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    blocks.forEach((b, i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const u = col * 512, v = row * 128;
      const accent = neon[i % neon.length];
      ctx.fillStyle = '#080e21';
      ctx.fillRect(u, v, 512, 128);
      ctx.strokeStyle = ctx.fillStyle = accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(u + 7, v + 7, 498, 114);
      ctx.font = '900 64px monospace';
      ctx.fillText(b.name || signs[(i * 3 + row) % signs.length], u + 256, v + 54, 458);
      ctx.font = 'bold 20px monospace';
      ctx.fillText(b.role || 'S E C T O R  /  ' + (i + 1), u + 256, v + 100);
      const panel = new THREE.PlaneGeometry(6.4, 1.6);
      const uv = panel.attributes.uv;
      for (let j = 0; j < uv.count; j++) {
        uv.setXY(j, (col + uv.getX(j)) / 4, 1 - (row + 1 - uv.getY(j)) / 16);
      }
      if (b.front < 0) panel.rotateY(Math.PI);
      panel.translate(b.x, 4.65, b.z + b.front * 5.12);
      panels.push(panel);
    });
  });
  const mesh = new THREE.Mesh(mergeGeometries(panels, false), new THREE.MeshBasicMaterial({ map: atlas }));
  parent.add(mesh);
  for (const part of panels) part.dispose();
  return atlas;
}

function architecture(parent) {
  const rand = mulberry(451);
  const shell = new Boxes(parent, 1024, new THREE.MeshStandardMaterial({ roughness: 0.72 }));
  const glow = new Boxes(parent, 2048, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.7, 1.7) }));
  // Soft pools under emissive strips without one dynamic light per storefront.
  const pools = new Boxes(parent, 160, new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    opacity: 0.26, map: rectTexture(96, 96, ctx => {
      const fade = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
      fade.addColorStop(0, '#fff');
      fade.addColorStop(1, '#000');
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, 96, 96);
    }),
  }));
  const windows = new Boxes(parent, 128, new THREE.MeshBasicMaterial({ map: facade() }));
  blocks.forEach((b, i) => {
    const { x, z, front } = b;
    const accent = neon[i % neon.length];
    const height = 15 + Math.floor(rand() * 27);
    for (const [dx, y, dz, w, h, d] of walls(b)) {
      shell.put(x + dx, y, z + dz * front, w, h, d, metal[i % metal.length]);
    }
    windows.put(x, height / 2 + 3, z, 12.04, height - 6, 10.04, '#d4d7ff');
    shell.put(x, height, z, 12.4, 0.45, 10.4, '#323d5a');
    shell.put(x - 2, height + 1.2, z, 5, 2.4, 5, '#354063');
    glow.put(x, height - 0.4, z, 12.2, 0.09, 10.2, accent);
    glow.put(x, 5.7, z, 12.2, 0.12, 10.2, accent);
    for (const side of [-1, 1]) {
      glow.put(x + side * 5.93, height / 2, z + 5.06 * front, 0.12, height, 0.12, accent);
      shell.put(x + side * 4.5, 3.35, z + 5.4 * front, 3, 0.25, 1.1, '#32405e');
      glow.put(x + side * 4.5, 3.2, z + 5.94 * front, 3, 0.08, 0.08, accent);
      glow.put(x + side * 6.03, 1.1, z, 0.06, 0.08, 9.7, accent);
    }
    if (i % 3 === 0) {
      shell.put(x, height + 3, z, 0.16, 6, 0.16, '#45546c');
      glow.put(x, height + 6, z, 0.23, 0.26, 0.23, '#ff325b');
    }
    const sidewalk = Math.abs(z) === 12;
    pools.put(x, sidewalk ? 0.164 : 0.012, z + front * 5.6, 11, 0.005, sidewalk ? 2 : 5, accent);
    if (!b.id) return;
    pools.put(x, 0.012, z, 10, 0.005, 9, accent);
    // Each shop has its own signal pattern above the staffed counter.
    const style = venues.indexOf(b) % 4;
    for (let k = -5; k <= 5; k++) {
      const height = style === 0 ? 1 + 0.65 * Math.cos(k * 1.7)
        : style === 1 ? 2 - Math.abs(k) * 0.32
        : style === 2 ? 0.25 + 0.27 * (k + 5) : 0.3 + 1.4 * (k % 2 === 0);
      glow.put(x + k * 0.52, 2.45, z - front * 4.65, 0.29, height, 0.08, k % 3 ? accent : '#cdfaff');
    }
    for (const side of [-1, 1]) {
      glow.put(x + side * 1.42, 1.6, z + 5.04 * front, 0.11, 3.2, 0.11, accent);
      glow.put(x + side * 1.42, 0.015, z + 2.5 * front, 0.06, 0.02, 5, accent);
      for (let j = 0; j < 5; j++) {
        const h = 0.45 + rand() * 1.3;
        const sx = x + side * 4.6, sz = z - 2.4 + j;
        shell.put(sx, 1.1 + h / 2, sz, 0.84, h, 0.7, '#182533');
        glow.put(sx - side * 0.43, 1.1 + h * 0.66, sz, 0.05, h * 0.45, 0.52, neon[(i + j) % neon.length]);
      }
    }
    glow.put(x, 1.02, z - front * 2.13, 5, 0.12, 0.04, accent);
    for (let j = -2; j <= 2; j++) {
      glow.put(x, 4.34, z + j * 1.6, 8, 0.08, 0.14, j === 0 ? '#ffffff' : accent);
    }
  });
  for (const road of avenues) {
    for (let x = -74; x < 75; x += 5) {
      glow.put(x, 0.014, road, 2.2, 0.015, 0.08, '#987040');
    }
    // Recessed express-lane portals hide the traffic loop at the solid perimeter.
    for (const side of [-1, 1]) {
      shell.put(77.6 * side, 2.45, road, 0.26, 4.9, 9.5, '#040714');
      shell.put(75.4 * side, 4.95, road, 5, 0.48, 9.5, '#28354b');
      for (let j = 0; j < 4; j++) {
        const x = (73.2 + j * 1.3) * side;
        glow.put(x, 4.68, road, 0.12, 0.08, 8.6, '#2eb7ff');
        for (const lane of [-1, 1]) glow.put(x, 2.45, road + lane * 4.28, 0.12, 4.5, 0.08, '#2eb7ff');
      }
    }
    if (!road) continue;
    for (const side of [-1, 1]) {
      glow.put(0, 0.015, road + side * 3.8, 152, 0.02, 0.09, road < 0 ? '#19bcd1' : '#dc4887');
    }
    for (const x of [-36, 36]) {
      for (let j = -3; j <= 3; j++) glow.put(x, 0.03, road + j, 2.7, 0.018, 0.34, '#687e91');
    }
  }
  shell.flush();
  glow.flush();
  windows.flush();
  pools.flush();
  return marquees(parent);
}

export class Megacity extends Node3D {
  ready() {
    this.atlas = architecture(this);
    this.people = population();
    this.cars = traffic();
    this.body = new Boxes(this, 2200, new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.24 }));
    this.trim = new Boxes(this, 960, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6) }));
    this.contact = new Boxes(this, 200, new THREE.MeshBasicMaterial({
      color: '#000000', transparent: true, opacity: 0.5, depthWrite: false,
      alphaMap: rectTexture(64, 64, ctx => {
        const fade = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
        fade.addColorStop(0, '#fff');
        fade.addColorStop(1, '#000');
        ctx.fillStyle = fade;
        ctx.fillRect(0, 0, 64, 64);
      }, false),
    }));
    this.streetText = document.getElementById('street-text');
    this.until = 0;
    this.map = document.getElementById('district-map');
    this.visits = new Set();
    this.nextMap = 0;
    this.mapOpen = false;
  }

  broadcastEvidence() {
    const ctx = this.atlas.image.getContext('2d');
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    blocks.forEach((b, i) => {
      if (b.id || i % 2) return;
      const x = (i % 4) * 512, y = Math.floor(i / 4) * 128;
      ctx.fillStyle = '#b30532';
      ctx.fillRect(x, y, 512, 128);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 56px monospace';
      ctx.fillText('HELIX // LEAK', x + 256, y + 43, 480);
      ctx.font = 'bold 25px monospace';
      ctx.fillText('LOPOTT EMLÉKEK  •  07', x + 256, y + 96);
    });
    this.atlas.needsUpdate = true;
  }

  nearby(player) {
    if (!player || player.y > 2.4) return null;
    let nearest = null, distance = 3.2;
    for (const p of this.people) {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d >= distance) continue;
      if (this.tree.physics?.raycast?.([player.x, player.y + 0.4, player.z], [p.x, p.y + 1.25, p.z], { mask: 1 })) continue;
      nearest = p;
      distance = d;
    }
    return nearest;
  }

  greet(person) {
    person.pause = 4;
    this.until = this.tree.time + 5;
    if (this.streetText) this.streetText.textContent = person.name + '   /   ' + person.line;
  }

  process(dt) {
    const player = this.tree.find('Player')?.position;
    if (!player) return;
    if (this.streetText && (this.tree.time > this.until || this.tree.find('Dialogue')?.active) && this.streetText.textContent) {
      this.streetText.textContent = '';
    }
    this.updateMap(player);
    const actors = this.tree.getNodesInGroup('npc').map(n => n.position);
    const cordon = this.tree.find('EchoFight')?.engaged;
    if (cordon) {
      for (const p of this.people) {
        if (Math.abs(p.pathZ) < 6 && Math.abs(p.x) < 33) {
          p.dir = p.x < 0 ? -1 : 1;
          p.pause = 0;
          p.x += p.dir * dt * 3.4;
        }
      }
    }
    advance(this.people, this.cars, dt, [player, ...actors]);
    const low = this.tree.find('Quality')?.level === 'low';
    for (const person of this.people) {
      const d = Math.hypot(person.x - player.x, person.z - player.z);
      if (d < (low ? 32 : 64)) this.drawPerson(person, d > 22);
    }
    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (cordon && Math.abs(car.z) < 4) continue;
      if (Math.hypot(car.x - player.x, car.z - player.z) < (low ? 42 : 75)) this.drawCar(car, i);
    }
    this.body.flush();
    this.trim.flush();
    this.contact.flush();
  }

  updateMap(player) {
    for (const shop of venues) {
      if (player.y < 3 && Math.abs(player.x - shop.x) < 5.5 && Math.abs(player.z - shop.z) < 4.5) {
        this.visits.add(shop.id);
      }
    }
    if (!this.map) return;
    if (this.tree.find('Dialogue')?.active || this.tree.find('ObservatoryUI')?.visible) this.mapOpen = false;
    else if (Input.isActionJustPressed('districtMap')) this.mapOpen = !this.mapOpen;
    const display = this.mapOpen ? 'block' : 'none';
    if (this.map.style.display !== display) this.map.style.display = display;
    if (!this.mapOpen || this.nextMap > this.tree.time) return;
    this.nextMap = this.tree.time + 0.1;
    const ctx = this.map.getContext('2d');
    ctx.fillStyle = '#04101af7';
    ctx.fillRect(0, 0, 800, 800);
    ctx.font = 'bold 19px monospace';
    ctx.fillStyle = '#81f9ed';
    ctx.textAlign = 'left';
    ctx.fillText('07   /   ÉJFÉLI MŰSZAK', 32, 38);
    ctx.textAlign = 'right';
    ctx.fillText('ÜZLETEK   ' + this.visits.size + ' / ' + venues.length, 768, 38);
    ctx.save();
    ctx.translate(400, 400);
    ctx.scale(4.5, 4.5);
    ctx.fillStyle = '#133047';
    for (const road of avenues) ctx.fillRect(-78, road - 4, 156, 8);
    for (const x of [-36, 36]) ctx.fillRect(x - 4, -78, 8, 156);
    ctx.textAlign = 'center';
    ctx.font = 'bold 3px monospace';
    const mark = (x, z, w, d, label, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x - w / 2, z - d / 2, w, d);
      if (label) {
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x, z + 1, w - 0.6);
      }
    };
    for (const b of blocks) {
      const color = this.visits.has(b.id) ? '#137d70' : '#963665';
      mark(b.x, b.z, 12, 10, b.name, b.id ? color : '#243c52');
      if (b.id) mark(b.x, b.z + b.front * 5, 3, 0.8, null, '#fff2aa');
    }
    for (const [x, z, label] of [[-16,-11,'CAFÉ'],[-2,-11,'HELIX'],[11,-11,'FAB'],[25,-11,'KLINIKA'],[-14,12,'PIAC'],[3,13,'KERT'],[18,11,'BÁR']]) {
      mark(x, z, 11, 8, label, '#395978');
    }
    for (const car of this.cars) mark(car.x, car.z, 2, 0.65, null, '#6185ac');
    for (const npc of this.tree.getNodesInGroup('npc')) mark(npc.position.x, npc.position.z, 1.7, 1.7, null, '#ffd157');
    ctx.translate(player.x, player.z);
    ctx.rotate(-(this.tree.find('Camera')?.yaw ?? 0));
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(2, 2);
    ctx.lineTo(0, 1);
    ctx.lineTo(-2, 2);
    ctx.closePath();
    ctx.fillStyle = '#61fff6';
    ctx.fill();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.font = 'bold 16px monospace';
    ctx.fillStyle = '#acdce9';
    ctx.fillText('▲ Te     ■ Főszereplők     Rózsaszín / üzlet     Zöld / bejárt     M / bezár', 400, 778);
  }

  drawPerson(p, far) {
    const { x, y, z, dir, id } = p;
    if (!far) this.contact.put(x, y + 0.012, z, 1.12, 0.004, 0.88, '#ffffff');
    const jacket = metal[id % metal.length], edge = neon[id % neon.length];
    const stride = p.pause > 0 ? 0 : Math.sin(p.step);
    const hip = y + 0.78 + Math.abs(stride) * 0.045;
    this.body.put(x, hip + 0.32, z, 0.36, 0.76, 0.51, jacket);
    this.body.put(x, hip + 0.89, z, 0.32, 0.35, 0.32, '#242337');
    this.trim.put(x, hip + 0.9, z, 0.34, 0.058, 0.34, edge);
    this.trim.put(x, hip + 0.5, z, 0.37, 0.06, 0.52, edge);
    for (const side of [-1, 1]) {
      const foot = side * stride * 0.21;
      const lift = Math.max(0, side * Math.cos(p.step)) * (p.pause > 0 || !p.speed ? 0 : 0.12);
      this.body.put(x + foot, y + 0.41 + lift, z + side * 0.14, 0.18, 0.72, 0.2, '#1b2036');
      if (far) continue;
      this.body.put(x + foot + dir * 0.045, y + 0.08 + lift, z + side * 0.14, 0.29, 0.14, 0.21, jacket);
      this.body.put(x - foot * 0.72, hip + 0.29, z + side * 0.32, 0.17, 0.62, 0.14, jacket);
    }
    if (!far && id % 3 === 0) this.body.put(x - dir * 0.26, hip + 0.3, z, 0.2, 0.53, 0.42, '#773b59');
  }

  drawCar(car, i) {
    const { x, z, dir, braking } = car;
    this.contact.put(x, 0.016, z, 5.2, 0.005, 2.8, '#ffffff');
    const paint = metal[i % metal.length], accent = neon[(i + 1) % neon.length];
    const van = i % 4 === 0;
    const y = 0.64 + Math.sin(this.tree.time * 2 + i) * 0.035;
    this.body.put(x, y, z, 3.85, 0.56, 1.68, paint);
    this.body.put(x - 0.2 * dir, y + 0.52, z, van ? 3.1 : 2.21, van ? 0.84 : 0.56, 1.47, '#101e34');
    this.body.put(x - 0.3 * dir, y + (van ? 1 : 0.83), z, van ? 2.98 : 1.99, 0.1, 1.49, paint);
    this.trim.put(x - 1.94 * dir, y, z, 0.06, braking ? 0.28 : 0.09, 1.53, '#ff173b');
    for (const side of [-1, 1]) {
      this.trim.put(x + 1.94 * dir, y, z + 0.56 * side, 0.05, 0.12, 0.42, '#bffaff');
      this.trim.put(x, y - 0.22, z + side * 0.85, 3.63, 0.08, 0.04, accent);
      for (const end of [-1, 1]) {
        this.body.put(x + end * 1.23, y - 0.17, z + side * 0.86, 0.75, 0.52, 0.24, '#0c1022');
        this.trim.put(x + end * 1.23, y - 0.29, z + side * 0.99, 0.54, 0.06, 0.04, accent);
      }
    }
  }
}
