// Ramyan noodle bar: single storey, serving window with counter, lanterns inside,
// big amber sign and a vertical open sign. Faces +Z. 8 × 7 m, 4.5 m tall.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, glowPanel, PANEL, PANEL_DARK, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Noodle bar',
  tags: ['city', 'building', 'food'],
  budget: { triangles: 4000, materials: 12 },
};

export const params = {
  accent: { type: 'color', default: '#ffb347' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'noodlebar';
  const panel = mat('#2b2126', { roughness: 0.8 });
  const dark = PANEL_DARK();
  const steel = STEEL();

  // shell with the serving window (4 × 1.7 at y 0.9..2.6)
  root.add(boxAt(2, 4.5, 0.3, panel, -3, 2.25, 3.35, 'front-west'));
  root.add(boxAt(2, 4.5, 0.3, panel, 3, 2.25, 3.35, 'front-east'));
  root.add(boxAt(4, 0.9, 0.3, panel, 0, 0.45, 3.35, 'front-sill'));
  root.add(boxAt(4, 1.9, 0.3, panel, 0, 3.55, 3.35, 'front-header'));
  root.add(boxAt(8, 4.5, 0.3, panel, 0, 2.25, -3.35, 'back-wall'));
  root.add(boxAt(0.3, 4.5, 7, panel, -3.85, 2.25, 0, 'west-wall'));
  root.add(boxAt(0.3, 4.5, 7, panel, 3.85, 2.25, 0, 'east-wall'));
  root.add(boxAt(8, 0.3, 7, dark, 0, 4.35, 0, 'roof'));

  // parapet
  root.add(boxAt(8, 0.4, 0.15, panel, 0, 4.7, -3.42, 'parapet-n'));
  root.add(boxAt(8, 0.4, 0.15, panel, 0, 4.7, 3.42, 'parapet-s'));
  root.add(boxAt(0.15, 0.4, 7, panel, -3.92, 4.7, 0, 'parapet-w'));
  root.add(boxAt(0.15, 0.4, 7, panel, 3.92, 4.7, 0, 'parapet-e'));

  // serving counter and window frame
  root.add(boxAt(4.2, 0.12, 0.6, mat('#3a2a1a', { roughness: 0.6 }), 0, 0.96, 3.4, 'counter'));
  root.add(boxAt(4.2, 0.05, 0.05, neon(accent, 1.8), 0, 0.88, 3.68, 'counter-neon'));
  root.add(boxAt(4.1, 0.08, 0.08, neon(accent, 1.6), 0, 2.64, 3.5, 'window-top'));

  // interior: back counter, lanterns, menu
  root.add(boxAt(3.2, 1.0, 0.6, mat('#33241c', { roughness: 0.7 }), 0, 0.5, -2.6, 'inner-counter'));
  const lantern = mat('#3a0d0d', { emissive: '#ff5e3a', emissiveIntensity: 2.0 });
  for (const [lx, ly, lz] of [[-1.1, 2.5, 1.2], [0, 2.65, 1.4], [1.1, 2.5, 1.2]]) {
    root.add(cylAt(0.02, 0.02, 4.3 - ly, steel, lx, (4.3 + ly) / 2, lz, 'lantern-wire', 6));
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lantern);
    l.name = 'lantern';
    l.position.set(lx, ly, lz);
    l.scale.y = 1.25;
    root.add(l);
  }
  const menu = sign('RAMYAN · 9 · 12 · 15', { w: 2.6, h: 0.55, color: '#7adfff', name: 'menu' });
  menu.position.set(0, 2.9, -3.15);
  root.add(menu);

  const innerGlow = glowPanel(3.4, 1.4, '#ff8a5e', 0.7, 'inner-glow');
  innerGlow.position.set(0, 2.0, -3.15);
  root.add(innerGlow);
  // side details: pipe and wall lantern
  root.add(boxAt(0.12, 4.2, 0.12, steel, -4.05, 2.1, -2.0, 'side-pipe'));
  const wl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), lantern);
  wl.name = 'wall-lantern';
  wl.position.set(-4.0, 2.6, 1.5);
  root.add(wl);

  // signs
  const main = sign('RAMYAN', { w: 3.4, h: 0.9, color: accent, name: 'main-sign' });
  main.position.set(0, 3.55, 3.56);
  root.add(main);
  const vert = sign('OPEN 24H', { w: 0.55, h: 2.4, color: '#ff5e3a', vertical: true, name: 'vert-sign' });
  vert.position.set(3.1, 2.5, 3.52);
  root.add(vert);

  // roof: extractor fan and a duct
  root.add(cylAt(0.35, 0.35, 0.5, dark, -2, 4.75, -1.5, 'extractor', 12));
  root.add(cylAt(0.16, 0.16, 1.1, steel, 2.2, 5.0, 1.0, 'duct', 10));
  root.add(boxAt(0.5, 0.5, 0.5, dark, 2.2, 5.6, 1.0, 'duct-cap'));
  return root;
}