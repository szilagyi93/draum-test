// Movable barrel with glowing content bands.
import * as THREE from 'three';
import { mat, cylAt, neon } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Barrel',
  tags: ['city', 'movable'],
  budget: { triangles: 700, materials: 3 },
};

export const params = {
  radius: { type: 'number', default: 0.35, min: 0.2, max: 0.6, step: 0.05 },
  height: { type: 'number', default: 0.9, min: 0.5, max: 1.2, step: 0.05 },
  glow: { type: 'color', default: '#ff5e3a' },
};

export default function build({ radius, height, glow }) {
  const root = new THREE.Group();
  root.name = 'barrel';
  const body = mat('#5a3038', { roughness: 0.45, metalness: 0.65 });
  const ring = mat('#2a2d36', { roughness: 0.5, metalness: 0.7 });

  root.add(cylAt(radius, radius, height, body, 0, height / 2, 0, 'body', 18));
  for (const y of [height * 0.28, height * 0.72]) {
    root.add(cylAt(radius * 1.04, radius * 1.04, height * 0.07, ring, 0, y, 0, 'ring', 18));
  }
  root.add(cylAt(radius * 1.02, radius * 1.02, height * 0.06, neon(glow, 1.6), 0, height * 0.5, 0, 'band', 18));
  root.add(cylAt(radius * 0.86, radius * 0.86, 0.03, ring, 0, height + 0.01, 0, 'cap', 18));
  return root;
}