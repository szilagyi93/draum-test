import { Node3D, Input } from 'draum';
import * as THREE from 'three';

/**
 * Owns the sky, the light rig and the environment reflections: flips night/day with the daynight action.
 * Reflections come from a procedural equirect city map assigned per material (the engine only offers
 * 'studio' or none, and overwrites scene.environment every frame).
 */
export class City extends Node3D {
  night = true;

  ready() {
    this._nightBg = this._gradient('#04050c', '#150a26', '#3d1550');
    this._dayBg = this._gradient('#3f74c9', '#9fc4e8', '#dce9f2');
    this._envNight = this._equirect('night');
    this._envDay = this._equirect('day');
    this._grabbed = false;
  }

  _grab() {
    this._world = this.tree.find('World');
    this._sun = this.tree.find('Sun');
    this._signLights = this.tree.getNodesInGroup('signlight').map((n) => ({ n, base: n.energy }));
    this._skyline = this.tree.find('Skyline');
    this._traffic = [
      { craft: this.tree.find('AirFreight'), speed: 8, offset: 62, height: 7.5, lane: 2 },
      { craft: this.tree.find('NightCab'), speed: -12, offset: 115, height: 9.5, lane: -2 },
      { craft: this.tree.find('MedEvac'), speed: -17, offset: 49, height: 6, lane: -1 },
    ].filter(flight => flight.craft);
    this._grabbed = true;
    this._apply();
  }

  _gradient(top, mid, bottom) {
    const c = document.createElement('canvas');
    c.width = 2;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, top);
    g.addColorStop(0.55, mid);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 2, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** Equirectangular city map: sky gradient, horizon glow, scattered lit windows, dark ground. */
  _equirect(kind) {
    const W = 1024;
    const H = 512;
    const night = kind === 'night';
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, H);
    if (night) {
      g.addColorStop(0, '#04050c');
      g.addColorStop(0.42, '#0d0a1e');
      g.addColorStop(0.5, '#241040');
      g.addColorStop(0.56, '#0a0a12');
      g.addColorStop(1, '#05060a');
    } else {
      g.addColorStop(0, '#2f6fc4');
      g.addColorStop(0.42, '#7fa8d8');
      g.addColorStop(0.5, '#c8d8e4');
      g.addColorStop(0.56, '#8a94a0');
      g.addColorStop(1, '#565e68');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    // horizon glow blobs: the city's neon skyline reflected in every wet surface
    const blobs = night
      ? [['#ff4fd8', 0.16], ['#19d3ff', 0.14], ['#ffb347', 0.12], ['#7a5cff', 0.12]]
      : [['#ffffff', 0.5], ['#ffd9a0', 0.3]];
    let seed = 17;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const [color, alpha] of blobs) {
      for (let i = 0; i < 5; i++) {
        const x = rnd() * W;
        const y = H * 0.5 - rnd() * H * 0.06;
        const r = 60 + rnd() * 140;
        const rg = ctx.createRadialGradient(x, y, 4, x, y, r);
        rg.addColorStop(0, color);
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = night ? alpha : alpha * 0.5;
        ctx.fillStyle = rg;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
    ctx.globalAlpha = 1;
    // lit windows in the skyline band
    if (night) {
      for (let i = 0; i < 260; i++) {
        const x = rnd() * W;
        const y = H * 0.5 - rnd() * H * 0.16;
        ctx.fillStyle = rnd() < 0.6 ? '#ffb347' : '#7adfff';
        ctx.globalAlpha = 0.25 + rnd() * 0.5;
        ctx.fillRect(x, y, 2 + rnd() * 3, 2 + rnd() * 3);
      }
      ctx.globalAlpha = 1;
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  }

  process() {
    if (!this._grabbed) this._grab(); // siblings enter after City, so grab them on the first tick
    const t = this.tree.time;
    for (const { craft, speed, offset, height, lane } of this._traffic) {
      // The clinic evacuation starts an extra westbound flight.
      if (craft.name === 'MedEvac' && this.evacAt == null) {
        craft.position.set(100, height, lane);
        continue;
      }
      const elapsed = craft.name === 'MedEvac' ? t - this.evacAt : t;
      const x = ((elapsed * Math.abs(speed) + offset) % 150 - 75) * Math.sign(speed);
      craft.position.set(x, height + 0.12 * Math.sin(elapsed * 1.7 + lane), lane);
    }
    if (Input.isActionJustPressed('daynight')) {
      this.night = !this.night;
      this._apply();
      this.tree.ui.set('#mode', this.night ? 'NIGHT' : 'DAY');
    }
  }

  /** Reflection strength per material class: metals and glass carry the city, paint barely. */
  static _intensity(m) {
    if (m.name === 'glass') return 1.6;
    if (m.name === 'brushed-metal' || m.name === 'anodised') return 1.1;
    if (m.name === 'tiles') return 0.45;
    if (m.name === 'painted-metal') return 0.3;
    if (m.name === 'concrete' || m.name === 'wood' || m.name === 'rubber') return 0.2;
    return 0.55;
  }

  blackout(ending) {
    if (ending.dark === 'ClinicGlow') this.evacAt = this.tree.time;
    this.darkSign = ending.sign;
    for (const name of [ending.dark, ending.sign]) {
      const light = this.tree.find(name);
      if (light) light.energy = 0;
    }
  }

  _apply() {
    const scene = this.tree.scene;
    const night = this.night;
    scene.background = night ? this._nightBg : this._dayBg;
    const lvl = this.tree.find('Quality')?.level ?? 'high';
    const k = lvl === 'low' ? 0.8 : 1;
    scene.fog = night ? new THREE.FogExp2('#0a0c1a', 0.013 * k) : new THREE.FogExp2('#b9cde0', 0.0065 * k);
    this._world.ambientColor = night ? '#2a3560' : '#cfe2f5';
    this._world.ambientEnergy = night ? 0.24 : 0.62;
    this._world.groundColor = night ? '#0c0a14' : '#8fa3b8';
    this._world.exposure = night ? 1.18 : 1.0;
    this._world.environment = 'none';
    this._world.environmentIntensity = 0;
    this._sun.energy = night ? 0.45 : 3.0;
    this._sun.color = night ? '#8fb4ff' : '#fff2dc';
    for (const { n, base } of this._signLights) n.energy = n.name === this.darkSign ? 0 : base * (night ? 1 : 0.22);
    this._skyline?.setNight(night);

    const env = night ? this._envNight : this._envDay;
    const seen = new Set();
    scene.traverse((o) => {
      const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of mats) {
        if (seen.has(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) continue;
        seen.add(m);
        if (m.envMap !== env) {
          m.envMap = env;
          m.needsUpdate = true;
        }
        m.envMapIntensity = City._intensity(m);
      }
    });
  }
}