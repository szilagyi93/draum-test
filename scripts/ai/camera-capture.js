// Plasma City — the NPC's own view camera (game side, Iteration 6 / package G).
//
// Captures an ACTUAL first-person image from an NPC's position and orientation:
// a raw THREE camera at the NPC's eyes, looking where the NPC faces, rendered
// through the engine's own renderer and scene into an offscreen render target,
// read back and encoded as a PNG data URL. This is the citizen's own viewpoint —
// never the player's camera, never an overhead shot, never a fabricated image.
// The HUD (ui.html) and the overlays are DOM: they are not in tree.scene, so
// they are structurally excluded.
//
// Used ON DEMAND (the model decides when looking is useful), never continuously:
// one capture is one render + one readback (~a few ms on a GPU, more on
// software WebGL). The render target is shared district-wide (one per Brain).

import * as THREE from 'three';

export class NpcViewCamera {
  /** @param tree the draum scene tree (renderer + scene come from the engine) */
  constructor(tree, opts = {}) {
    this.tree = tree;
    this.size = opts.size || 512;
    this.fov = opts.fov || 70;
    this.rt = null;
    this._cam = null;
    this._canvas = null;
    this.captures = 0;
  }

  /** Capture what `npc` sees from its position and facing. Returns a PNG data URL or null. */
  capture(npc) {
    // the engine's renderer hangs off the tree's host (TreeHost.renderer)
    const renderer = (this.tree.host && this.tree.host.renderer) || this.tree.renderer || null;
    const scene = this.tree.scene;
    if (!renderer || !scene) return null;
    if (!this.rt) this.rt = new THREE.WebGLRenderTarget(this.size, this.size);
    if (!this._cam) this._cam = new THREE.PerspectiveCamera(this.fov, 1, 0.1, 200);

    const p = npc.position;
    const cam = this._cam;
    cam.aspect = 1;
    cam.position.set(p.x, p.y + 0.5, p.z); // eye height above the body centre
    // the camera looks down -Z by default; the NPC faces (sin f, cos f)
    cam.rotation.set(0, npc.facing + Math.PI, 0);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);

    let buf;
    try {
      renderer.setRenderTarget(this.rt);
      renderer.render(scene, cam);
      renderer.setRenderTarget(null);
      buf = new Uint8Array(this.size * this.size * 4);
      renderer.readRenderTargetPixels(this.rt, 0, 0, this.size, this.size, buf);
    } catch {
      renderer.setRenderTarget(null);
      return null;
    }

    // GL rows are bottom-up; ImageData is top-down
    const rgba = new Uint8ClampedArray(buf.length);
    const stride = this.size * 4;
    for (let y = 0; y < this.size; y++) {
      const src = (this.size - 1 - y) * stride;
      rgba.set(buf.subarray(src, src + stride), y * stride);
    }
    if (!this._canvas) this._canvas = document.createElement('canvas');
    this._canvas.width = this.size;
    this._canvas.height = this.size;
    const ctx = this._canvas.getContext('2d');
    ctx.putImageData(new ImageData(rgba, this.size, this.size), 0, 0);
    this.captures++;
    return this._canvas.toDataURL('image/png');
  }
}