import { HALF } from './district.js';
import { CharacterBody3D, Input, RigidBody3D } from 'draum';
import * as THREE from 'three';

/** The player: a floating plasma lifeform. Camera-relative movement with smooth acceleration. */
export class PlasmaPlayer extends CharacterBody3D {
  speed = 6;
  sprintSpeed = 9.5;
  accel = 12;
  jumpSpeed = 8.4;
  pushForce = 80;
  spawn = [0, 1.2, 0];

  ready() {
    this._wasInAir = false;
    this._mesh = this.$('Plasma');
  }

  /** True while a dialogue panel is open (the keyboard belongs to the text field). */
  _talking() {
    const dlg = this.tree.find('Dialogue');
    return !!(dlg && dlg.active);
  }

  physicsProcess(dt) {
    // while a conversation panel is open the keyboard belongs to the text field:
    // movement and jump are gated so typing (or a held key) never steers the player
    const talking = this._talking();
    const cam = this.tree.find('Camera');
    const yaw = cam && cam.yaw !== undefined ? cam.yaw : 0;
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(-forward.z, 0, forward.x);

    const move = talking ? { x: 0, y: 0 } : Input.getVector('left', 'right', 'forward', 'back');
    const wish = new THREE.Vector3()
      .addScaledVector(forward, -move.y)
      .addScaledVector(right, move.x);
    if (wish.lengthSq() > 1) wish.normalize();

    const targetSpeed = !talking && Input.isActionPressed('sprint') ? this.sprintSpeed : this.speed;
    const k = 1 - Math.exp(-this.accel * dt);
    this.velocity.x += (wish.x * targetSpeed - this.velocity.x) * k;
    this.velocity.z += (wish.z * targetSpeed - this.velocity.z) * k;

    if (this.isOnFloor()) {
      if (!talking && Input.isActionJustPressed('jump')) {
        this.velocity.y = this.jumpSpeed;
        this.tree.playSound('jump');
      } else {
        this.velocity.y = Math.min(this.velocity.y, 0);
      }
    } else {
      this.velocity.y += this.tree.gravity * dt;
    }
    this.moveAndSlide();

    // moveAndSlide stops at rigid bodies: shove the ones we ran into
    for (let i = 0; i < this.getSlideCollisionCount(); i++) {
      const c = this.getSlideCollision(i);
      if (c.collider instanceof RigidBody3D) {
        c.collider.applyCentralImpulse(c.normal.clone().multiplyScalar(-this.pushForce * dt));
      }
    }

    const inAir = !this.isOnFloor();
    if (this._wasInAir && !inAir) this.tree.playSound('land');
    this._wasInAir = inAir;

    // out of the district or below the world: back to the start
    if (this.position.y < -8 || Math.abs(this.position.x) > HALF + 2 || Math.abs(this.position.z) > HALF + 2) {
      this.position.set(this.spawn[0], this.spawn[1], this.spawn[2]);
      this.velocity.set(0, 0, 0);
    }
  }

  process(dt) {
    const t = this.tree.time;
    const speedRatio = Math.min(Math.hypot(this.velocity.x, this.velocity.z) / this.sprintSpeed, 1);
    this._mesh.position.y = Math.sin(t * 2.3) * 0.07;
    this._mesh.scale.set(1 + speedRatio * 0.1, 1 - speedRatio * 0.14 + Math.sin(t * 3.1) * 0.02, 1 + speedRatio * 0.1);
  }
}