// Stylised shrub: a mound of layered foliage spheres with optional glow berries.
import * as THREE from 'three';
import { mat, mulberry } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'foliage',
  name: 'Shrub',
  tags: ['city', 'garden', 'plant'],
  budget: { triangles: 1200, materials: 3 },
};

export const params = {
  size: { type: 'number', default: 0.7, min: 0.3, max: 1.6, step: 0.05 },
  seed: { type: 'int', default: 11, min: 1, max: 999 },
  berries: { type: 'boolean', default: true },
  glow: { type: 'color', default: '#54ff9e' },
};

export default function build({ size, seed, berries, glow }) {
  const root = new THREE.Group();
  root.name = 'shrub';
  const r = mulberry(seed);
  const leafA = mat('#1d4a38', { roughness: 0.65, flatShading: true });
  const leafB = mat('#2a6a4e', { roughness: 0.6, flatShading: true });
  const berryMat = mat('#0e3a2e', { roughness: 0.4, emissive: glow, emissiveIntensity: 1.1 });

  const n = 6 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r();
    const rad = size * (0.25 + r() * 0.3);
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(size * (0.3 + r() * 0.25), 1), r() < 0.5 ? leafA : leafB);
    s.name = 'foliage';
    s.position.set(Math.cos(a) * rad, size * (0.25 + r() * 0.35), Math.sin(a) * rad);
    s.scale.y = 0.75;
    s.rotation.set(r() * 3, r() * 3, r() * 3);
    root.add(s);
  }
  if (berries) {
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.05, 0), berryMat);
      b.name = 'berry';
      b.position.set((r() - 0.5) * size * 0.8, size * (0.4 + r() * 0.4), (r() - 0.5) * size * 0.8);
      root.add(b);
    }
  }
  return root;
}