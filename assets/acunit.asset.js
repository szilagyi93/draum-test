// Rooftop air-conditioning unit: boxed body, fan grill, pipe stubs.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'AC unit',
  tags: ['city', 'rooftop', 'industrial'],
  budget: { triangles: 800, materials: 4 },
};

export const params = {
  size: { type: 'number', default: 1.4, min: 0.8, max: 2.4, step: 0.1 },
};

export default function build({ size }) {
  const root = new THREE.Group();
  root.name = 'acunit';
  const body = mat('#31363f', { roughness: 0.55, metalness: 0.6 });
  const dark = mat('#181c26', { roughness: 0.7, metalness: 0.4 });
  const steel = STEEL();
  const h = size * 0.75;

  root.add(boxAt(size, h, size * 0.8, body, 0, h / 2, 0, 'body'));
  root.add(boxAt(size * 1.04, 0.06, size * 0.84, dark, 0, h, 0, 'lid'));
  // fan: recessed circle with blades
  const fan = cylAt(size * 0.28, size * 0.28, 0.04, dark, 0, h + 0.02, 0, 'fan', 20);
  root.add(fan);
  for (let i = 0; i < 4; i++) {
    const b = boxAt(size * 0.5, 0.02, 0.06, steel, 0, h + 0.05, 0, 'blade');
    b.rotation.y = (i * Math.PI) / 4;
    root.add(b);
  }
  // side grill + status light + pipe stubs
  for (let i = 0; i < 4; i++) {
    root.add(boxAt(0.02, h * 0.5, size * 0.6, dark, size / 2 + 0.01, h * 0.45, -size * 0.2 + i * size * 0.13, 'grill'));
  }
  root.add(boxAt(0.06, 0.06, 0.02, neon('#44ff88', 2.4), size * 0.3, h * 0.8, size * 0.41, 'status'));
  root.add(cylAt(0.06, 0.06, h * 0.7, steel, -size * 0.3, h * 0.35, -size * 0.45, 'pipe', 8));
  return root;
}