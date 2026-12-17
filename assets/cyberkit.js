// Shared pieces for the Plasma City assets: one architectural language, many buildings.
import * as THREE from 'three';

/** Seeded random so every render of an asset looks the same. */
export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function mat(color, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    color,
    roughness: o.roughness ?? 0.8,
    metalness: o.metalness ?? 0.15,
    emissive: o.emissive ?? '#000000',
    emissiveIntensity: o.emissiveIntensity ?? 1,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    flatShading: o.flatShading ?? false,
  });
  if (o.name) m.name = o.name;
  return m;
}

export const PANEL = () => mat('#1a1e28', { roughness: 0.72, metalness: 0.3 });
export const PANEL_DARK = () => mat('#12151d', { roughness: 0.8, metalness: 0.25 });
export const STEEL = () => mat('#3a4152', { roughness: 0.42, metalness: 0.75 });
export const CONCRETE = () => mat('#262a33', { roughness: 0.92 });
export const neon = (color, intensity = 2.2) => mat('#0a0a12', { emissive: color, emissiveIntensity: intensity, roughness: 0.4 });

export function box(w, h, d, material, name) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  if (name) m.name = name;
  return m;
}

export function boxAt(w, h, d, material, x, y, z, name) {
  const m = box(w, h, d, material, name);
  m.position.set(x, y, z);
  return m;
}

export function cylAt(rt, rb, h, material, x, y, z, name, segments = 14) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segments), material);
  m.position.set(x, y, z);
  if (name) m.name = name;
  return m;
}

/** A canvas texture of any aspect, in the right colour space. */
export function rectTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Facade window band: a dark grid with some cells lit warm or cool. Faces +Z. */
export function windowBand(width, height, { cols = 6, rows = 4, lit = 0.45, seed = 1, warm = '#ffb347', cool = '#7adfff', px = 28 } = {}) {
  const tex = rectTexture(cols * px, rows * px, (ctx, W, H) => {
    const r = mulberry(seed);
    ctx.fillStyle = '#0d1017';
    ctx.fillRect(0, 0, W, H);
    const cw = W / cols;
    const ch = H / rows;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const x = i * cw;
        const y = j * ch;
        if (r() < lit) {
          ctx.fillStyle = r() < 0.62 ? warm : cool;
          ctx.globalAlpha = 0.5 + r() * 0.5;
          ctx.fillRect(x + cw * 0.16, y + ch * 0.2, cw * 0.68, ch * 0.6);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = '#151a24';
          ctx.fillRect(x + cw * 0.16, y + ch * 0.2, cw * 0.68, ch * 0.6);
        }
        ctx.fillStyle = '#05070c';
        ctx.fillRect(x, y, cw, 2);
        ctx.fillRect(x, y, 2, ch);
      }
    }
  });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 1.3, roughness: 0.35, metalness: 0.5 }),
  );
  m.name = 'windows';
  return m;
}

/** A glowing sign board. MeshBasicMaterial: it stays bright in any light, like real neon. */
export function sign(text, { w = 3, h = 0.75, color = '#19d3ff', bg = '#07080d', vertical = false, glow = 20, frame = '#1a2030', name = 'sign' } = {}) {
  const W = vertical ? 128 : 512;
  const H = vertical ? 512 : 128;
  const tex = rectTexture(W, H, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (frame) {
      ctx.strokeStyle = frame;
      ctx.lineWidth = 6;
      ctx.strokeRect(4, 4, W - 8, H - 8);
    }
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = glow;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (vertical) {
      ctx.font = `700 ${Math.floor(W * 0.6)}px 'Segoe UI', system-ui, sans-serif`;
      const chars = [...text];
      const step = H / (chars.length + 1);
      chars.forEach((ch, i) => ctx.fillText(ch, W / 2, step * (i + 1)));
    } else {
      let size = Math.floor(H * 0.52);
      ctx.font = `700 ${size}px 'Segoe UI', system-ui, sans-serif`;
      while (ctx.measureText(text).width > W * 0.84 && size > 12) {
        size -= 2;
        ctx.font = `700 ${size}px 'Segoe UI', system-ui, sans-serif`;
      }
      ctx.fillText(text, W / 2, H / 2 + 2);
    }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex }));
  m.name = name;
  return m;
}

/** A flat glowing panel (light box, under-glow, screen). */
export function glowPanel(w, h, color, intensity = 1.6, name = 'glow') {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color }));
  m.material.color.multiplyScalar(intensity);
  m.name = name;
  return m;
}

