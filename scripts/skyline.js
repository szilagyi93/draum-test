// Distant city silhouettes: one merged mesh of dark blocks with lit-window emissive, beyond the
// district walls. No physics bodies — pure depth cue.
import { Node3D } from 'draum';
import * as THREE from 'three';
import { mulberry, rectTexture } from '../assets/cyberkit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function windowTexture() {
  return rectTexture(256, 256, (ctx, W, H) => {
    const r = mulberry(77);
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    const cols = 10;
    const rows = 14;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (r() < 0.32) {
          ctx.fillStyle = r() < 0.65 ? '#ffb347' : '#7adfff';
          ctx.globalAlpha = 0.35 + r() * 0.65;
          ctx.fillRect(6 + i * ((W - 12) / cols), 6 + j * ((H - 12) / rows), (W - 12) / cols - 6, (H - 12) / rows - 7);
        }
      }
    }
    ctx.globalAlpha = 1;
  });
}

export class Skyline extends Node3D {
  ready() {
    const r = mulberry(2024);
    const geos = [];
    for (let i = 0; i < 68; i++) {
      const a = (i / 68) * Math.PI * 2 + r() * 0.2;
      const rad = 126 + r() * 30;
      const w = 8 + r() * 12;
      const d = 8 + r() * 12;
      const h = 20 + r() * 56;
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(Math.cos(a) * rad, h / 2 - 1, Math.sin(a) * rad);
      geos.push(g);
    }
    const merged = mergeGeometries(geos, false);
    const mat = new THREE.MeshStandardMaterial({
      color: '#0c0f15',
      roughness: 0.92,
      metalness: 0.1,
      emissive: '#ffffff',
      emissiveMap: windowTexture(),
      emissiveIntensity: 0.9,
      name: 'skyline',
    });
    const mesh = new THREE.Mesh(merged, mat);
    mesh.name = 'skyline-blocks';
    this.add(mesh);
    this._mat = mat;
  }

  /** City scales the window glow with day and night. */
  setNight(night) {
    if (this._mat) this._mat.emissiveIntensity = night ? 0.6 : 0.1;
  }
}