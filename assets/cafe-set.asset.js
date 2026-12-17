// Café exterior set: bistro table, two levitation-ring seats and a charging bollard.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, rbox, neon, brushedMetal, wood, rubber } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Café set',
  tags: ['city', 'cafe', 'seating'],
  budget: { triangles: 2000, materials: 6 },
};

export const params = {
  accent: { type: 'color', default: '#19d3ff' },
};

function ringSeat(parent, x, z, accent) {
  const g = new THREE.Group();
  g.name = 'ring-seat';
  g.position.set(x, 0, z);
  const base = cylAt(0.22, 0.26, 0.06, brushedMetal('#3a4152', { seed: 5 }), 0, 0.03, 0, 'base', 14);
  const post = cylAt(0.05, 0.06, 0.42, brushedMetal('#3a4152', { seed: 6 }), 0, 0.24, 0, 'post', 8);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 10, 22), rubber('#232833', { seed: 7 }));
  ring.name = 'ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.5;
  const disc = cylAt(0.24, 0.24, 0.03, mat('#241505', { emissive: '#ffb347', emissiveIntensity: 0.8 }), 0, 0.47, 0, 'cushion', 16);
  const glow = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.015, 6, 22), neon(accent, 1.6));
  glow.name = 'ring-glow';
  glow.rotation.x = Math.PI / 2;
  glow.position.y = 0.42;
  g.add(base, post, ring, disc, glow);
  parent.add(g);
}

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'cafe-set';

  // bistro table
  const top = cylAt(0.45, 0.45, 0.05, wood('#4a3626', { seed: 21, boards: 1 }), 0, 0.74, 0, 'table-top', 20);
  const column = cylAt(0.05, 0.07, 0.72, brushedMetal('#3a4152', { seed: 22 }), 0, 0.37, 0, 'table-column', 10);
  const foot = cylAt(0.24, 0.28, 0.05, brushedMetal('#2c313c', { seed: 23 }), 0, 0.025, 0, 'table-foot', 16);
  root.add(top, column, foot);
  ringSeat(root, -0.85, 0.25, accent);
  ringSeat(root, 0.75, -0.5, accent);

  // charging bollard
  const bol = new THREE.Group();
  bol.name = 'bollard';
  bol.position.set(1.5, 0, 0.9);
  bol.add(cylAt(0.12, 0.14, 0.9, brushedMetal('#2c313c', { seed: 24, anodised: true }), 0, 0.45, 0, 'body', 12));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.02, 8, 20), neon(accent, 2));
  ring.name = 'bollard-ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.78;
  bol.add(ring);
  bol.add(cylAt(0.1, 0.1, 0.04, mat('#0a0a12', { emissive: '#ffb347', emissiveIntensity: 1.2 }), 0, 0.92, 0, 'bollard-cap', 12));
  root.add(bol);
  return root;
}