# Plasma City — TPS technology prototype

A playable third-person cyberpunk neighbourhood of plasma lifeforms, built with Draum (engine + CLI)
and Skap (assets). Independent experiment; nothing is migrated from Neon District.

## Start it

```bash
cd /home/gergo/projects/draum-test
draum dev          # the studio: play it live in a browser (http://127.0.0.1:3090)
```

Or headless / automated:

```bash
draum check                                  # every file, scene, asset, shader + a 2 s run
draum run --seconds 6 --hold forward         # scripted play
draum see --at 1,4 --camera 14,10,20:-6,4,4  # screenshots from any angle
draum playtest                               # the automated tests below
draum build && npx serve dist                # static build
```

Asset tooling (from the game folder): `draum skap render assets/<name>.asset.js --views front,iso`,
`draum skap check assets/<name>.asset.js`.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrows / left stick | camera-relative movement |
| Mouse (click to capture) or drag | free camera rotation |
| Wheel | camera distance (2.2–10 m) |
| Space | jump · Shift sprint |
| L | night / day |

## What is in the neighbourhood

One 84 × 84 m block: a wet main street with sidewalks, crosswalk and glowing curbs, and eight places —
a furnished charging café (interior reachable through the door, roof terrace over the west stairs),
the Helix residential tower (setback block, balconies, roof garden over three switchback stair flights),
the FAB-7 workshop (lit interior behind a half-open roller door, roof over an external ramp),
a neon market hall with six stalls, a noodle bar, a clinic with a roof helipad, and a public garden
with a pond, benches and bioluminescent trees. Rooftops are walkable; crates and barrels are rigid
bodies you can push; five plasma NPCs wander local areas.

Sky, fog and light rig flip with L (the City script owns background/fog because WorldEnvironment
applies them once, at entry).

## Assets (all Skap, all `draum skap check` ok)

`cafe`, `tower`, `workshop`, `market`, `noodlebar`, `clinic` (buildings), `stair`, `ramp` (modular
access), `lamp`, `tree`, `planter`, `bench`, `crate`, `barrel`, `acunit`, `holopillar`, `vending`
(props), plus `cyberkit.js`: the shared kit (panels, window-band and sign canvas textures, neon)
that keeps the architectural language consistent. Shaders: `plasma` (turbulent lifeform surface),
`wet-street` (puddle mask driving roughness), `neon-bloom` (threshold bloom + vignette screen pass).

## Validation

- `draum check`: ok, `repeatable: yes`.
- `draum playtest`: 10/10 — street walk + jump, mouse-look, wheel distance, café entry/exit,
  café roof via west stairs, workshop roof via ramp, tower roof via switchback stairs,
  crate pushing, NPC wandering, day/night flip.
- Screenshots in `.draum/shots/` (street, wide, day, café interior, café roof, tower roof, market).

## Performance (measured, not assumed)

Headless CLI on this machine (software WebGL — SwiftShader, **no physical GPU present**):

- ticks: 0.55 ms/tick (scripts 0.26, physics 0.29), 328 nodes, 71 bodies → simulation is ~3% of a 60 Hz budget.
- frames at 1280×720: 876–1,582 draw calls and 30k–50k triangles; render CPU 5.5–6.8 ms/frame.
- "GPU wait" 450–530 ms/frame is SwiftShader rasterising on the CPU; it says nothing about real hardware.

On an RTX 5060 Ti the triangle load (≈35k) is trivial; the draw-call count (~1–1.6k) is the thing to
watch, and three.js submits that in a few ms of CPU. Expected comfortably above 60 fps, but **not
measured here**: this environment has no GPU WebGL context. To measure for real, run `draum dev` on
the target machine and watch the frame time, or add a frame-time HUD there.

## Known limitations

- No GPU here, so the 60 fps target is argued from measured CPU/draw-call numbers, not measured fps.
- The character controller's autostep is unreliable over ~0.1–0.45 m lips approached from a slope;
  every stair/ramp/roof junction in this city is therefore built flush (slope tops meet platform
  tops exactly) and routes cross parapets only through designed gaps. Narrow stairs with lips will
  trap a player — widen or flush them if you add any.
- NPCs and the player pass through each other by design (different collision layers); NPCs stop at
  nothing but the world, so they can walk through stalls' visual meshes (stalls have no collision).
- Furniture inside buildings (café tables, stall counters) is visual only — the plasma passes through.
- Signs are canvas textures with Latin text only; headless Chromium here may lack CJK fonts, so CJK
  glyphs would render as boxes.
- No bloom tuning per light: one threshold bloom over the whole frame; very bright emissives wash to
  white at the core (the plasma deliberately reads this way).
- Day mode keeps the neon and lit windows on (stylised night-city look in daylight).
- Playtests drive the camera-relative WASD bot; they do not test mouse-drag feel by hand.