// Shared by the scene colliders, the renderer and both route planners.
export const HALF = 78;
export const avenues = [-36, 0, 36];
export const columns = [-64, -48, -24, -8, 8, 24, 48, 64];

const shops = [
  ['echo', 'ECHO 88', 'Listening booths', 'Itt régi álmokat vágnak bakelitre. A B oldalt ne játszd le egyedül.'],
  ['pulse', 'PULSE', 'Implant lab', 'Olcsó szívet bárki ad. Én olyat adok, ami még felismeri, ha félsz.'],
  ['koi', 'KOI FM', 'Pirate radio', 'Ha egyszerre hallod a saját hangod két frekvencián, az egyik már a holnapi adás.'],
  ['lumen', 'LUMEN', 'Light gallery', 'Ezek a fények az utolsó napfelkeltét ismétlik, amit a torony építése előtt láttunk.'],
  ['relay', 'RELAY', 'Courier depot', 'A futárok a két külső sugárúton járnak. A belvárosi kamerák az arcodat is kiszámlázzák.'],
  ['zero', 'ZERO G', 'Orbital lounge', 'A holdjáratot kilenc éve törölték. Az utasok még mindig itt találkoznak pénteken.'],
  ['flux', 'FLUX', 'Battery exchange', 'Az éjszakás műszak dupla árat fizet egy feltöltött celláért. Valaki felvásárolta a készletet.'],
  ['prism', 'PRISM', 'Hologram studio', 'Az első másolat ingyen van. Ha túl jól sikerül, te fizetsz neki lakbért.'],
  ['byte', 'BYTE', 'Arcade', 'A bal szélső gépben egy régi pilóta emlékei futnak. Még senki nem verte meg.'],
  ['noir', 'NOIR', 'Night bar', 'Sable itt hagyta a jelvényét. Másnap mégis azzal nyitották a raktárat.'],
  ['iris', 'IRIS', 'Optics lab', 'A lila szűrőn át látni a régi utcaneveket. A város kétszer épült ugyanarra a helyre.'],
  ['hush', 'HUSH', 'Quiet room', 'Odakint minden reklám név szerint szólít. Itt öt percig senki se tudja, ki vagy.'],
];

export const blocks = [];
let index = 0;
for (const side of [-1, 1]) {
  for (const row of [12, 25, 47, 63]) {
    for (const x of columns) {
      if (row === 12 && Math.abs(x) < 40) continue;
      const front = row === 25 ? side : -side;
      const open = (row === 12 && Math.abs(x) === 48) ||
        (row === 25 && Math.abs(x) === 8) || (row === 47 && (x === -48 || x === 24));
      const [id, name, role, line] = open ? shops[index++] : [];
      blocks.push({ x, z: row * side, front, id, name, role, line });
    }
  }
}
export const venues = blocks.filter(b => b.id);

// Local boxes use +Z toward the entrance. The roof hides the tall decorative
// section, but the ground floor must still be found by the grid's sub-rays.
export function walls(b) {
  if (!b.id) return [[0, 7, 0, 12, 14, 10]];
  return [
    [0, 9.2, 0, 12, 9.6, 10],
    [0, 2.2, -4.85, 12, 4.4, 0.3],
    ...[-1, 1].flatMap(sign => [
      [5.85 * sign, 2.2, 0, 0.3, 4.4, 10],
      [3.7 * sign, 2.2, 4.85, 4.6, 4.4, 0.3],
      [4.6 * sign, 0.55, -0.5, 1.35, 1.1, 5],
    ]),
    [0, 3.8, 4.85, 2.8, 1.2, 0.3],
    [0, 0.55, -2.6, 5, 1.1, 0.9],
  ];
}

export const places = {};
export const points = {};
export const links = [];
for (const side of [-1, 1]) {
  const end = side < 0 ? 'street_w' : 'street_e2';
  const hub = 'outer_' + side;
  points[hub] = [36 * side, 0.75, 0];
  links.push([end, hub]);
  for (const z of [-36, 36]) {
    points[hub + '_' + z] = [36 * side, 0.75, z];
    links.push([hub, hub + '_' + z]);
  }
}
for (const b of venues) {
  const road = Math.abs(b.z) === 12 ? 0 : Math.sign(b.z) * 36;
  const hub = 'outer_' + Math.sign(b.x) + (road ? '_' + road : '');
  const door = b.id + '_door';
  const pos = [b.x, 0.75, b.z];
  points[b.id] = pos;
  points[door] = [b.x, 0.75, road];
  links.push([hub, door], [door, b.id]);
  places[b.id] = { name: b.name, pos, navNode: b.id, level: 0, indoor: true, accessible: true, description: b.role };
}
