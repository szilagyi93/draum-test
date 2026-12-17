// Street lamp: dark pole, arm, glowing ring head and a warm panel under it.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Street lamp',
  tags: ['city', 'light'],
  budget: { triangles: 900, materials: 3 },
};

export const params = {
  height: { type: 'number', default: 4.4, min: 3, max: 6, step: 0.1 },
  glow: { type: 'color', default: '#19d3ff' },
};

export default function build({ height, glow }) {
  const root = new THREE.Group();
  root.name = 'lamp';
  const steel = STEEL();
  const dark = mat('#1c202b', { roughness: 0.55, metalness: 0.55 });
  const glowMat = neon(glow, 2.2);

  root.add(cylAt(0.16, 0.22, 0.25, dark, 0, 0.12, 0, 'base', 12));
  root.add(cylAt(0.05, 0.07, height, steel, 0, height / 2, 0, 'pole', 10));
  // arm towards +Z with the head under it
  root.add(boxAt(0.06, 0.06, 0.7, steel, 0, height - 0.05, 0.32, 'arm'));
  const head = box(0.34, 0.1, 0.5, dark, 'head');
  head.position.set(0, height - 0.12, 0.62);
  root.add(head);
  const panel = boxAt(0.26, 0.02, 0.4, glowMat, 0, height - 0.18, 0.62, 'lamp-panel');
  root.add(panel);
  // ring accent on the pole
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.02, 8, 20), glowMat);
  ring.name = 'ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, 1.1, 0);
  root.add(ring);
  return root;
}