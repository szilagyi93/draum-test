// Stylised fern: curved blades of tapered segments with a brighter heart.
import * as THREE from 'three';
import { mat, mulberry } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'foliage',
  name: 'Fern',
  tags: ['city', 'garden', 'plant'],
  budget: { triangles: 900, materials: 2 },
};

export const params = {
  size: { type: 'number', default: 0.5, min: 0.2, max: 1.2, step: 0.05 },
  seed: { type: 'int', default: 13, min: 1, max: 999 },
};

export default function build({ size, seed }) {
  const root = new THREE.Group();
  root.name = 'fern';
  const r = mulberry(seed);
  const dark = mat('#16382c', { roughness: 0.7, flatShading: true });
  const light = mat('#2f7a58', { roughness: 0.65, flatShading: true });

  const blades = 8 + Math.floor(r() * 4);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + r() * 0.5;
    const lean = 0.45 + r() * 0.5;
    const l1 = size * (0.5 + r() * 0.2);
    const l2 = size * (0.4 + r() * 0.2);
    const g = new THREE.Group();
    g.name = 'frond';
    g.rotation.y = a;
    const lower = new THREE.Mesh(new THREE.ConeGeometry(size * 0.06, l1, 4), dark);
    lower.name = 'blade';
    lower.position.set(0, l1 / 2, 0);
    lower.rotation.z = -lean * 0.5;
    const upper = new THREE.Mesh(new THREE.ConeGeometry(size * 0.04, l2, 4), r() < 0.4 ? light : dark);
    upper.name = 'blade-tip';
    upper.position.set(Math.sin(lean * 0.5) * l1 * 0.9, l1 * 0.85 + Math.cos(lean) * l2 * 0.4, 0);
    upper.rotation.z = -lean * 1.1;
    g.add(lower, upper);
    root.add(g);
  }
  return root;
}