# Iteration 3 — Advanced rendering, lighting and plasma visuals: report

Goal: fix the rendering pipeline, not add polygons. Baseline preserved at
`/home/gergo/projects/draum-test.baseline-iter2/`.

## Rendering pipeline investigation (verified from source, not assumed)

- **three.js r187**; renderer: `WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })`.
- **Colour**: `outputColorSpace = SRGBColorSpace`, `toneMapping = ACESFilmicToneMapping`,
  exposure live from `WorldEnvironment.exposure`. Colour management is correct; canvas textures are
  tagged sRGB (roughness maps are linear, fixed this iteration).
- **Shadows**: `shadowMap.enabled`, `PCFShadowMap` (not PCFSoft), 2048 maps, per-light `shadows`/`shadowRange`.
- **Environment**: `WorldEnvironment.environment` is only `'studio'` (a PMREM room) or `'none'`;
  `scene.environment` is overwritten every frame by the engine.
- **Post**: `ScreenEffect` nodes run as an `EffectComposer` chain on a HalfFloat target with 4 samples
  (MSAA). The scene is tone-mapped and converted to display colour *before* the passes, so passes work
  on display-referred colour: **no HDR headroom for pre-tonemap bloom**.
- **No depth or normal buffer** reaches ScreenEffect (only `tDiffuse`) → **SSAO/SSR are not possible**
  through the supported path.
- **No renderer access from game scripts** (`tree.canvas` only) → no custom composer, no PMREMGenerator
  in game code.
- Materials support everything standard (maps, roughness/metalness, clearcoat, envMap per material);
  `onBeforeCompile` shaders extend standard materials; `ShaderMaterial` is for unlit/custom work.

### Capability matrix

| Feature | Status |
| --- | --- |
| PBR materials, maps, roughness/metalness | supported, **was unused (bug), now used** |
| ACES tone mapping, sRGB output, MSAA | supported, used |
| PCF shadows, per-light range | supported, used (tuned) |
| Per-material envMap (equirect) | supported, **new**: procedural city map |
| `scene.environment` studio PMREM | supported, replaced by per-material maps at night |
| ScreenEffect passes (bloom/grade/vignette) | supported, upgraded to two-scale bloom + grade |
| HDR pre-tonemap bloom | **unsupported** (passes are display-referred) |
| SSAO / SSR / depth-normal access | **unsupported** via ScreenEffect; contact decals + env reflections instead |
| Glass transmission (MeshPhysicalMaterial.transmission) | supported by three but not used: costs a transmission pass per frame; alpha+clearcoat+env used |
| Renderer/pixel-ratio access from game code | **unsupported** (canvas only) |
| rAF-driven FPS overlay | implemented (project-local) |
| Quality presets | implemented via node fields + ScreenEffect visibility (project-local) |

## Root causes of the previous flatness

1. **The material library generated textures and never attached them** — every "painted metal / concrete /
   tile / wood" surface was a uniform colour. This was the single biggest cause of "flat materials".
2. Night lighting was a flat hemisphere ambient plus a grey studio environment: no depth, no pools of light.
3. Neon was emissive-only: signs lit nothing around them.
4. Plasma was one opaque sphere with a white core bloomed to a rock.
5. No distance cue: the district ended at a black wall.

## Implemented improvements

- **Materials**: all six procedural surfaces now carry map (+ roughnessMap where sensible, linear colour
  space), cached and shared; brushed/anodised metals get directional streaks; concrete speckle/stains;
  tiles grout + per-tile variation; wood grain + knots. Materials differentiate by grain and response,
  not just base colour (see `material-closeup.png`).
- **Environment reflections**: a procedural equirectangular city map (night: dark sky, horizon neon
  glow, lit windows; day: sky + haze) assigned per material with per-class intensity
  (glass 1.6, metals 1.1, tiles 0.45, paint 0.3…). Metals and the wet street now reflect the city.
- **Lighting rig**: day/night rebuilt in the City script — night: low ambient (0.24), cool moon sun 0.45,
  exposure 1.18; day: ambient 0.62, warm sun 3.0, exposure 1.0, light fog. Six new **sign lights**
  (group `signlight`) make neon illuminate its surroundings; street pools raised; zone lights per café area.
- **Shadows/grounding**: contact-shadow decals (radial alpha planes) under furniture, planters, lamps,
  machines, café sets and rigid bodies (decals ride the bodies); sun shadows kept PCF 2048.
  **SSAO is not implemented** — unsupported through ScreenEffect; decals + env reflections are the
  supported alternative, stated here rather than faked.
