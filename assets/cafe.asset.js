// The Charge Café, rebuilt: layered facade with recessed glass and fins, recessed entrance
// with canopy and 3D signage, a double-height interior (counter, dispensers, charging pods,
// ring seating, bar, lounge, cove and pendant lighting) and a rooftop terrace with pergola,
// railings, planters, screened machinery and a charge-well centrepiece. Faces +Z. 10 × 9 m.
import * as THREE from 'three';
import {
  mat, box, boxAt, cylAt, neon, sign, rbox, pipes,
  paintedMetal, brushedMetal, concrete, tiles, wood, rubber, glass, mergeStatic, mulberry,
} from './cyberkit.js';

export const asset = {
  format: 1,
  type: 'building',
  name: 'Charging café',
  tags: ['city', 'building', 'cafe'],
  budget: { triangles: 45000, materials: 33 },
};

export const params = {
  accent: { type: 'color', default: '#19d3ff' },
};

export default function build({ accent }) {
  const root = new THREE.Group();
  root.name = 'cafe';
  const r = mulberry(101);

  // ---- shared material library ---------------------------------------------
  const panel = paintedMetal('#243038', { seams: 4, seed: 1 });
  const panelDark = paintedMetal('#1a222a', { seams: 3, seed: 2 });
  const brush = brushedMetal('#4a5262', { seed: 3 });
  const anod = brushedMetal('#12161c', { anodised: true, seed: 4 });
  const con = concrete('#31363f', { seed: 5 });
  const tileM = tiles('#3d454e', { n: 8, seed: 6 });
  const woodM = wood('#3a2c20', { seed: 7 });
  const rub = rubber('#232833');
  const gl = glass();
  const neonC = neon(accent, 2.0);
  const neonM = neon('#ff4fd8', 1.8);
  const neonW = neon('#ffb347', 1.8);
  const neonCool = neon('#7adfff', 1.5);
  const coveW = mat('#201408', { emissive: '#ffcf9a', emissiveIntensity: 2.2 });
  const warmDisc = mat('#241505', { emissive: '#ffb347', emissiveIntensity: 1.2 });
  const wallPanel = paintedMetal('#2a343c', { seams: 2, seed: 12 });
  const attic = neon('#7adfff', 2.0);
  const leafA = mat('#1d4a38', { roughness: 0.65, flatShading: true });
  const leafB = mat('#2a6a4e', { roughness: 0.6, flatShading: true });

  const B = (w, h, d, m, x, y, z, name) => {
    const mesh = boxAt(w, h, d, m, x, y, z, name);
    root.add(mesh);
    return mesh;
  };
  const RB = (w, h, d, rad, m, x, y, z, name) => {
    const b = rbox(w, h, d, rad, m, name);
    b.position.set(x, y, z);
    root.add(b);
    return b;
  };

  // ---- shell ----------------------------------------------------------------
  B(10.3, 0.45, 9.3, con, 0, 0.225, 0, 'plinth');
  for (const [x, z] of [[-4.75, -4.25], [4.75, -4.25], [-4.75, 4.25], [4.75, 4.25]]) {
    RB(0.5, 7.2, 0.5, 0.06, brush, x, 3.6, z, 'corner-column');
    RB(0.62, 0.16, 0.62, 0.04, anod, x, 0.5, z, 'column-base');
    RB(0.62, 0.14, 0.62, 0.04, anod, x, 7.1, z, 'column-cap');
  }
  B(10, 4.2, 0.25, panel, 0, 2.1, -4.375, 'back-wall');
  B(0.25, 4.2, 9, panel, -4.875, 2.1, 0, 'west-wall');
  B(0.25, 4.2, 9, panel, 4.875, 2.1, 0, 'east-wall');
  B(0.25, 2.75, 9, panel, -4.875, 5.825, 0, 'west-upper');
  B(0.25, 2.75, 9, panel, 4.875, 5.825, 0, 'east-upper');
  B(10, 2.75, 0.25, panel, 0, 5.825, -4.375, 'back-upper');

  // inter-storey band with warm cove under it
  B(10.4, 0.5, 9.4, panelDark, 0, 4.45, 0, 'band');
  B(10.44, 0.05, 0.05, neonW, 0, 4.17, 4.72, 'band-cove-f');
  B(0.05, 0.05, 9.44, neonW, -5.22, 4.17, 0, 'band-cove-w');
  B(0.05, 0.05, 9.44, neonW, 5.22, 4.17, 0, 'band-cove-e');

  // parapet, coping and inner cove
  B(10, 0.5, 0.2, panel, 0, 7.45, 4.4, 'parapet-f');
  B(10, 0.5, 0.2, panel, 0, 7.45, -4.4, 'parapet-b');
  B(0.2, 0.5, 9, panel, -4.9, 7.45, 0, 'parapet-w');
  B(0.2, 0.5, 9, panel, 4.9, 7.45, 0, 'parapet-e');
  RB(10.2, 0.08, 0.34, 0.03, brush, 0, 7.74, 4.4, 'coping-f');
  RB(10.2, 0.08, 0.34, 0.03, brush, 0, 7.74, -4.4, 'coping-b');
  RB(0.34, 0.08, 9.2, 0.03, brush, -4.9, 7.74, 0, 'coping-w');
  RB(0.34, 0.08, 9.2, 0.03, brush, 4.9, 7.74, 0, 'coping-e');
  B(9.6, 0.05, 0.05, coveW, 0, 7.62, 4.28, 'roof-cove-f');
  B(9.6, 0.05, 0.05, coveW, 0, 7.62, -4.28, 'roof-cove-b');
  B(0.05, 0.05, 8.6, coveW, -4.78, 7.62, 0, 'roof-cove-w');
  B(0.05, 0.05, 8.6, coveW, 4.78, 7.62, 0, 'roof-cove-e');

  // ---- storefront: recessed glass bays, portal, canopy ----------------------
  for (const sx of [-2.85, 2.85]) {
    B(2.7, 2.9, 0.04, gl, sx, 1.65, 4.0, 'storefront-glass');
    for (const mx of [sx - 1.35, sx, sx + 1.35]) B(0.08, 3.0, 0.1, brush, mx, 1.65, 4.02, 'mullion');
    B(2.7, 0.08, 0.1, brush, sx, 1.0, 4.02, 'transom');
    B(2.7, 0.08, 0.1, brush, sx, 2.9, 4.02, 'transom');
    B(2.9, 0.5, 0.25, panelDark, sx, 3.35, 4.35, 'storefront-header');
  }
  RB(0.24, 3.2, 0.5, 0.05, brush, -1.45, 1.6, 4.35, 'portal-jamb');
  RB(0.24, 3.2, 0.5, 0.05, brush, 1.45, 1.6, 4.35, 'portal-jamb');
  const leaf = new THREE.Group();
  leaf.name = 'door-leaf';
  leaf.position.set(1.32, 0, 4.35);
  leaf.rotation.y = -1.9;
  const leafGlass = boxAt(1.2, 2.9, 0.03, gl, -0.6, 1.5, 0, 'leaf-glass');
  const leafFrame = boxAt(1.24, 0.08, 0.06, brush, -0.6, 2.95, 0, 'leaf-frame-top');
  const leafRail = boxAt(1.24, 0.06, 0.06, brush, -0.6, 0.1, 0, 'leaf-rail');
  const leafEdge = boxAt(0.05, 2.9, 0.06, brush, -1.18, 1.5, 0, 'leaf-edge');
  leaf.add(leafGlass, leafFrame, leafRail, leafEdge);
  root.add(leaf);
  RB(3.14, 0.26, 0.5, 0.05, brush, 0, 3.3, 4.35, 'portal-header');
  B(2.9, 0.04, 0.9, brush, 0, 0.02, 4.15, 'threshold');
  B(2.5, 0.02, 0.4, neonC, 0, 0.035, 3.9, 'threshold-glow');
  RB(4.2, 0.16, 1.7, 0.05, brush, 0, 3.62, 5.0, 'canopy');
  for (const dz of [-0.5, 0, 0.5]) {
    const d = cylAt(0.09, 0.09, 0.03, warmDisc, 0, 3.53, 5.0 + dz, 'downlight', 10);
    root.add(d);
  }
  B(4.2, 0.04, 0.04, neonC, 0, 3.56, 5.84, 'canopy-cove');
  B(0.05, 0.3, 0.05, brush, -2.0, 3.8, 4.6, 'canopy-bracket');
  B(0.05, 0.3, 0.05, brush, 2.0, 3.8, 4.6, 'canopy-bracket');

  // ---- upper window band with fins ------------------------------------------
  B(8.8, 0.5, 0.25, panel, 0, 4.95, 4.375, 'band-sill');
  B(8.8, 0.5, 0.25, panel, 0, 6.95, 4.375, 'band-head');
  B(8.8, 1.5, 0.04, gl, 0, 5.95, 4.15, 'upper-glass');
  for (let i = 0; i <= 6; i++) B(0.06, 1.5, 0.08, brush, -4.4 + i * 1.467, 5.95, 4.17, 'mullion');
  for (let i = 0; i < 7; i++) RB(0.12, 1.7, 0.4, 0.03, brush, -4.2 + i * 1.4, 5.95, 4.5, 'fin');
  B(8.6, 0.06, 0.06, attic, 0, 6.55, 3.9, 'attic-glow-f');
  B(8.6, 0.06, 0.06, attic, 0, 5.45, 3.9, 'attic-glow-f2');
  B(8.6, 0.06, 0.06, attic, 0, 6.55, -3.9, 'attic-glow-b');
  B(8.6, 0.06, 0.06, attic, 0, 5.45, -3.9, 'attic-glow-b2');
  B(8.8, 1.5, 0.04, gl, 0, 5.95, -4.15, 'upper-glass-back');
  for (let i = 0; i <= 6; i++) B(0.06, 1.5, 0.08, brush, -4.4 + i * 1.467, 5.95, -4.17, 'mullion');

  // ---- signage: backing, face, tube frame, brackets, emblem ------------------
  RB(5.4, 1.4, 0.3, 0.06, anod, 0, 5.9, 4.95, 'sign-backing');
  const face = sign('CHARGE CAFÉ', { w: 4.7, h: 1.05, color: accent, name: 'sign-face' });
  face.position.set(0.2, 5.9, 5.11);
  root.add(face);
  B(4.9, 0.05, 0.05, neonC, 0.2, 6.5, 5.12, 'tube-top');
  B(4.9, 0.05, 0.05, neonC, 0.2, 5.3, 5.12, 'tube-bottom');
  B(0.05, 1.25, 0.05, neonC, -2.25, 5.9, 5.12, 'tube-left');
  B(0.05, 1.25, 0.05, neonC, 2.65, 5.9, 5.12, 'tube-right');
  B(0.12, 0.12, 0.5, brush, -2.2, 5.9, 4.65, 'sign-bracket');
  B(0.12, 0.12, 0.5, brush, 2.2, 5.9, 4.65, 'sign-bracket');
  const emblem = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.07, 10, 28), neonM);
  emblem.name = 'emblem-ring';
  emblem.position.set(-3.6, 5.9, 4.85);
  root.add(emblem);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), neonC);
  core.name = 'emblem-core';
  core.position.set(-3.6, 5.9, 4.85);
  root.add(core);

  // vertical letter plates on the west pilaster
  ['V', 'O', 'L'].forEach((ch, i) => {
    const y = 2.1 + i * 0.9;
    RB(0.55, 0.8, 0.12, 0.03, anod, -4.55, y, 4.62, 'letter-plate');
    const s = sign(ch, { w: 0.42, h: 0.6, color: '#ff4fd8', name: `letter-${ch}` });
    s.position.set(-4.55, y, 4.69);
    root.add(s);
  });

  // ---- side and back service details ----------------------------------------
  B(0.06, 2.1, 1.1, anod, -5.03, 1.05, -2.0, 'service-door');
  B(0.04, 0.3, 0.06, brush, -5.08, 1.1, -1.6, 'door-handle');
  for (const z of [1.6, 2.7]) {
    B(0.12, 0.6, 0.8, anod, -5.0, 3.2, z, 'vent-frame');
    for (let i = 0; i < 5; i++) {
      const s = B(0.1, 0.06, 0.7, brush, -5.0, 2.98 + i * 0.11, z, 'louver');
      s.rotation.x = 0.5;
    }
  }
  root.add(pipes(3.6, -5.15, 0.4, -3.6, 0.06, 'west-conduits'));
  B(0.16, 0.2, 0.2, anod, -5.15, 2.4, -3.6, 'junction-box');
  for (const z of [-2, 0, 2]) {
    B(0.12, 0.08, 0.34, anod, -5.08, 6.9, z, 'washer');
    B(0.08, 0.03, 0.26, neonCool, -5.08, 6.85, z, 'washer-glow');
    B(0.12, 0.08, 0.34, anod, 5.08, 6.9, z, 'washer');
    B(0.08, 0.03, 0.26, neonCool, 5.08, 6.85, z, 'washer-glow');
  }
  root.add(pipes(3.6, 5.15, 0.4, 3.4, 0.06, 'east-conduits'));
  B(0.12, 0.7, 2.6, anod, 5.0, 3.1, -1.5, 'east-vent-frame');
  for (let i = 0; i < 6; i++) {
    const s = B(0.1, 0.06, 2.4, brush, 5.0, 2.85 + i * 0.11, -1.5, 'east-louver');
    s.rotation.z = 0.5;
  }
  const sideSign = sign('OPEN', { w: 1.4, h: 0.5, color: '#ffb347', name: 'side-sign' });
  sideSign.rotation.y = Math.PI / 2;
  sideSign.position.set(5.06, 2.2, 1.8);
  root.add(sideSign);
  B(0.08, 7.2, 0.08, brush, 5.05, 3.6, 3.9, 'downpipe');
  B(1.9, 1.1, 1.5, anod, -3.0, 7.75, -2.5, 'mech-screen');
  for (let i = 0; i < 5; i++) {
    const s = B(1.7, 0.07, 0.03, brush, -3.0, 7.35 + i * 0.2, -1.74, 'screen-louver');
    s.rotation.x = 0.6;
  }
  root.add(pipes(2.6, 3.6, 7.2, -3.9, 0.07, 'roof-conduits'));

  // ---- interior: floor, ceiling, lighting -----------------------------------
  B(9.4, 0.06, 8.4, tileM, 0, 0.03, 0, 'floor');
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.03, 6, 40), neonC);
  inlay.name = 'floor-inlay';
  inlay.rotation.x = Math.PI / 2;
  inlay.position.set(0, 0.07, 0);
  root.add(inlay);
  B(9.4, 0.16, 8.4, panel, 0, 6.82, 0, 'ceiling');
  for (const z of [-2.5, 0, 2.5]) B(9.4, 0.25, 0.3, anod, 0, 6.62, z, 'beam');
  for (const x of [-2.5, 2.5]) B(0.3, 0.25, 8.4, anod, x, 6.62, 0, 'beam');
  B(9.0, 0.06, 0.06, coveW, 0, 6.5, 4.0, 'cove-f');
  B(9.0, 0.06, 0.06, coveW, 0, 6.5, -4.0, 'cove-b');
  B(0.06, 0.06, 8.0, coveW, -4.3, 6.5, 0, 'cove-w');
  B(0.06, 0.06, 8.0, coveW, 4.3, 6.5, 0, 'cove-e');
  for (const [px, pz] of [[-2.2, 2.1], [-3.4, 0.6], [1.5, 0.5]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 8, 26), coveW);
    ring.name = 'pendant';
    ring.rotation.x = Math.PI / 2;
    ring.position.set(px, 4.6, pz);
    root.add(ring);
    B(0.02, 2.2, 0.02, anod, px, 5.7, pz, 'pendant-wire');
  }

  // ---- interior: counter, dispensers, back bar, menus -------------------------
  B(4.6, 1.0, 0.9, panel, -1.6, 0.5, -3.8, 'counter-body');
  for (let i = 0; i < 12; i++) B(0.05, 0.85, 0.04, brush, -3.7 + i * 0.38, 0.5, -3.33, 'counter-flute');
  B(4.4, 0.12, 0.7, anod, -1.6, 0.06, -3.8, 'counter-kick');
  B(4.8, 0.07, 1.05, woodM, -1.6, 1.03, -3.8, 'counter-top');
  B(4.84, 0.03, 1.09, brush, -1.6, 0.99, -3.8, 'counter-trim');
  B(4.6, 0.04, 0.04, neonW, -1.6, 0.95, -3.3, 'counter-glow');
  B(0.9, 1.0, 2.0, panel, 1.0, 0.5, -3.3, 'counter-return');
  B(1.0, 0.07, 2.1, woodM, 1.0, 1.03, -3.3, 'counter-return-top');
  for (const dx of [-3.0, -2.2, -1.4]) {
    RB(0.42, 0.65, 0.35, 0.04, anod, dx, 1.4, -3.9, 'dispenser');
    B(0.04, 0.16, 0.04, brush, dx, 1.16, -3.7, 'nozzle');
    B(0.3, 0.18, 0.02, neonC, dx, 1.55, -3.71, 'dispenser-panel');
    B(0.3, 0.03, 0.2, brush, dx, 1.08, -3.68, 'drip-tray');
  }
  B(0.12, 2.0, 0.5, anod, -3.9, 2.2, -4.2, 'shelf-side');
  B(0.12, 2.0, 0.5, anod, 0.7, 2.2, -4.2, 'shelf-side');
  for (const y of [1.8, 2.5, 3.2]) {
    B(4.6, 0.05, 0.45, woodM, -1.6, y, -4.2, 'shelf');
    for (let i = 0; i < 4; i++) {
      const item = i % 2 ? cylAt(0.07, 0.07, 0.22, rub, -3.4 + i * 1.1, y + 0.14, -4.2, 'jar', 10) : boxAt(0.16, 0.2, 0.16, anod, -3.4 + i * 1.1, y + 0.13, -4.2, 'jar');
      root.add(item);
      B(0.06, 0.03, 0.06, i % 2 ? neonM : neonC, -3.4 + i * 1.1, y + 0.26, -4.2, 'jar-light');
    }
  }
  for (const mx of [-2.4, -0.8]) {
    RB(1.5, 0.9, 0.08, 0.03, anod, mx, 3.9, -4.15, 'menu-frame');
    const s = sign(mx === -2.4 ? 'CHARGE 9 · SIP 12' : 'REST 15 · NET 20', { w: 1.4, h: 0.8, color: '#ffb347', name: 'menu-screen' });
    s.position.set(mx, 3.9, -4.1);
    root.add(s);
  }
  const board = sign('TODAY · VOLT BROTH', { w: 2.0, h: 0.7, color: '#7adfff', name: 'wall-menu' });
  board.rotation.y = Math.PI / 2;
  board.position.set(-4.62, 2.6, 1.0);
  root.add(board);

  // ---- interior: charging pods, seating, bar, lounge ---------------------------
  for (const pz of [-3.0, -1.2, 0.6, 2.4]) {
    RB(0.7, 0.22, 0.7, 0.05, anod, 4.3, 0.11, pz, 'pod-base');
    RB(0.22, 1.5, 0.22, 0.04, brush, 4.5, 0.95, pz, 'pod-column');
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.045, 8, 24), neonC);
    ring.name = 'pod-ring';
    ring.rotation.y = Math.PI / 2;
    ring.position.set(4.3, 1.55, pz);
    root.add(ring);
    const cradle = cylAt(0.28, 0.24, 0.06, warmDisc, 4.25, 0.95, pz, 'pod-cradle', 14);
    cradle.rotation.z = 0.35;
    root.add(cradle);
    B(0.14, 0.1, 0.02, neonW, 4.38, 1.2, pz, 'pod-status');
  }
  const ringSeat = (x, z) => {
    const g = new THREE.Group();
    g.name = 'ring-seat';
    g.position.set(x, 0, z);
    g.add(cylAt(0.2, 0.24, 0.06, brush, 0, 0.03, 0, 'base', 12));
    g.add(cylAt(0.05, 0.06, 0.4, brush, 0, 0.23, 0, 'post', 8));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 20), rub);
    ring.name = 'ring';
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.47;
    g.add(ring);
    g.add(cylAt(0.22, 0.22, 0.03, warmDisc, 0, 0.44, 0, 'cushion', 14));
    const glow = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.012, 6, 20), neonW);
    glow.name = 'ring-glow';
    glow.rotation.x = Math.PI / 2;
    glow.position.y = 0.4;
    g.add(glow);
    root.add(g);
  };
  ringSeat(-2.6, 2.2);
  ringSeat(-1.2, 0.8);
  ringSeat(-0.4, 1.9);
  for (const [tx, tz] of [[-1.8, 1.4], [-0.6, 2.6]]) {
    root.add(cylAt(0.5, 0.5, 0.05, woodM, tx, 0.74, tz, 'table-top', 18));
    root.add(cylAt(0.05, 0.07, 0.72, brush, tx, 0.37, tz, 'table-column', 8));
    root.add(cylAt(0.22, 0.26, 0.05, anod, tx, 0.025, tz, 'table-foot', 14));
  }
  B(0.65, 1.0, 3.4, panel, -4.0, 0.5, 1.6, 'bar-body');
  B(0.75, 0.06, 3.5, woodM, -4.0, 1.03, 1.6, 'bar-top');
  B(0.04, 0.04, 3.4, neonW, -3.62, 0.95, 1.6, 'bar-glow');
  for (const sz of [0.6, 1.6, 2.6]) {
    root.add(cylAt(0.2, 0.2, 0.08, rub, -3.3, 0.62, sz, 'stool-seat', 12));
    root.add(cylAt(0.04, 0.05, 0.6, brush, -3.3, 0.3, sz, 'stool-post', 8));
    root.add(cylAt(0.16, 0.18, 0.04, anod, -3.3, 0.02, sz, 'stool-foot', 12));
  }
  RB(2.4, 0.18, 2.0, 0.05, rub, 3.2, 0.09, 2.6, 'lounge-platform');
  RB(0.7, 0.16, 0.7, 0.06, rub, 2.6, 0.26, 2.1, 'cushion');
  RB(0.7, 0.16, 0.7, 0.06, rub, 3.6, 0.26, 2.1, 'cushion');
  RB(0.7, 0.16, 0.7, 0.06, rub, 3.1, 0.26, 3.2, 'cushion');
  root.add(cylAt(0.35, 0.35, 0.05, woodM, 3.1, 0.45, 2.6, 'lounge-table', 16));
  root.add(cylAt(0.05, 0.06, 0.35, brush, 3.1, 0.26, 2.6, 'lounge-table-post', 8));

  // ---- interior: wall panels, conduits, plants, story objects ------------------
  for (let i = 0; i < 5; i++) {
    const z = -3 + i * 1.5;
    RB(0.06, 2.4, 1.1, 0.02, i % 2 ? woodM : wallPanel, -4.62, 2.2, z, 'wall-panel');
    if (i === 1 || i === 3) B(0.02, 1.8, 0.04, neonM, -4.58, 2.2, z + 0.62, 'panel-inlay');
    RB(0.06, 2.4, 1.1, 0.02, i % 2 ? wallPanel : woodM, 4.62, 2.2, z, 'wall-panel');
  }
  root.add(pipes(6.0, -4.5, 5.6, -2.0, 0.05, 'inner-conduit'));
  B(0.14, 0.18, 0.18, anod, -4.5, 5.6, -2.0, 'inner-junction');
  const cable = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.015, 6, 20, Math.PI), anod);
  cable.name = 'cable';
  cable.position.set(2.0, 6.6, -2.0);
  cable.rotation.z = Math.PI;
  root.add(cable);
  for (const [px, pz] of [[-4.1, -3.5], [4.1, 4.0]]) {
    RB(0.8, 0.45, 0.8, 0.04, con, px, 0.22, pz, 'inner-planter');
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22 + r() * 0.1, 1), r() < 0.5 ? leafA : leafB);
      s.name = 'inner-plant';
      s.position.set(px + (r() - 0.5) * 0.3, 0.6 + r() * 0.2, pz + (r() - 0.5) * 0.3);
      s.scale.y = 0.7;
      root.add(s);
    }
  }
  for (let i = 0; i < 3; i++) B(0.35, 0.03, 0.25, woodM, 1.0, 1.08 + i * 0.035, -3.0, 'tray-stack');
  for (let i = 0; i < 4; i++) root.add(cylAt(0.05, 0.045, 0.06, rub, -0.9, 1.1 + i * 0.06, -3.9, 'cup-stack', 10));
  const notices = sign('NOTICES · LOST & FOUND', { w: 1.2, h: 0.6, color: '#ffb347', name: 'notices' });
  notices.rotation.y = Math.PI / 2;
  notices.position.set(-4.62, 2.2, -2.2);
  root.add(notices);
  B(0.6, 0.5, 0.6, woodM, 2.2, 0.25, 4.0, 'lost-crate');

  // ---- rooftop terrace ----------------------------------------------------------
  B(9.6, 0.08, 8.6, woodM, 0, 7.24, 0, 'deck');
  const deckRing = new THREE.Mesh(new THREE.TorusGeometry(2.9, 0.04, 6, 44), neonC);
  deckRing.name = 'deck-inlay';
  deckRing.rotation.x = Math.PI / 2;
  deckRing.position.set(0, 7.3, 0);
  root.add(deckRing);
  // railing
  for (let i = 0; i <= 6; i++) {
    const x = -4.5 + i * 1.5;
    B(0.05, 0.6, 0.05, brush, x, 8.0, 4.3, 'rail-post');
    B(0.05, 0.6, 0.05, brush, x, 8.0, -4.3, 'rail-post');
  }
  for (let i = 0; i <= 5; i++) {
    const z = -4 + i * 1.6;
    B(0.05, 0.6, 0.05, brush, -4.8, 8.0, z, 'rail-post');
    B(0.05, 0.6, 0.05, brush, 4.8, 8.0, z, 'rail-post');
  }
  B(9.2, 0.04, 0.04, brush, 0, 8.3, 4.3, 'rail');
  B(9.2, 0.04, 0.04, brush, 0, 8.3, -4.3, 'rail');
  B(0.04, 0.04, 8.2, brush, -4.8, 8.3, 0, 'rail');
  B(0.04, 0.04, 8.2, brush, 4.8, 8.3, 0, 'rail');
  // pergola
  for (const [x, z] of [[-3.8, -2.8], [-3.8, 2.8], [-1.4, -2.8], [-1.4, 2.8]]) {
    B(0.14, 2.3, 0.14, brush, x, 8.4, z, 'pergola-column');
  }
  B(0.16, 0.26, 6.0, brush, -3.8, 9.6, 0, 'pergola-beam');
  B(0.16, 0.26, 6.0, brush, -1.4, 9.6, 0, 'pergola-beam');
  for (let i = 0; i < 7; i++) B(2.6, 0.06, 0.1, brush, -2.6, 9.72, -2.7 + i * 0.9, 'pergola-slat');
  B(2.4, 0.04, 0.04, coveW, -3.8, 9.45, 0, 'pergola-cove');
  B(2.4, 0.04, 0.04, coveW, -1.4, 9.45, 0, 'pergola-cove');
  for (const z of [-2.8, 2.8]) {
    for (let i = 0; i < 2; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), leafB);
      s.name = 'pergola-plant';
      s.position.set(-2.6 + (i - 0.5) * 0.8, 9.35, z);
      s.scale.y = 0.7;
      root.add(s);
    }
  }
  // terrace seating and charging posts
  ringSeatRoof(-2.6, 0.8);
  ringSeatRoof(-2.6, -1.4);
  B(1.6, 0.08, 0.45, woodM, 2.5, 7.68, 2.6, 'bench-top');
  B(1.6, 0.08, 0.45, woodM, 2.5, 7.68, 3.4, 'bench-top');
  B(0.1, 0.4, 0.45, anod, 1.8, 7.45, 2.6, 'bench-leg');
  B(0.1, 0.4, 0.45, anod, 3.2, 7.45, 2.6, 'bench-leg');
  B(0.1, 0.4, 0.45, anod, 1.8, 7.45, 3.4, 'bench-leg');
  B(0.1, 0.4, 0.45, anod, 3.2, 7.45, 3.4, 'bench-leg');
  for (const cx of [1.5, 2.5, 3.5]) {
    B(0.12, 1.1, 0.12, anod, cx, 7.75, -2.5, 'charge-post');
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 18), neonC);
    ring.name = 'charge-ring';
    ring.rotation.x = Math.PI / 2;
    ring.position.set(cx, 8.35, -2.5);
    root.add(ring);
  }
  // planters
  for (const [px, pz, rot] of [[0.5, 3.9, 0], [3.9, 0.5, Math.PI / 2], [-0.5, -3.9, 0]]) {
    const g = new THREE.Group();
    g.name = 'roof-planter';
    g.position.set(px, 7.28, pz);
    g.rotation.y = rot;
    const trough = rbox(2.2, 0.55, 0.7, 0.05, con, 'trough');
    trough.position.y = 0.275;
    g.add(trough);
    const rim = boxAt(2.3, 0.06, 0.8, brush, 0, 0.55, 0, 'rim');
    g.add(rim);
    for (let i = 0; i < 3; i++) {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26 + r() * 0.12, 1), r() < 0.5 ? leafA : leafB);
      s.name = 'roof-plant';
      s.position.set(-0.7 + i * 0.7, 0.72, (r() - 0.5) * 0.2);
      s.scale.y = 0.7;
      g.add(s);
    }
    root.add(g);
  }
  // charge well centrepiece
  const basin = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.2, 10, 32), con);
  basin.name = 'well-basin';
  basin.rotation.x = Math.PI / 2;
  basin.position.set(0, 7.42, 0);
  root.add(basin);
  root.add(cylAt(0.95, 0.95, 0.12, anod, 0, 7.34, 0, 'well-inner', 24));
  const wellRing = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.03, 6, 40), neonC);
  wellRing.name = 'well-ring';
  wellRing.rotation.x = Math.PI / 2;
  wellRing.position.set(0, 7.3, 0);
  root.add(wellRing);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const s = B(0.08, 0.02, 1.6, neonC, Math.cos(a) * 2.2, 7.29, Math.sin(a) * 2.2, 'well-conduit');
    s.rotation.y = -a + Math.PI / 2;
  }
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 2), mat('#06202c', { emissive: accent, emissiveIntensity: 1.6 }));
  orb.name = 'well-orb';
  orb.position.set(0, 7.95, 0);
  root.add(orb);

  // merge static geometry by material; keep the orb for its shader
  return mergeStatic(root, ['well-orb']);

  function ringSeatRoof(x, z) {
    const g = new THREE.Group();
    g.name = 'ring-seat';
    g.position.set(x, 7.28, z);
    g.add(cylAt(0.2, 0.24, 0.06, brush, 0, 0.03, 0, 'base', 12));
    g.add(cylAt(0.05, 0.06, 0.4, brush, 0, 0.23, 0, 'post', 8));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.08, 10, 20), rub);
    ring.name = 'ring';
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.47;
    g.add(ring);
    g.add(cylAt(0.22, 0.22, 0.03, warmDisc, 0, 0.44, 0, 'cushion', 14));
    root.add(g);
  }
}