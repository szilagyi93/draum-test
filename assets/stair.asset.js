// One flight of industrial stairs, ascending towards +Z. Collision is a slope box in the scene.
import * as THREE from 'three';
import { mat, box, boxAt, neon, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Stair flight',
  tags: ['city', 'stairs'],
  budget: { triangles: 1500, materials: 3 },
};

export const params = {
  rise: { type: 'number', default: 3.6, min: 1, max: 6, step: 0.1 },
  run: { type: 'number', default: 7.2, min: 2, max: 12, step: 0.1 },
  width: { type: 'number', default: 1.3, min: 0.8, max: 2.5, step: 0.05 },
};

export default function build({ rise, run, width }) {
  const root = new THREE.Group();
  root.name = 'stair';
  const steel = STEEL();
  const dark = mat('#242a36', { roughness: 0.6, metalness: 0.45 });
  const glowMat = neon('#19d3ff', 1.8);
  const angle = Math.atan2(rise, run);
  const len = Math.hypot(rise, run);

  // stringers along the slope, shortened so their tips stay above y = 0
  for (const sx of [-width / 2 + 0.05, width / 2 - 0.05]) {
    const s = box(0.1, 0.42, len - 0.8, dark, 'stringer');
    s.position.set(sx, rise / 2 - 0.1 + 0.4 * Math.sin(angle), 0.4 * Math.cos(angle));
    s.rotation.x = -angle;
    root.add(s);
  }
  // neon strip under each stringer, parallel to it and shortened so nothing dips below y = 0
  const ny = rise / 2 - 0.1 + 0.4 * Math.sin(angle) - 0.26 * Math.cos(angle);
  const nz = 0.4 * Math.cos(angle) + 0.26 * Math.sin(angle);
  for (const sx of [-width / 2 - 0.02, width / 2 + 0.02]) {
    const n = box(0.03, 0.05, len * 0.76, glowMat, 'stair-neon');
    n.position.set(sx, ny, nz);
    n.rotation.x = -angle;
    root.add(n);
  }
  // treads
  const steps = Math.max(3, Math.round(rise / 0.2));
  const treadMat = dark;
  for (let i = 0; i < steps; i++) {
    const t = boxAt(width - 0.2, 0.06, (run / steps) * 1.25, treadMat, 0, ((i + 1) * rise) / steps, -run / 2 + ((i + 0.5) * run) / steps, 'tread');
    root.add(t);
  }
  // handrail on one side: rail + posts
  const rail = box(0.05, 0.05, len, steel, 'rail');
  rail.position.set(-width / 2 + 0.05, rise / 2 + 0.95, 0);
  rail.rotation.x = -angle;
  root.add(rail);
  for (let i = 0; i <= steps; i += 2) {
    root.add(boxAt(0.04, 0.95, 0.04, steel, -width / 2 + 0.05, (i * rise) / steps + 0.48, -run / 2 + (i * run) / steps, 'post'));
  }
  return root;
}