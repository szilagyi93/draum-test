// Post v2: two-scale neon bloom (tight + wide), gentle filmic grade (teal shadows, warm highs),
// soft vignette. One pass over the display-referred frame.
import * as THREE from 'three';

export const shader = { format: 1, kind: 'screen', name: 'Neon bloom' };
export const params = {
  threshold: { type: 'number', default: 0.66, min: 0, max: 1, step: 0.02 },
  intensity: { type: 'number', default: 0.85, min: 0, max: 3, step: 0.05 },
  radius: { type: 'number', default: 1, min: 0.2, max: 3, step: 0.1 },
  vignette: { type: 'number', default: 0.38, min: 0, max: 1, step: 0.02 },
  grade: { type: 'number', default: 0.5, min: 0, max: 1, step: 0.05, label: 'Grade amount' },
};

export default function pass(p, { resolution }) {
  return {
    uniforms: {
      uThreshold: { value: p.threshold },
      uIntensity: { value: p.intensity },
      uRadius: { value: p.radius },
      uVignette: { value: p.vignette },
      uGrade: { value: p.grade },
      uResolution: resolution,
    },
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uThreshold;
      uniform float uIntensity;
      uniform float uRadius;
      uniform float uVignette;
      uniform float uGrade;
      uniform vec2 uResolution;
      varying vec2 vUv;
      vec3 bright(vec2 uv, float r) {
        vec2 px = (uRadius * r) / uResolution;
        vec3 acc = vec3(0.0);
        const int N = 8;
        for (int i = 0; i < N; i++) {
          float fi = float(i);
          float a = fi * 2.39996 + r;
          vec2 off = vec2(cos(a), sin(a)) * (1.5 + fi * 1.9) * px;
          acc += max(texture2D(tDiffuse, uv + off).rgb - vec3(uThreshold), vec3(0.0));
          acc += max(texture2D(tDiffuse, uv - off).rgb - vec3(uThreshold), vec3(0.0));
        }
        return acc / float(N * 2);
      }
      void main() {
        vec4 base = texture2D(tDiffuse, vUv);
        vec3 glow = bright(vUv, 1.0) * 0.6 + bright(vUv, 3.2) * 0.55;
        vec3 col = base.rgb + glow * uIntensity;
        // grade: cool the shadows, warm the highlights, a touch of contrast
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 shadowTint = vec3(0.02, 0.05, 0.09);
        vec3 highTint = vec3(1.03, 1.0, 0.96);
        col += shadowTint * (1.0 - smoothstep(0.0, 0.35, luma)) * uGrade;
        col *= mix(vec3(1.0), highTint, smoothstep(0.55, 1.0, luma) * uGrade);
        col = mix(vec3(luma), col, 1.0 + uGrade * 0.12);
        float d = length((vUv - 0.5) * vec2(1.55, 1.0)) * 1.25;
        col *= 1.0 - uVignette * smoothstep(0.55, 1.15, d);
        gl_FragColor = vec4(col, base.a);
      }`,
  };
}