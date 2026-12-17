// Backless bench: steel legs, slatted seat with an under-glow.
import * as THREE from 'three';
import { mat, box, boxAt, neon, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Bench',
  tags: ['city', 'furniture'],
  budget: { triangles: 500, materials: 3 },
};

export const params = {
  length: { type: 'number', default: 1.8, min: 1.2, max: 3, step: 0.1 },
  glow: { type: 'color', default: '#7a5cff' },
};

export default function build({ length, glow }) {
  const root = new THREE.Group();
  root.name = 'bench';
  const leg = STEEL();
  const seat = mat('#3a3226', { roughness: 0.8 });

  for (const sx of [-1, 1]) {
    root.add(boxAt(0.08, 0.42, 0.5, leg, (sx * length) / 2.4, 0.21, 0, 'leg'));
  }
  for (let i = 0; i < 3; i++) {
    root.add(boxAt(length, 0.05, 0.14, seat, 0, 0.45, -0.16 + i * 0.16, 'slat'));
  }
  root.add(boxAt(length * 0.9, 0.03, 0.06, neon(glow, 1.6), 0, 0.4, 0, 'under-glow'));
  return root;
}