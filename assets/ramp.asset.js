// A sloped ramp deck with curbs and support posts. Collision is a slope box in the scene.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, CONCRETE, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Ramp',
  tags: ['city', 'ramp'],
  budget: { triangles: 1200, materials: 5 },
};

export const params = {
  rise: { type: 'number', default: 6, min: 1, max: 8, step: 0.1 },
  run: { type: 'number', default: 10.8, min: 3, max: 16, step: 0.1 },
  width: { type: 'number', default: 2.8, min: 1.2, max: 4, step: 0.1 },
};

export default function build({ rise, run, width }) {
  const root = new THREE.Group();
  root.name = 'ramp';
  const angle = Math.atan2(rise, run);
  const len = Math.hypot(rise, run);
  const deck = mat('#2c313d', { roughness: 0.7, metalness: 0.35 });
  const lift = 0.08 * Math.cos(angle); // keep the low end of the deck at y = 0
  const curbMat = CONCRETE();
  const glowMat = neon('#ffb347', 1.6);

  const d = box(width, 0.16, len, deck, 'deck');
  d.position.set(0, rise / 2 + lift, 0);
  d.rotation.x = -angle;
  root.add(d);

  // curbs
  for (const sx of [-width / 2 + 0.06, width / 2 - 0.06]) {
    const c = box(0.12, 0.3, len, curbMat, 'curb');
    c.position.set(sx, rise / 2 + lift + 0.2, 0);
    c.rotation.x = -angle;
    root.add(c);
  }
  // grip strips across the deck
  const grip = mat('#181c26', { roughness: 0.9 });
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const g = boxAt(width - 0.3, 0.02, 0.12, grip, 0, t * rise + lift + 0.09, -run / 2 + t * run, 'grip');
    g.rotation.x = -angle;
    root.add(g);
  }
  // amber edge lights
  for (const sx of [-width / 2 - 0.02, width / 2 + 0.02]) {
    const n = box(0.03, 0.06, len, glowMat, 'ramp-neon');
    n.position.set(sx, rise / 2 + lift + 0.36, 0);
    n.rotation.x = -angle;
    root.add(n);
  }
  // posts under the high half
  const steel = STEEL();
  for (const t of [0.45, 0.75, 0.95]) {
    for (const sx of [-width / 2 + 0.2, width / 2 - 0.2]) {
      const h = t * rise;
      root.add(cylAt(0.07, 0.09, h, steel, sx, h / 2, -run / 2 + t * run, 'post', 8));
    }
  }
  return root;
}