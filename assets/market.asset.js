// Neon marketplace: a covered stall hall. Canopy on columns, stalls with awnings and
// hanging signs, string lights, shuttered back wall. Faces +Z. 14 × 10 m, 5 m tall.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, glowPanel, windowBand, PANEL_DARK, STEEL, CONCRETE, mulberry } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Neon marketplace',
  tags: ['city', 'building', 'market'],
  budget: { triangles: 7000, materials: 40 },
};

export const params = {
  accent: { type: 'color', default: '#ff4fd8' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'market';
  const dark = PANEL_DARK();
  const steel = STEEL();
  const concrete = CONCRETE();
  const r = mulberry(41);

  // canopy, fascia and back wall
  root.add(boxAt(14, 0.35, 10, mat('#2a2130', { roughness: 0.7, metalness: 0.4 }), 0, 4.85, 0, 'canopy'));
  root.add(boxAt(14, 0.7, 0.15, dark, 0, 4.55, 5.0, 'fascia'));
  const mast = sign('NEON MARKET', { w: 6.5, h: 1.0, color: accent, name: 'main-sign' });
  mast.position.set(0, 4.55, 5.1);
  root.add(mast);
  root.add(boxAt(14, 5, 0.3, mat('#241d2a', { roughness: 0.85 }), 0, 2.5, -4.85, 'back-wall'));
  const shutters = windowBand(13, 3.2, { cols: 8, rows: 3, lit: 0.3, seed: 31, warm: '#ff4fd8', cool: '#ffb347' });
  shutters.position.set(0, 2.2, -4.68);
  root.add(shutters);

  // columns
  for (const [x, z] of [[-6.5, -4.5], [0, -4.5], [6.5, -4.5], [-6.5, 4.5], [6.5, 4.5]]) {
    root.add(boxAt(0.35, 4.7, 0.35, steel, x, 2.35, z, 'column'));
    root.add(boxAt(0.42, 0.1, 0.42, dark, x, 4.6, z, 'column-cap'));
  }
  // side low walls
  root.add(boxAt(0.3, 1.1, 10, concrete, -6.85, 0.55, 0, 'side-wall-w'));
  root.add(boxAt(0.3, 1.1, 10, concrete, 6.85, 0.55, 0, 'side-wall-e'));
  // floor
  root.add(boxAt(13.6, 0.06, 9.6, concrete, 0, 0.03, 0, 'floor'));

  // stalls: counter, awning, goods, hanging sign
  const awningColors = ['#ff4fd8', '#ffb347', '#19d3ff', '#54ff9e', '#b04fff', '#ff5e3a'];
  const awnNeon = awningColors.map((c) => neon(c, 1.8));
  const goodsNeon = awningColors.map((c) => neon(c, 1.4));
  const counterMat = mat('#2e2438', { roughness: 0.65 });
  const stallSpots = [
    [-4.5, -3.5, 0], [-1.5, -3.5, 0], [1.5, -3.5, 0], [4.5, -3.5, 0],
    [-5.5, 0.5, Math.PI / 2], [5.5, 0.5, -Math.PI / 2],
  ];
  stallSpots.forEach(([sx, sz, ry], i) => {
    const g = new THREE.Group();
    g.name = 'stall';
    g.position.set(sx, 0, sz);
    g.rotation.y = ry;
    g.add(boxAt(2.4, 1.05, 0.9, counterMat, 0, 0.52, 0, 'counter'));
    g.add(boxAt(2.5, 0.06, 1.0, dark, 0, 1.08, 0, 'counter-top'));
    const awn = boxAt(2.6, 0.08, 1.4, mat(awningColors[i % 6], { roughness: 0.7 }), 0, 2.35, 0.35, 'awning');
    awn.rotation.x = 0.3;
    g.add(awn);
    g.add(boxAt(2.6, 0.05, 0.05, awnNeon[i % 6], 0, 2.16, 1.0, 'awning-neon'));
    for (const px of [-1.2, 1.2]) g.add(boxAt(0.05, 1.3, 0.05, steel, px, 1.7, 0.95, 'awning-post'));
    // goods on the counter
    for (let k = 0; k < 3; k++) {
      g.add(boxAt(0.22, 0.22, 0.22, goodsNeon[(i + k + 1) % 6], -0.7 + k * 0.7, 1.22, 0, 'goods'));
    }
    const tag = sign(['SYNTH', 'CHIPS', 'CELLS', 'OPTICS', 'DRONES', 'SPICE'][i % 6], { w: 1.2, h: 0.4, color: awningColors[(i + 2) % 6], name: 'stall-sign' });
    tag.position.set(0, 2.75, 0.4);
    g.add(tag);
    root.add(g);
  });

  // side wall corner strips and roof vents
  for (const [x, z] of [[-6.95, 4.9], [6.95, 4.9], [-6.95, -4.9], [6.95, -4.9]]) {
    root.add(boxAt(0.1, 4.6, 0.1, neon(accent, 1.5), x, 2.3, z, 'corner-strip'));
  }
  root.add(boxAt(1.4, 0.6, 1.4, dark, -4, 5.3, -2, 'roof-vent'));
  root.add(boxAt(1.44, 0.06, 1.44, neon(accent, 1.4), -4, 5.63, -2, 'roof-vent-neon'));
  root.add(boxAt(1.0, 0.5, 1.0, dark, 4.5, 5.25, 2.5, 'roof-vent2'));

  // string lights under the canopy front edge
  const bulbMat = neon('#ffd9a0', 2.2);
  const bulbGeo = new THREE.SphereGeometry(0.05, 8, 6);
  for (let i = 0; i < 11; i++) {
    const b = new THREE.Mesh(bulbGeo, bulbMat);
    b.name = 'bulb';
    b.position.set(-6 + i * 1.2, 4.25 - (i % 2) * 0.12, 4.6);
    root.add(b);
  }
  // under-canopy glow strip
  root.add(boxAt(13.6, 0.06, 0.06, neon(accent, 1.6), 0, 4.62, 4.9, 'canopy-neon'));
  return root;
}