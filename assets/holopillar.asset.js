// Holographic advertisement pillar: base, luminous column, rotating ring and a floating panel.
import * as THREE from 'three';
import { mat, box, boxAt, cylAt, neon, sign, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Holo pillar',
  tags: ['city', 'neon', 'ad'],
  budget: { triangles: 900, materials: 4 },
};

export const params = {
  height: { type: 'number', default: 3.2, min: 2, max: 5, step: 0.1 },
  color: { type: 'color', default: '#ff4fd8' },
  text: { type: 'string', default: 'SYNTH NOODLES' },
};

export default function build({ height, color, text }) {
  const root = new THREE.Group();
  root.name = 'holopillar';
  const steel = STEEL();

  root.add(cylAt(0.3, 0.36, 0.18, steel, 0, 0.09, 0, 'base', 12));
  const column = cylAt(0.1, 0.1, height - 0.5, mat('#0a0a12', { emissive: color, emissiveIntensity: 1.1, transparent: true, opacity: 0.55 }), 0, (height - 0.5) / 2 + 0.18, 0, 'column', 12);
  root.add(column);
  root.add(cylAt(0.16, 0.16, 0.1, steel, 0, height - 0.28, 0, 'cap', 12));

  // floating ad panel facing +Z
  const panel = sign(text, { w: 1.5, h: 0.5, color, name: 'ad' });
  panel.position.set(0, height * 0.72, 0.22);
  root.add(panel);

  // slow ring: a clip turns it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.02, 8, 28), neon(color, 2));
  ring.name = 'ring';
  ring.rotation.x = Math.PI / 2;
  ring.position.set(0, height * 0.45, 0);
  root.add(ring);
  return root;
}

export const clips = {
  spin: {
    duration: 6,
    loop: true,
    animate(root, t) {
      root.getObjectByName('ring').rotation.z = t * 1.05;
    },
  },
};