/** Vertical pipe run with brackets. */
export function pipes(height, x, y, z, r = 0.07, name = 'pipes') {
  const g = new THREE.Group();
  g.name = name;
  const m = STEEL();
  for (const [dx, rr] of [[0, r], [r * 2.6, r * 0.7]]) {
    const p = cylAt(rr, rr, height, m, x + dx, y + height / 2, z, undefined, 10);
    g.add(p);
  }
  for (let i = 1; i < 4; i++) g.add(boxAt(r * 3.4, 0.06, 0.06, m, x + r, y + (height * i) / 4, z));
  return g;
}
// ---- material library (iteration 2): procedural surfaces, shared textures ----
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const texCache = new Map();
function cached(key, make) {
  if (!texCache.has(key)) texCache.set(key, make());
  return texCache.get(key);
}

function grain(ctx, W, H, r, count, alpha, light) {
  for (let i = 0; i < count; i++) {
    const v = Math.floor(r() * 255);
    ctx.fillStyle = light ? `rgba(${v},${v},${v},${alpha})` : `rgba(0,0,0,${alpha * r()})`;
    ctx.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2);
  }
}

/** Painted metal panel: seams, grain, scratches, dirt streaks. */
export function paintedMetal(color, { seams = 4, wear = 0.5, seed = 1, rough = 0.55, metal = 0.35 } = {}) {
  const key = `pm|${color}|${seams}|${wear}|${seed}`;
  const map = cached(key, () =>
    rectTexture(512, 512, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, r, 5000, 0.05, true);
      grain(ctx, W, H, r, 3000, 0.06, false);
      // panel seams with a light bevel below
      for (let i = 1; i < seams; i++) {
        const y = (H * i) / seams;
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(0, y, W, 2);
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        ctx.fillRect(0, y + 2, W, 1);
      }
      for (let i = 1; i < 2; i++) {
        const x = (W * i) / 2;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(x, 0, 2, H);
      }
      // scratches and dirt
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      for (let i = 0; i < 24 * wear; i++) {
        ctx.beginPath();
        const x = r() * W;
        const y = r() * H;
        ctx.moveTo(x, y);
        ctx.lineTo(x + (r() - 0.5) * 60, y + (r() - 0.5) * 14);
        ctx.stroke();
      }
      for (let i = 0; i < 8 * wear; i++) {
        const g = ctx.createRadialGradient(r() * W, r() * H, 4, r() * W, r() * H, 40 + r() * 60);
        g.addColorStop(0, 'rgba(0,0,0,0.10)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
    }),
  );
  const roughMap = cached(key + '|r', () =>
    rectTexture(256, 256, (ctx, W, H) => {
      const r = mulberry(seed + 7);
      ctx.fillStyle = `rgb(${Math.round(rough * 255)},${Math.round(rough * 255)},${Math.round(rough * 255)})`;
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, r, 4000, 0.16, true);
      grain(ctx, W, H, r, 4000, 0.16, false);
    }, false),
  );
  const m = mat(color, { roughness: 1, metalness: metal, name: 'painted-metal' });
  m.map = map;
  m.roughnessMap = roughMap;
  return m;
}

