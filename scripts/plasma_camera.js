import { Camera3D } from 'draum';
import * as THREE from 'three';

/**
 * Third-person chase camera: mouse-look (pointer lock or drag), wheel distance,
 * smooth follow and a raycast so walls never swallow the camera.
 */
export class PlasmaCamera extends Camera3D {
  targetName = 'Player';
  distance = 5.2;
  minDistance = 2.2;
  maxDistance = 10;
  eyeHeight = 0.5;
  smoothing = 9;
  mouseSensitivity = 0.0026;
  pitchMin = -1.15;
  pitchMax = 1.3;
  yaw = -Math.PI / 2;
  pitch = 0.18;

  ready() {
    this._target = this.tree.find(this.targetName);
    this._dialogue = this.tree.find('Dialogue');
    this._dx = 0;
    this._dy = 0;
    this._dragging = false;
    this._locked = false;
    this._follow = this._target ? this._target.globalPosition.clone() : new THREE.Vector3();
    const canvas = this.tree.canvas;

    this._onMove = (e) => {
      if (this._locked || this._dragging) {
        this._dx += e.movementX || 0;
        this._dy += e.movementY || 0;
      }
    };
    this._onDown = (event) => {
      // Never request pointer lock while talking. Browsers consume the
      // first Escape to release it.
      if (this._dialogue?.active) {
        // Drag-look in walk mode leaves Esc and the voice controls accessible.
        this._dragging = this._dialogue.walking && event.button === 0;
        return;
      }
      this._dragging = true;
      try {
        canvas.requestPointerLock?.();
      } catch {
        /* headless: drag-look still works */
      }
    };
    this._onUp = () => {
      this._dragging = false;
    };
    this._onLockChange = () => {
      this._locked = document.pointerLockElement === canvas;
    };
    this._onWheel = (e) => {
      this.distance = THREE.MathUtils.clamp(this.distance + e.deltaY * 0.0035, this.minDistance, this.maxDistance);
    };
    window.addEventListener('pointermove', this._onMove);
    canvas.addEventListener('pointerdown', this._onDown);
    window.addEventListener('pointerup', this._onUp);
    document.addEventListener('pointerlockchange', this._onLockChange);
    canvas.addEventListener('wheel', this._onWheel, { passive: true });

    if (this._target) {
      this.position.copy(this._follow).add(new THREE.Vector3(0, this.eyeHeight, 0)).add(this._offset().multiplyScalar(this.distance));
      this.lookAt(this._follow);
    }
  }

  /** Where the camera sits relative to the target, for the current yaw and pitch. */
  _offset() {
    const cp = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp);
  }

  process(dt) {
    if (!this._target) return;
    this.yaw -= this._dx * this.mouseSensitivity;
    this.pitch = THREE.MathUtils.clamp(this.pitch - this._dy * this.mouseSensitivity, this.pitchMin, this.pitchMax);
    this._dx = 0;
    this._dy = 0;

    const follow = this._target.globalPosition;
    this._follow.lerp(follow, 1 - Math.exp(-this.smoothing * dt));
    const eye = this._follow.clone().add(new THREE.Vector3(0, this.eyeHeight, 0));
    const want = eye.clone().add(this._offset().multiplyScalar(this.distance));

    // pull the camera in front of whatever it would clip into
    const hit = this.tree.physics.raycast([eye.x, eye.y, eye.z], [want.x, want.y, want.z], {
      mask: 1,
      exclude: [this._target],
    });
    if (hit) {
      const d = Math.max(hit.distance - 0.3, 0.5);
      want.copy(eye).add(this._offset().multiplyScalar(d));
    }
    this.position.lerp(want, 1 - Math.exp(-this.smoothing * 1.6 * dt));
    this.lookAt(eye);
  }
}