// Helix residential tower: setback upper block with a terrace ring, balconies,
// corner neon, window bands and a roof garden. Faces +Z. 9 × 9 m, 12.6 m tall.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, glowPanel, windowBand, pipes, PANEL, PANEL_DARK, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Helix tower',
  tags: ['city', 'building', 'residential'],
  budget: { triangles: 7000, materials: 32 },
};

export const params = {
  accent: { type: 'color', default: '#7a5cff' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'tower';
  const panel = PANEL();
  const dark = PANEL_DARK();
  const steel = STEEL();
  const glowAccent = neon(accent, 2.0);

  // lower block and set-back upper block
  root.add(boxAt(9, 6.3, 9, panel, 0, 3.15, 0, 'lower'));
  root.add(boxAt(7.2, 6.3, 7.2, panel, 0, 9.45, 0, 'upper'));
  root.add(boxAt(9.3, 0.25, 9.3, dark, 0, 6.3, 0, 'terrace-slab'));
  root.add(boxAt(7.5, 0.3, 7.5, dark, 0, 12.45, 0, 'roof'));

  // terrace parapet around the setback
  for (const [w, d, x, z] of [[9.3, 0.15, 0, 4.58], [9.3, 0.15, 0, -4.58], [0.15, 9.3, 4.58, 0], [0.15, 9.3, -4.58, 0]]) {
    root.add(boxAt(w, 0.6, d, dark, x, 6.7, z, 'terrace-parapet'));
  }
  // roof parapet
  for (const [w, d, x, z] of [[7.5, 0.15, 0, 3.68], [7.5, 0.15, 0, -3.68], [0.15, 7.5, 3.68, 0], [0.15, 7.5, -3.68, 0]]) {
    root.add(boxAt(w, 0.5, d, dark, x, 12.85, z, 'roof-parapet'));
  }

  // window bands
  const bands = [
    [8.6, 4.4, 0, 3.2, 4.56, 0, 21],
    [6.8, 4.4, 0, 9.4, 3.66, 0, 22],
    [8.6, 4.4, -4.56, 3.2, 0, -Math.PI / 2, 23],
    [8.6, 4.4, 4.56, 3.2, 0, Math.PI / 2, 24],
    [6.8, 4.4, -3.66, 9.4, 0, -Math.PI / 2, 25],
    [6.8, 4.4, 3.66, 9.4, 0, Math.PI / 2, 26],
    [8.6, 4.4, 0, 3.2, -4.56, Math.PI, 27],
  ];
  for (const [w, h, x, y, z, ry, seed] of bands) {
    const b = windowBand(w, h, { cols: Math.round(w / 1.4), rows: 4, lit: 0.42, seed });
    b.position.set(x, y, z);
    b.rotation.y = ry;
    root.add(b);
  }

  // corner neon strips, full height
  for (const [x, z] of [[-4.5, -4.5], [4.5, -4.5], [-4.5, 4.5], [4.5, 4.5]]) {
    root.add(boxAt(0.12, 12.6, 0.12, glowAccent, x, 6.3, z, 'corner-neon'));
  }
  // base trim
  root.add(boxAt(9.2, 0.1, 0.1, glowAccent, 0, 0.35, 4.55, 'base-neon'));

  // balconies on the upper front
  for (const bx of [-2, 2]) {
    root.add(boxAt(2.2, 0.12, 1.1, dark, bx, 7.9, 4.1, 'balcony'));
    root.add(boxAt(2.2, 0.5, 0.06, steel, bx, 8.2, 4.62, 'balcony-rail'));
    root.add(boxAt(2.2, 0.05, 0.05, neon('#ff4fd8', 1.6), bx, 7.82, 4.62, 'balcony-glow'));
  }

  // entrance: warm door glow, canopy, signs
  root.add(boxAt(2.4, 2.8, 0.08, mat('#241505', { emissive: '#ffb347', emissiveIntensity: 1.4 }), 0, 1.4, 4.54, 'door-glow'));
  root.add(boxAt(3.4, 0.15, 1.4, dark, 0, 3.2, 5.1, 'canopy'));
  const helix = sign('HELIX TOWERS', { w: 4.2, h: 0.8, color: accent, name: 'main-sign' });
  helix.position.set(0, 3.95, 4.6);
  root.add(helix);
  const vert = sign('RESIDENTS', { w: 0.66, h: 3.0, color: '#ff4fd8', vertical: true, name: 'vert-sign' });
  vert.position.set(3.0, 9.6, 3.72);
  root.add(vert);

  // roof garden: planters, pergola, path lights, antenna
  for (const [px, pz] of [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.4], [2.6, 2.4]]) {
    root.add(boxAt(1.4, 0.5, 1.0, mat('#262a33', { roughness: 0.9 }), px, 12.85, pz, 'roof-planter'));
    root.add(boxAt(1.2, 0.06, 0.8, mat('#0e3a2e', { roughness: 0.6, emissive: '#2affc0', emissiveIntensity: 0.5 }), px, 13.13, pz, 'roof-green'));
  }
  for (let i = 0; i < 3; i++) root.add(boxAt(0.12, 0.12, 3.4, steel, -0.6 + i * 0.6, 14.25, 0, 'pergola'));
  for (const px of [-0.6, 0.6]) root.add(boxAt(0.1, 1.8, 0.1, steel, px, 13.35, 1.7, 'pergola-post'));
  for (let i = 0; i < 4; i++) root.add(boxAt(0.12, 0.04, 0.12, neon('#7adfff', 2), 0, 12.63, -1.2 + i * 0.9, 'path-light'));
  root.add(cylAt(0.04, 0.06, 3.0, steel, -3.2, 14.15, -3.2, 'antenna', 6));
  root.add(boxAt(0.12, 0.12, 0.12, neon('#ff5e3a', 2.5), -3.2, 15.7, -3.2, 'antenna-light'));
  root.add(pipes(4.0, 3.4, 12.6, -3.4, 0.07, 'roof-pipes'));
  return root;
}