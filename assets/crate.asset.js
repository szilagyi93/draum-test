// Movable cargo crate: metal body, corner posts, amber hazard stripe. 0.75 m cube.
import * as THREE from 'three';
import { mat, box, boxAt, neon } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Cargo crate',
  tags: ['city', 'movable'],
  budget: { triangles: 600, materials: 3 },
};

export const params = {
  size: { type: 'number', default: 0.75, min: 0.4, max: 1.2, step: 0.05 },
  stripe: { type: 'color', default: '#ffb347' },
};

export default function build({ size, stripe }) {
  const root = new THREE.Group();
  root.name = 'crate';
  const body = mat('#3d4149', { roughness: 0.6, metalness: 0.5 });
  const post = mat('#22262e', { roughness: 0.5, metalness: 0.6 });

  root.add(boxAt(size, size * 0.92, size, body, 0, size * 0.46, 0, 'body'));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      root.add(boxAt(size * 0.09, size, size * 0.09, post, (sx * size) / 2, size * 0.5, (sz * size) / 2, 'post'));
    }
  }
  root.add(boxAt(size * 1.01, size * 0.1, size * 1.01, post, 0, size * 0.95, 0, 'lid-rim'));
  root.add(boxAt(size * 0.5, size * 0.12, size * 1.02, neon(stripe, 1.4), 0, size * 0.62, 0, 'stripe'));
  return root;
}