/** Brushed / anodised metal: fine directional streaks. */
export function brushedMetal(color, { rough = 0.34, metal = 0.85, seed = 2, anodised = false } = {}) {
  const key = `bm|${color}|${anodised}|${seed}`;
  const map = cached(key, () =>
    rectTexture(256, 256, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y++) {
        const v = (r() - 0.5) * (anodised ? 10 : 26);
        ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
        ctx.fillRect(0, y, W, 1);
      }
      if (anodised) grain(ctx, W, H, r, 2500, 0.05, true);
    }),
  );
  const roughMap = cached(key + '|r', () =>
    rectTexture(256, 256, (ctx, W, H) => {
      const r = mulberry(seed + 3);
      const base = Math.round(rough * 255);
      ctx.fillStyle = `rgb(${base},${base},${base})`;
      ctx.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y++) {
        const v = Math.round((r() - 0.5) * 40);
        ctx.fillStyle = `rgba(255,255,255,${Math.max(0, v) / 255})`;
        ctx.fillRect(0, y, W, 1);
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0, -v) / 255})`;
        ctx.fillRect(0, y, W, 1);
      }
    }, false),
  );
  const m = mat(color, { roughness: 1, metalness: metal, name: anodised ? 'anodised' : 'brushed-metal' });
  m.map = map;
  m.roughnessMap = roughMap;
  return m;
}

/** Cast concrete: speckle, stains, form seams and tie holes. */
export function concrete(color, { seed = 4, stains = 0.6 } = {}) {
  const key = `cc|${color}|${seed}|${stains}`;
  const map = cached(key, () =>
    rectTexture(512, 512, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, r, 9000, 0.07, true);
      grain(ctx, W, H, r, 9000, 0.09, false);
      for (let i = 0; i < 3; i++) {
        const y = (H * (i + 1)) / 4;
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(0, y, W, 1);
      }
      for (let i = 0; i < 6 * stains; i++) {
        const x = r() * W;
        const y = r() * H;
        const g = ctx.createRadialGradient(x, y, 6, x, y, 50 + r() * 90);
        g.addColorStop(0, 'rgba(0,0,0,0.10)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(40 + r() * (W - 80), 40 + r() * (H - 80), 4, 0, 7);
        ctx.fill();
      }
    }),
  );
  const m = mat(color, { roughness: 0.95, metalness: 0.05, name: 'concrete' });
  m.map = map;
  return m;
}

/** Ceramic floor tiles with grout and per-tile variation. */
export function tiles(color, { n = 8, seed = 6, grout = '#14181d' } = {}) {
  const key = `tl|${color}|${n}|${seed}|${grout}`;
  const map = cached(key, () =>
    rectTexture(512, 512, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = grout;
      ctx.fillRect(0, 0, W, H);
      const s = W / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const v = (r() - 0.5) * 18;
          ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
          ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
          ctx.fillStyle = color;
          ctx.globalAlpha = 0.86;
          ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
          ctx.globalAlpha = 1;
        }
      }
      grain(ctx, W, H, r, 4000, 0.05, false);
    }),
  );
  const m = mat(color, { roughness: 0.4, metalness: 0.1, name: 'tiles' });
  m.map = map;
  return m;
}

/** Composite wood / decking: grain streaks and a couple of knots. */
export function wood(color, { seed = 8, boards = 6 } = {}) {
  const key = `wd|${color}|${seed}|${boards}`;
  const map = cached(key, () =>
    rectTexture(512, 512, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      const bh = H / boards;
      for (let b = 0; b < boards; b++) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(0, b * bh, W, 2);
        for (let i = 0; i < 26; i++) {
          const y = b * bh + r() * bh;
          const v = (r() - 0.5) * 22;
          ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`;
          ctx.fillRect(0, y, W, 1);
        }
        if (r() < 0.5) {
          const kx = r() * W;
          const ky = b * bh + bh / 2;
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.ellipse(kx, ky, 7, 3, 0, 0, 7);
          ctx.fill();
        }
      }
    }),
  );
  const m = mat(color, { roughness: 0.7, metalness: 0.05, name: 'wood' });
  m.map = map;
  return m;
}

/** Convincing architectural glass: transparent with clearcoat reflections. Shared. */
export function glass() {
  return cached('glass', () => {
    const m = new THREE.MeshPhysicalMaterial({
      color: '#a8d8e8',
      transparent: true,
      opacity: 0.14,
      roughness: 0.05,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      reflectivity: 0.6,
      envMapIntensity: 1.6,
      name: 'glass',
    });
    return m;
  });
}

/** Rubber / polymer: matte, slightly mottled. */
export function rubber(color, { seed = 9 } = {}) {
  const key = `rb|${color}|${seed}`;
  const map = cached(key, () =>
    rectTexture(256, 256, (ctx, W, H) => {
      const r = mulberry(seed);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      grain(ctx, W, H, r, 5000, 0.08, true);
      grain(ctx, W, H, r, 5000, 0.08, false);
    }),
  );
  const m = mat(color, { roughness: 0.92, metalness: 0, name: 'rubber' });
  m.map = map;
  return m;
}

/** Rounded box mesh helper. */
export function rbox(w, h, d, radius, material, name, segments = 2) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, radius), material);
  if (name) m.name = name;
  return m;
}

/**
 * Merge static meshes by material into one mesh each (draw-call control).
 * Meshes whose name is in keepNames stay separate (shader parts, clips).
 */
export function mergeStatic(root, keepNames = []) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  const out = new THREE.Group();
  out.name = root.name;
  const collect = (o) => {
    if (o.isMesh && !keepNames.includes(o.name)) {
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const key of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv'].includes(key)) g.deleteAttribute(key);
      }
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      const list = buckets.get(o.material) ?? [];
      list.push(g);
      buckets.set(o.material, list);
    }
    for (const c of o.children) collect(c);
    if (o.isMesh && keepNames.includes(o.name)) out.add(o);
  };
  collect(root);
  for (const [material, geos] of buckets) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    const m = new THREE.Mesh(merged, material);
    m.name = `merged-${material.name || 'surface'}`;
    out.add(m);
  }
  return out;
}
