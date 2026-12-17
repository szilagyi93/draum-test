// Vending machine: body, lit front full of product rows, side trim.
import * as THREE from 'three';
import { mat, box, boxAt, rectTexture, neon, STEEL } from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'prop',
  name: 'Vending machine',
  tags: ['city', 'neon'],
  budget: { triangles: 700, materials: 4 },
};

export const params = {
  glow: { type: 'color', default: '#19d3ff' },
};

export default function build({ glow }) {
  const root = new THREE.Group();
  root.name = 'vending';
  const body = mat('#1c202b', { roughness: 0.5, metalness: 0.55 });

  root.add(boxAt(0.95, 1.9, 0.7, body, 0, 0.95, 0, 'body'));
  // lit front: rows of glowing cans behind glass
  const tex = rectTexture(128, 256, (ctx, W, H) => {
    ctx.fillStyle = '#0a0c12';
    ctx.fillRect(0, 0, W, H);
    const cols = 4;
    const rows = 5;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = 10 + i * ((W - 20) / cols);
        const y = 12 + j * ((H - 60) / rows);
        ctx.fillStyle = ['#19d3ff', '#ff4fd8', '#ffb347', '#54ff9e'][(i + j) % 4];
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x, y, (W - 20) / cols - 8, (H - 60) / rows - 10);
      }
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0e1420';
    ctx.fillRect(0, H - 44, W, 44);
    ctx.fillStyle = glow;
    ctx.fillRect(8, H - 36, W - 16, 28);
  });
  const front = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), new THREE.MeshBasicMaterial({ map: tex }));
  front.name = 'front';
  front.position.set(-0.06, 1.05, 0.36);
  root.add(front);
  // coin slot column and trim
  root.add(boxAt(0.1, 1.6, 0.04, STEEL(), 0.42, 1.05, 0.36, 'slot-column'));
  root.add(boxAt(0.97, 0.06, 0.72, neon(glow, 1.4), 0, 1.92, 0, 'top-trim'));
  return root;
}