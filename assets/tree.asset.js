// Stylised cyber tree v2: branched trunk, layered foliage clusters, sparse glow blossoms.
import * as THREE from 'three';
import { mat, cylAt, mulberry } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'foliage',
  name: 'Cyber tree',
  tags: ['city', 'garden', 'tree'],
  budget: { triangles: 4000, materials: 4 },
};

export const params = {
  height: { type: 'number', default: 4.2, min: 2.5, max: 7, step: 0.1 },
  seed: { type: 'int', default: 5, min: 1, max: 999 },
  glow: { type: 'color', default: '#2affc0' },
};

function cluster(parent, r, tone, r2) {
  // 3-5 overlapping faceted spheres form one foliage cluster
  const n = 3 + Math.floor(r2() * 3);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Mesh(new THREE.IcosahedronGeometry(r * (0.55 + r2() * 0.45), 1), tone);
    s.name = 'foliage';
    s.position.set((r2() - 0.5) * r * 1.1, (r2() - 0.5) * r * 0.5, (r2() - 0.5) * r * 1.1);
    s.scale.y = 0.72 + r2() * 0.2;
    s.rotation.set(r2() * 3, r2() * 3, r2() * 3);
    parent.add(s);
  }
}

export default function build({ height, seed, glow }) {
  const root = new THREE.Group();
  root.name = 'tree';
  const r = mulberry(seed);
  const bark = mat('#2a2119', { roughness: 0.95 });
  const leafA = mat('#1d4a38', { roughness: 0.65, flatShading: true });
  const leafB = mat('#2a6a4e', { roughness: 0.6, flatShading: true });
  const blossom = mat('#0e3a2e', { roughness: 0.5, emissive: glow, emissiveIntensity: 0.9 });

  // trunk with a slight lean, then primary branches
  const trunkH = height * 0.5;
  const trunk = cylAt(0.09, 0.24, trunkH, bark, 0, trunkH / 2, 0, 'trunk', 7);
  trunk.rotation.z = (r() - 0.5) * 0.12;
  root.add(trunk);

  const branches = 3 + Math.floor(r() * 2);
  for (let i = 0; i < branches; i++) {
    const a = (i / branches) * Math.PI * 2 + r() * 1.2;
    const tilt = 0.5 + r() * 0.45;
    const bl = height * (0.26 + r() * 0.2);
    const bx = Math.cos(a);
    const bz = Math.sin(a);
    const y0 = height * (0.4 + r() * 0.25);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.08, bl, 6), bark);
    br.name = 'branch';
    br.position.set((bx * bl * Math.sin(tilt)) / 2, y0 + (bl * Math.cos(tilt)) / 2, (bz * bl * Math.sin(tilt)) / 2);
    br.rotation.z = -bx * tilt;
    br.rotation.x = bz * tilt;
    root.add(br);

    const tip = new THREE.Vector3(bx * bl * Math.sin(tilt), y0 + bl * Math.cos(tilt), bz * bl * Math.sin(tilt));
    // one sub-branch per primary branch
    if (r() < 0.7) {
      const sa = a + (r() - 0.5) * 1.6;
      const sl = bl * 0.55;
      const sr = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, sl, 5), bark);
      sr.name = 'sub-branch';
      sr.position.copy(tip).add(new THREE.Vector3(Math.cos(sa) * sl * 0.3, sl * 0.35, Math.sin(sa) * sl * 0.3));
      sr.rotation.z = -Math.cos(sa) * 0.7;
      sr.rotation.x = Math.sin(sa) * 0.7;
      root.add(sr);
      const c2 = new THREE.Group();
      c2.name = 'cluster';
      c2.position.copy(tip).add(new THREE.Vector3(Math.cos(sa) * sl * 0.55, sl * 0.5, Math.sin(sa) * sl * 0.55));
      cluster(c2, height * 0.12, leafB, r);
      root.add(c2);
    }
    const c = new THREE.Group();
    c.name = 'cluster';
    c.position.copy(tip);
    cluster(c, height * 0.15, r() < 0.5 ? leafA : leafB, r);
    root.add(c);
    if (r() < 0.6) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(height * 0.035, 0), blossom);
      b.name = 'blossom';
      b.position.copy(tip).add(new THREE.Vector3((r() - 0.5) * 0.3, 0.1, (r() - 0.5) * 0.3));
      root.add(b);
    }
  }
  // crown cluster
  const crown = new THREE.Group();
  crown.name = 'cluster';
  crown.position.set(0, height * 0.86, 0);
  cluster(crown, height * 0.19, leafA, r);
  root.add(crown);
  return root;
}