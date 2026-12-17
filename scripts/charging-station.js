import { StaticBody3D } from 'draum';
import * as THREE from 'three';

/**
 * A public charging post. A small physical pillar the player and NPCs bump into,
 * with a glowing orb and light that read its state: cool cyan when free, warm
 * green and pulsing while an NPC is charging there. NPCs find posts through the
 * 'charger' group and match them by `chargerId` (which matches the location
 * registry), occupy one to recharge, and release it when done.
 */
export class ChargingStation extends StaticBody3D {
  chargerId = 'charger';
  ready() {
    this.occupied = false;
    this.occupiedBy = null;
    this.addToGroup('charger');
    this._glow = this.getNodeOrNull('Glow');
    this._orb = this.getNodeOrNull('Orb');
    this._baseColor = this._glow ? this._glow.color : null;
    this._baseEnergy = this._glow ? this._glow.energy : 0;
    this._t = 0;
    this._applyState();
  }

  isFree() {
    return !this.occupied;
  }

  occupy(npc) {
    if (this.occupied) return false;
    this.occupied = true;
    this.occupiedBy = npc || null;
    this._applyState();
    return true;
  }

  release() {
    if (!this.occupied) return;
    this.occupied = false;
    this.occupiedBy = null;
    this._applyState();
  }

  _applyState() {
    const occupied = this.occupied;
    if (this._glow) {
      this._glow.color = occupied ? '#44ff88' : '#19d3ff';
      this._glow.energy = occupied ? this._baseEnergy * 1.6 : this._baseEnergy;
    }
  }

  process(dt) {
    this._t += dt;
    if (this.occupied && this._orb) {
      // pulse the orb while charging
      const s = 1 + Math.sin(this._t * 6) * 0.12;
      this._orb.scale.set(s, s, s);
    } else if (this._orb) {
      this._orb.scale.set(1, 1, 1);
    }
  }

  exitTree() {
    if (this.occupiedBy) this.occupiedBy._chargeStationGone?.();
  }
}