- **Wet street**: domain-warped fbm puddles (irregular outlines), near-mirror roughness inside puddles,
  wet-edge darkening ring, grain and streaks outside; reflections come from the env map.
- **Plasma v2** (`shaders/plasma.shader.js`): two layers per entity — a transparent additive **shell**
  (fresnel-weighted, ridged filaments, electric arcs, turbulent deformation) over a bright **core**
  (domain-warped filament mass). No opaque white centre, no faceted silhouette, distinct NPC hues,
  readable in day and night. Collision bodies and movement untouched; deformation is visual-only.
  Motion documented in `plasma-t0..t3.png`.
- **Atmosphere/depth**: merged distant skyline (30 blocks, one draw call, lit-window emissive scaled
  day/night), fog tuned per time of day, post pass adds two-scale bloom + teal-shadow/warm-high grade +
  vignette in a single pass.
- **Quality presets + diagnostics**: `Quality` node cycles low/medium/high with the **Q** key (persisted
  in localStorage): low disables bloom, sun shadows and sign lights and thins fog; medium trims bloom
  radius/range. A rAF-driven `#perf` HUD shows live fps and frame ms for hardware testing.

## Screenshots

`.draum/shots/iteration-3/` — `baseline/` (iteration-2 state, 13 views), `experiments/` (passA–D),
`final/` (19 views at 1920×1080: street/city/café-exterior/café-interior/rooftop × day+night, material
close-up, wet asphalt, plasma close-ups day+night, NPC colours, plasma animation t0–t3). Day shots
verified to show the daytime state (sky, ambient, HUD badge).

## Performance (headless SwiftShader — not hardware)

- High preset, 1280×720: **1,259 draw calls, 96,580 triangles**, render CPU 7.46 ms/frame,
  sim 1.57 ms/tick (88 bodies). "GPU wait" 705 ms is software rasterisation.
- Iteration 2 was 1,236 draw calls / 92k tris / 7.2 ms: the rendering work added ~23 calls (decals,
  skyline, sign-light-free path) and ~0.3 ms CPU.
- Presets: low removes the bloom pass, sun shadows and 6 sign lights (fragment cost drops noticeably);
  medium narrows bloom and shadow range. Per-preset fps **not measured here** (no GPU); the `#perf`
  overlay and `draum dev` on the target machine are the way to measure.

## Regression testing

`draum check` ok, repeatable yes. `draum playtest`: **15 passed** (original 14 + quality-preset cycle).
Day/night, camera, interior and rooftop traversal tests all still pass; nothing weakened.

## Known limitations and unsupported features

- No SSAO/SSR/HDR bloom: ScreenEffect receives a display-referred frame only. Contact decals, env
  reflections and tuned emissives stand in; this is a pipeline limit, not an artistic choice.
- Glass has no refraction; transparency + clearcoat + env reflections only.
- No renderer access: pixel ratio, custom composers and PMREM in game code are out; presets work
  through node fields instead.
- Skyline and decals are static; nothing in the background simulates.
- Canvas textures are 512 px (256 for roughness): close-ups show soft grain.
- The `#perf` overlay counts drawn frames via rAF; in headless runs that equals the tick rate, so its
  numbers are only meaningful on real hardware.

## Remaining visual deficiencies

- Interior ceilings and upper walls still read dark at grazing angles.
- Non-café buildings keep the iteration-2 material set (unchanged by design).
- Plasma shell can desaturate to grey-magenta at some angles under bloom.
- Contact decals are flat ellipses; at very low sun angles real shadows would read better.

## Startup and hardware measurement

```bash
cd /home/gergo/projects/draum-test
draum dev                 # play + watch the #perf overlay (real GPU fps here)
# presets: Q cycles low/medium/high; L toggles day/night
draum check && draum playtest
```

## Assessment

Draum + Skap can carry this graphical direction: the pipeline (ACES, sRGB, MSAA composer, per-material
env maps, onBeforeCompile shaders, ScreenEffect grading) is enough for the intended look, and the
project-local extensions (city env map, contact decals, skyline, presets, FPS overlay) stayed inside the
supported API. What genuinely caps quality here: display-referred post (no HDR bloom), no depth/normal
access (no SSAO/SSR), and no renderer handle from game code. Within those limits this iteration moved
the scene from "dark boxes with neon rectangles" to a lit, reflective, atmospheric neighbourhood with
living plasma entities — measured, not asserted.