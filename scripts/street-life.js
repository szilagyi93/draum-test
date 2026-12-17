import { avenues, venues } from './district.js';

const names = ['Ada', 'Ren', 'Kira', 'Sol', 'Zed', 'Min', 'Lio', 'Ivo', 'Kai', 'Noa', 'Uma', 'Pax', 'Lex', 'Bo', 'Yuri', 'Mira'];
const jobs = ['futár', 'zenész', 'pilóta', 'szerelő', 'riporter', 'orvos', 'archivista', 'éjszakás'];
const rumours = [
  'Az északi sugárúton még veszik a régi rádiókat. A KOI FM néha holnapi híreket ad.',
  'A sikátorokban nincs térfigyelő. Aki mégis integet, az tud valamit.',
  'A déli körúton keresd a NOIR feliratot. A pultos több titkot őriz, mint a rendőrség.',
  'A Helix kapujánál a piros csíkok között állj meg, ha van hozzá kódod.',
  'Vireo a kávézóban egyszer egy egész műszakot kihúzott egyetlen cellával.',
  'Ha valaki a saját hangodon szól utánad a piacon, ne fordulj meg.',
  'A torony mellett lépcső visz a tetőre. Onnan még látni a régi várost.',
  'A felső sávban taxik járnak. Nekünk maradt az éjszakai séta.',
];

export function population() {
  const people = [];
  function add(x, z, shop) {
    const id = people.length;
    const job = jobs[Math.floor(id / names.length) % jobs.length];
    people.push({ id, x, z, y: Math.abs(z) < 7.5 ? 0.15 : 0, dir: 1, step: 0, pause: 0,
      name: shop ? shop.name : names[id % names.length] + ' · ' + job,
      line: shop ? shop.line : rumours[(id * 5 + Math.floor(id / 16)) % rumours.length] });
  }
  for (const z of [-71, -55, -40, -32, -4.92, 4.92, 32, 40, 55, 71]) {
    const count = Math.abs(z) < 6 ? 16 : 12;
    for (let i = 0; i < count; i++) {
      add(-69 + (i + 0.5) * 138 / count, z);
      const person = people[people.length - 1];
      person.speed = 0.85 + (person.id * 13 % 11) * 0.08;
      person.dir = i % 2 ? 1 : -1;
      person.pathZ = z;
    }
  }
  for (const shop of venues) add(shop.x, shop.z - 3.65 * shop.front, shop);
  return people;
}

export function traffic() {
  const cars = [];
  for (const road of avenues) {
    for (const dir of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        cars.push({ x: -65 + i * 26 + (dir === 1 ? 0 : 7), z: road + dir * 2.25, dir,
          speed: 0, cruise: road === 0 ? 6 : 8, braking: false });
      }
    }
  }
  return cars;
}

export function advance(people, cars, dt, obstacles) {
  for (const p of people) {
    if (!p.speed) continue;
    if (p.pause > 0) {
      p.pause -= dt;
      continue;
    }
    p.x += p.speed * p.dir * dt;
    p.step += p.speed * dt * 5;
    if (Math.abs(p.x) >= 71) {
      p.x = Math.sign(p.x) * 71;
      p.dir *= -1;
      p.pause = 1 + p.id % 4;
    }
    p.z = p.pathZ + p.dir * (Math.abs(p.pathZ) < 6 ? 0.22 : 0.42);
  }
  // Compute clearances before moving any car, so a queue reacts as one lane.
  for (const car of cars) {
    let room = 20;
    for (const other of cars) {
      if (other === car || other.z !== car.z) continue;
      const gap = ((other.x - car.x) * car.dir + 156) % 156;
      room = Math.min(room, gap - 5);
    }
    for (const p of obstacles) {
      if (p.y > 2.2 || Math.abs(p.z - car.z) > 1.45) continue;
      const gap = (p.x - car.x) * car.dir;
      if (gap > 0) room = Math.min(room, gap - 3.2);
    }
    car.braking = room < car.cruise;
    car.speed = Math.max(0, Math.min(car.cruise, car.speed + dt * 3, room * 1.5));
  }
  for (const car of cars) {
    car.x += car.dir * car.speed * dt;
    if (Math.abs(car.x) > 78) car.x -= Math.sign(car.x) * 156;
  }
}
