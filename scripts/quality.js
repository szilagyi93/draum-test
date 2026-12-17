// Rendering quality presets (low / medium / high) and a frame-time diagnostic overlay.
// Cycles with the quality action; the level persists in localStorage for the page's life.
import { Node3D, Input } from 'draum';

const ORDER = ['low', 'medium', 'high'];

export class Quality extends Node3D {
  level = 'high';

  ready() {
    try {
      const saved = localStorage.getItem('plasma-quality');
      if (saved && ORDER.includes(saved)) this.level = saved;
    } catch {
      /* headless or privacy mode: keep the default */
    }
    this._frames = 0;
    this._last = 0;
    this._apply();
    const loop = (now) => {
      this._frames++;
      if (!this._last) this._last = now;
      if (now - this._last >= 500) {
        const fps = (this._frames * 1000) / (now - this._last);
        this.tree.ui.set('#perf', `${Math.round(fps)} fps · ${(1000 / fps).toFixed(1)} ms`);
        this._frames = 0;
        this._last = now;
      }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  process() {
    if (Input.isActionJustPressed('quality')) {
      this.level = ORDER[(ORDER.indexOf(this.level) + 1) % ORDER.length];
      try {
        localStorage.setItem('plasma-quality', this.level);
      } catch {
        /* ignore */
      }
      this._apply();
      this.tree.ui.set('#quality', this.level.toUpperCase());
    }
  }

  _apply() {
    const bloom = this.tree.find('Bloom');
    const sun = this.tree.find('Sun');
    const low = this.level === 'low';
    const medium = this.level === 'medium';
    if (bloom) {
      bloom.visible = !low;
      bloom.params = low ? bloom.params : { ...bloom.params, intensity: medium ? 0.55 : 0.85, radius: medium ? 0.75 : 1.0 };
    }
    if (sun) {
      sun.shadows = !low;
      sun.shadowRange = medium ? 14 : 20;
    }
    for (const l of this.tree.getNodesInGroup('signlight')) l.visible = !low;
    for (const l of this.tree.getNodesInGroup('streetglow')) l.visible = !medium ? !low : false;
    this.tree.ui.set('#quality', this.level.toUpperCase());
  }
}