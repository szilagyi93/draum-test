# Iteration 2 — Charge Café: report

Goal: find the visual quality ceiling of Skap + Draum by concentrating effort on one building.
Baseline preserved at `/home/gergo/projects/draum-test.baseline-iter1/` (full copy of iteration-1 sources).

## Architectural and artistic decisions

- **Composition**: the café is a two-storey block with a plinth, corner columns with base/cap details,
  a recessed storefront behind a brushed-metal portal, a protruding inter-storey band with a warm cove
  line, a recessed upper window band screened by vertical fins, and a parapet with coping. The silhouette
  reads as base / body / band / lantern / crown instead of one box.
- **Hierarchy**: the sign assembly (backing + emissive face + neon tube frame + brackets + plasma emblem)
  and the recessed entrance with canopy are the two focal points; everything else recedes.
- **Identity**: the rooftop charge well — basin ring, radiating floor conduits, inlay ring and a plasma
  orb (plasma shader) — is the café's signature, repeated in the floor inlay inside.
- **Palette discipline**: deep teal-slate painted metal, brushed/anodised aluminium, one warm interior
  family (amber coves, pendants, under-glows) against cool exterior accents (cyan/magenta). Neon is used
  as architecture (cove lines, tube frames, louvre glows), not as scattered decoration.
- **Plasma-civilisation details**: levitation-ring seats with warm cushion discs, charging pods with coil
  rings and cradles, nutrient dispensers with drip trays, jar shelves with lit contents, threshold glow ring.

## Implemented improvements (three visual passes)

1. **Pass 1 — geometry/materials**: full asset rewrite (facade layering, portal, canopy, fins, sign
   assembly, service details, complete interior, rooftop terrace) on a new procedural material library.
2. **Pass 2 — integrated review**: in-game screenshots exposed a black attic band, bare east wall,
   missing door leaf, over-warm decking; fixed (attic glow strips, east louvres + side sign + downpipe,
   hinged open glass door leaf, cooler composite wood), exterior café sets added, interior/roof collision added.
3. **Pass 3 — light and materials**: interior relit (cove/pendant emissives raised, ceiling lightened,
   two extra zone lights), tiles/panels lightened so material grain reads, attic doubled, orb turbulence
   raised; seating layout re-spaced so circulation is clear.

## New and modified assets

- New: `assets/shrub.asset.js`, `assets/fern.asset.js`, `assets/cafe-set.asset.js` (bistro table, ring
  seats, charging bollard).
- Modified: `assets/cafe.asset.js` (rebuilt), `assets/tree.asset.js` (branched, layered clusters, sparse
  blossoms), `assets/planter.asset.js` (concrete + rim + drainage glow + planting), `assets/cyberkit.js`
  (material library + `rbox` + `mergeStatic`).
- Scene: café stairs widened (1.6–1.85 m), landing deepened; collision added for interior furniture,
  roof planters/bench/well and exterior sets; café-set placements; two extra café zone lights.

## Material and texture techniques

- Procedural canvas textures with a shared cache (texture reuse): painted metal (panel seams, grain,
  scratches, dirt blotches), brushed/anodised metal (directional streaks), concrete (speckle, stains,
  form seams, tie holes), ceramic tiles (grout + per-tile variation), composite wood (grain + knots),
  rubber. Each carries a matching roughness map so surfaces vary across a face.
- Glass is `MeshPhysicalMaterial` (transparent, clearcoat, ior, env reflections) — alpha transparency plus
  environment reflections; three's transmission pass is not used (see limitations).
- `mergeStatic()` merges static geometry per material after the build: the café is 33 draw calls instead
  of ~300 separate meshes. Shader-targeted parts are kept separate via `keepNames` (the well orb).

## Lighting techniques

- Emissive cove strips (band, roof parapet, pergola, ceiling perimeter), pendant rings, under-counter and
  under-bar glows, dispenser/pod/status panels, attic glow behind the upper glass.
- Zone omni lights (no shadows): hall, counter, pendants, roof; the sun owns shadows.
- Bloom kept restrained (threshold 0.72, intensity 0.7) so emissives glow without washing out.

## Screenshots

- Baseline: `.draum/shots/iteration-2/baseline/` (13 views, 1920×1080).
- Final: `.draum/shots/iteration-2/final/` (same 13 camera positions and lighting conditions).
- Working passes: `.draum/shots/iteration-2/pass2/`, `pass3-*.png`, skap renders in `.skap/renders/`.

## Performance

| | iteration 1 | iteration 2 |
| --- | --- | --- |
| café asset | 1,138 tris / 56 meshes / 21 mats / 5 tex (1.1 MB) | 35,802 tris / 33 draw calls / 33 mats / 9 tex (3.0 MB) |
| whole scene, 1280×720 | 876–1,582 draw calls, 30–50k tris | 1,236 draw calls, 92k tris |
| render CPU / frame | 5.5–6.8 ms | 7.2 ms |
| simulation | 0.55 ms/tick | 1.77 ms/tick (88 bodies vs 71) |
| GPU wait (headless) | 450–530 ms | 523 ms |

All GPU numbers are SwiftShader software rendering on this machine (no physical GPU): the "GPU wait"
figures say nothing about hardware. On real hardware the triangle load (~92k) and draw calls (~1.2k)
are within a 5060 Ti's comfort zone; 60 fps is expected but **not measured here** — measure with
`draum dev` on the target machine.

## Playtest results

`draum playtest`: **14 passed** — the original 10 unchanged, plus four café tests: counter blocks the
player, walking around furniture, roof traversed both directions, camera usable inside the café.
`draum check`: ok, repeatable yes.

## Known limitations and remaining deficiencies

- No light transmission/refraction in glass: transparency is alpha + env reflection only; interiors read
  through glass but do not refract.
- Merged static geometry loses per-part names, so shader overrides are limited to kept parts (the orb).
- Canvas textures are 512 px: material grain softens in extreme close-ups.
- Interior ceiling coffers and pendants read mainly as emissive shapes; without local lights they stay dim.
- NPCs still pass through each other and through low furniture by design; café pods/bar have collision but
  ring seats and tables (except two) are walk-through visual objects.
- The autostep limitation from iteration 1 still governs design: stair/roof junctions must stay flush.
- Day mode still keeps emissives on (stylised); the café itself now carries the daytime read with geometry.

## Startup

```bash
cd /home/gergo/projects/draum-test
draum dev            # play it: http://127.0.0.1:3090
draum check && draum playtest
draum skap render assets/cafe.asset.js --views front,iso
```

## Honest assessment of Skap and Draum from this iteration

- Skap's plain-three.js asset model scales well to complex buildings: procedural canvas textures,
  RoundedBoxGeometry, merged geometry and a shared helper module made a 35k-triangle, 33-draw-call
  building practical to author and iterate. Render-and-look loops caught every geometry bug (misplaced
  bands, floating strips, self-intersecting furniture).
- Draum integrated the rebuild without engine changes; its physics/character controller is reliable on
  flush geometry but its autostep is not, which shaped level design as much as art did.
- What the pair did not give: real refraction, per-part shader overrides on merged meshes, or a hardware
  GPU to measure against in this environment.