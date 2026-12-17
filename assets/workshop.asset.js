// FAB-7 industrial workshop: ribbed walls, half-open roller door with a lit interior,
// pipe runs, exhaust fan and a plant-filled roof edge. Faces +Z. 12 × 9 m, 6 m tall.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, glowPanel, pipes, PANEL, PANEL_DARK, STEEL, CONCRETE } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Workshop',
  tags: ['city', 'building', 'industrial'],
  budget: { triangles: 6000, materials: 18 },
};

export const params = {
  accent: { type: 'color', default: '#ffb347' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'workshop';
  const panel = mat('#23262e', { roughness: 0.85, metalness: 0.35 });
  const dark = PANEL_DARK();
  const steel = STEEL();
  const concrete = CONCRETE();
  const glowAccent = neon(accent, 1.8);

  // shell with the roller-door opening (5 × 4.2 at the front centre)
  root.add(boxAt(4, 6, 0.3, panel, -4, 3, 4.35, 'front-west'));
  root.add(boxAt(3, 6, 0.3, panel, 4.5, 3, 4.35, 'front-east'));
  root.add(boxAt(5, 1.8, 0.3, panel, 0, 5.1, 4.35, 'front-lintel'));
  root.add(boxAt(12, 6, 0.3, panel, 0, 3, -4.35, 'back-wall'));
  root.add(boxAt(0.3, 6, 9, panel, -5.85, 3, 0, 'west-wall'));
  root.add(boxAt(0.3, 6, 9, panel, 5.85, 3, 0, 'east-wall'));
  root.add(boxAt(12, 0.3, 9, dark, 0, 5.85, 0, 'roof'));

  // vertical ribs on the side walls
  for (let i = 0; i < 7; i++) {
    const z = -3.9 + i * 1.3;
    root.add(boxAt(0.1, 6, 0.16, dark, -5.95, 3, z, 'rib'));
    root.add(boxAt(0.1, 6, 0.16, dark, 5.95, 3, z, 'rib'));
  }
  // parapet
  root.add(boxAt(12, 0.45, 0.2, panel, 0, 6.22, -4.4, 'parapet-n'));
  root.add(boxAt(12, 0.45, 0.2, panel, 0, 6.22, 4.4, 'parapet-s'));
  root.add(boxAt(0.2, 0.45, 9, panel, -5.9, 6.22, 0, 'parapet-w'));
  root.add(boxAt(0.2, 0.45, 9, panel, 5.9, 6.22, 0, 'parapet-e'));

  // half-raised roller door + hazard stripe
  root.add(boxAt(5, 1.0, 0.12, mat('#31363f', { roughness: 0.5, metalness: 0.6 }), 0, 4.5, 4.56, 'roller-door'));
  for (let i = 0; i < 3; i++) root.add(boxAt(5, 0.06, 0.02, dark, 0, 4.2 + i * 0.3, 4.63, 'door-rib'));
  root.add(boxAt(5.2, 0.12, 0.1, glowAccent, 0, 3.98, 4.45, 'door-hazard'));
  // door frame neon
  root.add(boxAt(0.08, 4.2, 0.08, glowAccent, -2.54, 2.1, 4.5, 'door-neon-l'));
  root.add(boxAt(0.08, 4.2, 0.08, glowAccent, 2.54, 2.1, 4.5, 'door-neon-r'));

  // interior seen through the door: floor, bench, hanging lamps
  root.add(boxAt(11.4, 0.06, 8.4, concrete, 0, 0.03, 0, 'floor'));
  root.add(boxAt(3, 0.9, 0.9, mat('#2e3138', { roughness: 0.6, metalness: 0.4 }), -2.5, 0.45, -1.5, 'workbench'));
  root.add(boxAt(3.1, 0.06, 1.0, glowAccent, -2.5, 0.93, -1.5, 'bench-top'));
  root.add(boxAt(1.6, 1.2, 0.6, dark, 3.5, 0.6, -2.5, 'toolrack'));
  for (const lx of [-2, 1.5]) {
    const lamp = glowPanel(1.6, 0.25, '#ffd9a0', 1.5, 'hang-lamp');
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx, 4.6, 0.5);
    root.add(lamp);
    root.add(boxAt(0.03, 1.2, 0.03, steel, lx, 5.3, 0.5, 'lamp-wire'));
  }
  // spark glow on the bench
  root.add(boxAt(0.25, 0.25, 0.25, neon('#7adfff', 3), -2.5, 1.1, -1.5, 'spark'));

  // interior back-wall glow and front wall lamps
  const backGlow = glowPanel(6, 2.2, '#ffb347', 0.85, 'back-glow');
  backGlow.position.set(0, 2.6, -4.15);
  root.add(backGlow);
  for (const lx of [-4, 4]) {
    const lamp = glowPanel(0.5, 0.16, '#ffd9a0', 1.6, 'wall-lamp');
    lamp.position.set(lx, 3.6, 4.52);
    root.add(lamp);
  }
  root.add(boxAt(11.6, 0.1, 0.1, steel, 0, 5.5, 4.55, 'conduit'));

  // exterior pipes and fan
  root.add(pipes(5.4, 5.95, 0.2, -3.0, 0.09, 'east-pipes'));
  const fan = cylAt(0.85, 0.85, 0.25, dark, -3.6, 3.2, 4.56, 'fan', 20);
  fan.rotation.x = Math.PI / 2;
  root.add(fan);
  const fanRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.05, 8, 24), glowAccent);
  fanRing.name = 'fan-ring';
  fanRing.position.set(-3.6, 3.2, 4.66);
  root.add(fanRing);

  // sign
  const fab = sign('FAB-7', { w: 2.2, h: 0.9, color: accent, name: 'main-sign' });
  fab.position.set(-4, 4.9, 4.56);
  root.add(fab);
  const vert = sign('WORKSHOP', { w: 0.6, h: 2.6, color: '#ff5e3a', vertical: true, name: 'vert-sign' });
  vert.position.set(4.5, 3.4, 4.56);
  root.add(vert);

  // roof: chimney with neon rim, vents
  root.add(cylAt(0.45, 0.5, 1.6, mat('#2e3138', { roughness: 0.6, metalness: 0.5 }), 3.5, 6.8, -2.5, 'chimney', 14));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.05, 8, 20), neon('#ff5e3a', 2));
  rim.name = 'chimney-rim';
  rim.rotation.x = Math.PI / 2;
  rim.position.set(3.5, 7.6, -2.5);
  root.add(rim);
  root.add(boxAt(1.2, 0.5, 1.2, dark, -3.5, 6.25, 2.5, 'vent'));
  root.add(boxAt(1.24, 0.06, 1.24, glowAccent, -3.5, 6.53, 2.5, 'vent-glow'));
  return root;
}