// Wet asphalt: domain-warped puddles drive roughness, tint and a wet-edge ring; fine grain elsewhere.
import * as THREE from 'three';

export const shader = { format: 1, kind: 'material', name: 'Wet street', tags: ['street', 'wet'] };
export const params = {
  puddles: { type: 'number', default: 0.58, min: 0, max: 1, step: 0.02, label: 'Puddle amount' },
  shine: { type: 'number', default: 0.03, min: 0.01, max: 0.3, step: 0.01, label: 'Puddle roughness' },
  warp: { type: 'number', default: 1.6, min: 0, max: 4, step: 0.1, label: 'Puddle warp' },
};

const FBM = /* glsl */ `
float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
             mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise(p);
    p *= 2.13;
    a *= 0.5;
  }
  return v;
}`;

export default function material(p, { base }) {
  const m = base.clone();
  m.onBeforeCompile = (s) => {
    s.uniforms.uPuddles = { value: p.puddles };
    s.uniforms.uShine = { value: p.shine };
    s.uniforms.uWarp = { value: p.warp };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vWPos;
uniform float uPuddles;
uniform float uShine;
uniform float uWarp;
${FBM}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 wp = vWPos.xz;
// domain warp: two offset fbm fields bend the puddle outlines away from circles
vec2 q = vec2(fbm(wp * 0.35), fbm(wp * 0.35 + vec2(5.2, 1.3)));
vec2 wv = vec2(fbm(wp * 0.35 + uWarp * q + vec2(1.7, 9.2)), fbm(wp * 0.35 + uWarp * q + vec2(8.3, 2.8)));
float pmask = fbm(wp * 0.16 + wv * 1.4);
float puddle = smoothstep(uPuddles, uPuddles + 0.07, pmask);
float edge = smoothstep(uPuddles - 0.06, uPuddles, pmask) * (1.0 - puddle);
float grain = fbm(wp * 2.6);
float streak = fbm(vec2(wp.x * 0.5, wp.y * 6.0));
diffuseColor.rgb *= 0.78 + grain * 0.3 + streak * 0.12;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.45, 0.58, 0.85), puddle * 0.8);
diffuseColor.rgb *= 1.0 - edge * 0.35;`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, uShine + grain * 0.02, puddle);\nroughnessFactor *= 1.0 - edge * 0.25;');
  };
  return m;
}