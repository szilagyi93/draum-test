// Greenleaf clinic: calm white-grey block, green cross, recessed entrance with canopy,
// roof helipad. Faces +Z. 8 × 7 m, 8 m tall.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, glowPanel, windowBand, PANEL, PANEL_DARK, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Clinic',
  tags: ['city', 'building', 'clinic'],
  budget: { triangles: 4500, materials: 14 },
};

export const params = {
  accent: { type: 'color', default: '#44ff88' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'clinic';
  const panel = mat('#2a3038', { roughness: 0.75, metalness: 0.25 });
  const dark = PANEL_DARK();
  const steel = STEEL();
  const glowAccent = neon(accent, 2.2);

  // shell with the door opening (2.4 × 2.8, centred at x 0.2)
  root.add(boxAt(3, 8, 0.3, panel, -2.5, 4, 3.35, 'front-west'));
  root.add(boxAt(2.6, 8, 0.3, panel, 2.7, 4, 3.35, 'front-east'));
  root.add(boxAt(2.4, 5.2, 0.3, panel, 0.2, 5.4, 3.35, 'front-lintel'));
  root.add(boxAt(8, 8, 0.3, panel, 0, 4, -3.35, 'back-wall'));
  root.add(boxAt(0.3, 8, 7, panel, -3.85, 4, 0, 'west-wall'));
  root.add(boxAt(0.3, 8, 7, panel, 3.85, 4, 0, 'east-wall'));
  root.add(boxAt(8, 0.3, 7, dark, 0, 7.85, 0, 'roof'));

  // parapet
  root.add(boxAt(8, 0.45, 0.15, panel, 0, 8.22, -3.42, 'parapet-n'));
  root.add(boxAt(8, 0.45, 0.15, panel, 0, 8.22, 3.42, 'parapet-s'));
  root.add(boxAt(0.15, 0.45, 7, panel, -3.92, 8.22, 0, 'parapet-w'));
  root.add(boxAt(0.15, 0.45, 7, panel, 3.92, 8.22, 0, 'parapet-e'));

  // green cross
  root.add(boxAt(1.5, 0.45, 0.12, glowAccent, 0.2, 5.9, 3.52, 'cross-h'));
  root.add(boxAt(0.45, 1.5, 0.12, glowAccent, 0.2, 5.9, 3.52, 'cross-v'));

  // window bands
  const bw = windowBand(2.4, 1.3, { cols: 3, rows: 2, lit: 0.55, seed: 51, warm: '#dfe9f2', cool: '#7adfff' });
  bw.position.set(-2.5, 5.6, 3.52);
  root.add(bw);
  const be = windowBand(2.2, 1.3, { cols: 3, rows: 2, lit: 0.5, seed: 52, warm: '#dfe9f2', cool: '#7adfff' });
  be.position.set(2.7, 5.6, 3.52);
  root.add(be);
  const side = windowBand(5, 1.3, { cols: 6, rows: 2, lit: 0.4, seed: 53, warm: '#dfe9f2', cool: '#7adfff' });
  side.rotation.y = Math.PI / 2;
  side.position.set(4.02, 5.6, 0);
  root.add(side);

  // entrance: recess, warm door glow, canopy, sign
  root.add(boxAt(2.2, 2.6, 0.08, mat('#0d2417', { emissive: accent, emissiveIntensity: 0.35 }), 0.2, 1.3, 3.42, 'door-glow'));
  root.add(boxAt(3, 0.12, 1.2, dark, 0.2, 3.1, 3.9, 'canopy'));
  root.add(boxAt(3, 0.05, 0.05, glowAccent, 0.2, 3.02, 4.48, 'canopy-neon'));
  const clinic = sign('CLINIC', { w: 1.8, h: 0.5, color: accent, name: 'main-sign' });
  clinic.position.set(0.2, 3.6, 3.52);
  root.add(clinic);

  // side service details
  root.add(boxAt(0.5, 0.8, 1.2, dark, 4.05, 1.4, -1.5, 'side-vent'));
  root.add(boxAt(0.06, 0.06, 1.0, glowAccent, 4.12, 1.9, -1.5, 'side-vent-neon'));
  root.add(boxAt(0.12, 6.0, 0.12, steel, -4.05, 3.0, 2.6, 'side-pipe'));

  // roof helipad: disc, H marks, edge lights
  root.add(cylAt(2, 2, 0.06, mat('#20242c', { roughness: 0.8 }), 0, 8.03, 0, 'helipad', 28));
  root.add(boxAt(0.18, 0.04, 0.9, glowAccent, -0.35, 8.08, 0, 'h-left'));
  root.add(boxAt(0.18, 0.04, 0.9, glowAccent, 0.35, 8.08, 0, 'h-right'));
  root.add(boxAt(0.7, 0.04, 0.18, glowAccent, 0, 8.08, 0, 'h-bar'));
  for (const a of [0.78, 2.35, 3.92, 5.5]) {
    root.add(boxAt(0.14, 0.06, 0.14, neon('#ffb347', 2), Math.cos(a) * 1.8, 8.08, Math.sin(a) * 1.8, 'pad-light'));
  }
  return root;
}