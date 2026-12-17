// Plasma v2: a magnetically confined energy entity. Two layers share this shader:
// 'shell' is a semi-transparent turbulent envelope (additive, fresnel-weighted, ridged filaments),
// 'core' is the bright internal filament mass. Domain-warped fbm drives deformation and structure.
import * as THREE from 'three';

export const shader = { format: 1, kind: 'material', name: 'Plasma', tags: ['plasma', 'lifeform'] };
export const params = {
  layer: { type: 'select', options: ['shell', 'core'], default: 'shell', label: 'Layer' },
  core: { type: 'color', default: '#12d8ff', label: 'Core' },
  rim: { type: 'color', default: '#ff4fd8', label: 'Rim' },
  speed: { type: 'number', default: 1.4, min: 0, max: 5, step: 0.1 },
  scale: { type: 'number', default: 1.6, min: 0.2, max: 6, step: 0.1, label: 'Turbulence scale' },
  warp: { type: 'number', default: 1.8, min: 0, max: 4, step: 0.1, label: 'Domain warp' },
  turbulence: { type: 'number', default: 0.14, min: 0, max: 0.5, step: 0.01, label: 'Surface deformation (m)' },
  filaments: { type: 'number', default: 1.0, min: 0, max: 3, step: 0.1, label: 'Filaments' },
  glow: { type: 'number', default: 1.3, min: 0.2, max: 4, step: 0.1, label: 'Glow' },
  opacity: { type: 'number', default: 0.85, min: 0, max: 1, step: 0.05, label: 'Opacity' },
};

const NOISE = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod289(i);
  vec4 p = permute(permute(permute(
      i.z + vec4(0.0, i1.z, i2.z, 1.0))
    + i.y + vec4(0.0, i1.y, i2.y, 1.0))
    + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm3(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * snoise(p);
    p *= 2.07;
    a *= 0.5;
  }
  return v * 0.5 + 0.5;
}`;

export default function material(p, { time }) {
  const shell = p.layer === 'shell';
  return new THREE.ShaderMaterial({
    fog: !shell,
    transparent: shell,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: time,
      uCore: { value: new THREE.Color(p.core) },
      uRim: { value: new THREE.Color(p.rim) },
      uSpeed: { value: p.speed },
      uScale: { value: p.scale },
      uWarp: { value: p.warp },
      uTurb: { value: shell ? p.turbulence : p.turbulence * 0.4 },
      uFil: { value: p.filaments },
      uGlow: { value: p.glow },
      uOpacity: { value: p.opacity },
    },
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      uniform float uTime;
      uniform float uSpeed;
      uniform float uScale;
      uniform float uWarp;
      uniform float uTurb;
      varying float vField;
      varying float vRidge;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      ${NOISE}
      void main() {
        vec3 p = position * uScale;
        float t = uTime * uSpeed;
        // domain warp: the field bends its own coordinates, so structure never looks like static noise
        vec3 q = vec3(fbm3(p + vec3(0.0, t * 0.6, t * 0.2)), fbm3(p + vec3(5.2, 1.3, t * 0.45)), fbm3(p + vec3(1.7, 9.2, t * 0.3)));
        vec3 w = vec3(fbm3(p + uWarp * q + vec3(1.3, 2.8, t * 0.7)), fbm3(p + uWarp * q + vec3(8.3, 2.8, t * 0.5)), fbm3(p + uWarp * q + vec3(3.1, 6.2, t * 0.6)));
        float f = fbm3(p + uWarp * w * 0.6);
        vField = f;
        vRidge = 1.0 - abs(fbm3(p * 1.9 + w * 1.6) * 2.0 - 1.0);
        vec3 displaced = position + normal * (f - 0.5) * uTurb;
        vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
        vNormalW = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <fog_pars_fragment>
      uniform vec3 uCore;
      uniform vec3 uRim;
      uniform float uGlow;
      uniform float uOpacity;
      uniform float uFil;
      uniform float uTime;
      varying float vField;
      varying float vRidge;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDir);
        float facing = abs(dot(N, V));
        float fres = pow(1.0 - facing, 2.0);
        float ridge = pow(clamp(vRidge, 0.0, 1.0), 3.0);
        float veins = smoothstep(0.35, 0.85, vField);
        // occasional electric arc: a sparse, fast flicker along the filaments
        float arc = step(0.985, fract(sin(floor(vField * 24.0) + floor(uTime * 18.0)) * 4375.85));
        ${shell
          ? `vec3 col = mix(uCore * 0.22, uCore, veins * 0.7) + uRim * (fres * 1.25 + ridge * 0.75 * uFil);
        col += uRim * arc * 1.5;
        float alpha = clamp(fres * 0.95 + ridge * 0.45 * uFil + veins * 0.06, 0.0, 1.0) * uOpacity;`
          : `vec3 col = uCore * (0.16 + 1.15 * ridge * uFil) + uRim * veins * 0.3;
        col += uCore * arc * 1.4;
        float alpha = clamp(0.35 + ridge * 0.9 + veins * 0.25, 0.0, 1.0) * uOpacity;`}
        col *= uGlow;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
}