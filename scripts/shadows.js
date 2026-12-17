// Contact-shadow decals: soft radial darkening under objects so they sit on the ground instead of
// floating. Shared texture and material; the plane lies flat facing +Y.
import * as THREE from 'three';

let tex = null;
let mat = null;

function radial() {
  if (tex) return tex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  tex = new THREE.CanvasTexture(c);
  return tex;
}

/** Decal material: black, alpha-masked by the radial falloff. */
export function decalMaterial(opacity = 0.5) {
  if (!mat) {
    mat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity, depthWrite: false });
    mat.alphaMap = radial();
  }
  return mat;
}