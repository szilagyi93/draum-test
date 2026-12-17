// Architectural planter: concrete trough, brushed rim, soil, drainage glow, optional planting.
import * as THREE from 'three';
import { mat, box, boxAt, concrete, brushedMetal, neon, rbox, mulberry } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Planter',
  tags: ['city', 'garden', 'planter'],
  budget: { triangles: 2500, materials: 6 },
};

export const params = {
  size: { type: 'number', default: 1.2, min: 0.6, max: 2.6, step: 0.1 },
  seed: { type: 'int', default: 3, min: 1, max: 999 },
  planted: { type: 'boolean', default: true },
};

export default function build({ size, seed, planted }) {
  const root = new THREE.Group();
  root.name = 'planter';
  const r = mulberry(seed);
  const h = size * 0.5;
  const con = concrete('#2b3038', { seed });
  const rim = brushedMetal('#3a4152', { seed: seed + 1 });
  const soil = mat('#14100c', { roughness: 1 });

  root.add(rbox(size, h, size, 0.04, con, 'trough'));
  root.add(boxAt(size * 1.08, 0.07, size * 1.08, rim, 0, h, 0, 'rim'));
  root.add(boxAt(size * 0.88, 0.06, size * 0.88, soil, 0, h + 0.01, 0, 'soil'));
  // drainage glow slots on two sides
  for (const s of [-1, 1]) {
    root.add(boxAt(size * 0.5, 0.05, 0.02, neon('#2affc0', 1.4), 0, h * 0.4, (s * size) / 2 + s * 0.005, 'drain'));
  }
  // seam bands
  root.add(boxAt(size * 1.01, 0.02, size * 1.01, mat('#181c22', { roughness: 0.8 }), 0, h * 0.55, 0, 'seam'));

  if (planted) {
    // dynamic import of sibling asset modules is not allowed; plant with inline geometry instead
    const leafA = mat('#1d4a38', { roughness: 0.65, flatShading: true });
    const leafB = mat('#2a6a4e', { roughness: 0.6, flatShading: true });
    const n = 3 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + r();
      const rad = size * 0.22;
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(size * (0.2 + r() * 0.14), 1), r() < 0.5 ? leafA : leafB);
      s.name = 'plant';
      s.position.set(Math.cos(a) * rad, h + size * 0.22, Math.sin(a) * rad);
      s.scale.y = 0.7;
      s.rotation.set(r() * 3, r() * 3, r() * 3);
      root.add(s);
    }
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.ConeGeometry(size * 0.03, size * 0.5, 4), leafB);
      blade.name = 'frond';
      const a = r() * Math.PI * 2;
      blade.position.set(Math.cos(a) * size * 0.25, h + size * 0.3, Math.sin(a) * size * 0.25);
      blade.rotation.z = (r() - 0.5) * 0.8;
      root.add(blade);
    }
  }
  return root;
}