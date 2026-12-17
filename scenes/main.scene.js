import { EchoFight } from '../scripts/echo-fight.js';
import { blocks, HALF, walls } from '../scripts/district.js';
import { Megacity } from '../scripts/megacity.js';
// Plasma City: a compact cyberpunk neighbourhood. Street along X, buildings on both sides,
// rooftops reached by external stairs and a ramp. All models are skap assets in assets/.
import {
  node,
  Node3D,
  StaticBody3D,
  RigidBody3D,
  CollisionShape3D,
  MeshInstance3D,
  DirectionalLight3D,
  OmniLight3D,
  WorldEnvironment,
  Asset,
  ScreenEffect,
} from 'draum';
import { City } from '../scripts/city.js';
import { PlasmaPlayer } from '../scripts/plasma_player.js';
import { PlasmaNPC } from '../scripts/npc.js';
import { PlasmaCamera } from '../scripts/plasma_camera.js';
import { Skyline } from '../scripts/skyline.js';
import { Quality } from '../scripts/quality.js';
import { Brain } from '../scripts/brain.js';
import { VoiceManager } from '../scripts/voice-manager.js';
import { DialogueUI } from '../scripts/dialogue-ui.js';
import { ObservatoryUI } from '../scripts/observatory-ui.js';
import { ChargingStation } from '../scripts/charging-station.js';
import { decalMaterial } from '../scripts/shadows.js';

// ---- helpers ---------------------------------------------------------------

const slab = (size, position, material, extra = {}) =>
  node(MeshInstance3D, { mesh: { shape: 'box', size }, position, material, ...extra });

// collision-only static body from box parts: [size, offset] pairs relative to the body position
const solid = (name, position, parts) =>
  node(StaticBody3D, { name, position }, parts.map(([size, offset]) => node(CollisionShape3D, { shape: 'box', size, position: offset })));

// collision-only body with a mesh child (walls you can see)
const wallWithMesh = (name, position, size, material) =>
  node(StaticBody3D, { name, position }, [
    node(CollisionShape3D, { shape: 'box', size }),
    slab(size, [0, 0, 0], material),
  ]);

const lightStrip = (size, position, color, intensity = 1.8) =>
  slab(size, position, { color: '#0a0a12', emissive: color, emissiveIntensity: intensity, roughness: 0.4 });

// a stair flight: visual asset plus the slope collision under it
const flight = (name, x, zBottom, zTop, yBottom, rise, run, width, flip) => {
  const angle = Math.atan2(rise, run) * (zTop < zBottom ? 1 : -1);
  return [
    node(Asset, { name: name + 'Model', src: 'assets/stair.asset.js', params: { rise, run, width }, position: [x, yBottom, (zBottom + zTop) / 2], rotation: [0, flip ? Math.PI : 0, 0] }),
    node(StaticBody3D, {
      name,
      position: [x, (yBottom + yBottom + rise) / 2 - 0.14, (zBottom + zTop) / 2],
      rotation: [angle, 0, 0],
    }, [node(CollisionShape3D, { shape: 'box', size: [width, 0.25, Math.hypot(run, rise)] })]),
  ];
};

const landing = (name, position, size) =>
  node(StaticBody3D, { name, position }, [
    node(CollisionShape3D, { shape: 'box', size }),
    slab(size, [0, 0, 0], { color: '#2b3040', roughness: 0.6, metalness: 0.4 }),
  ]);

// ---- shared materials -------------------------------------------------------

const MAT = {
  concrete: { color: '#262a33', roughness: 0.92 },
  darkPanel: { color: '#181c26', roughness: 0.75, metalness: 0.25 },
  steel: { color: '#3a4152', roughness: 0.45, metalness: 0.7 },
};

// ---- asset variants named at the top level so they load with the game --------

const CAFE = { src: 'assets/cafe.asset.js' };
const TOWER = { src: 'assets/tower.asset.js' };
const WORKSHOP = { src: 'assets/workshop.asset.js' };
const MARKET = { src: 'assets/market.asset.js', rotation: [0, Math.PI, 0] };
const NOODLE = { src: 'assets/noodlebar.asset.js', rotation: [0, Math.PI, 0] };
const CLINIC = { src: 'assets/clinic.asset.js' };
const LAMP_N = { src: 'assets/lamp.asset.js' };
const LAMP_S = { src: 'assets/lamp.asset.js', rotation: [0, Math.PI, 0] };
const TREE = { src: 'assets/tree.asset.js' };
const PLANTER = { src: 'assets/planter.asset.js' };
const BENCH = { src: 'assets/bench.asset.js' };
const ACUNIT = { src: 'assets/acunit.asset.js' };
const HOLO = { src: 'assets/holopillar.asset.js', params: { text: 'SYNTH NOODLES' } };
const HOLO2 = { src: 'assets/holopillar.asset.js', params: { text: 'CHARGE ZONE', color: '#19d3ff' } };
const VENDING = { src: 'assets/vending.asset.js' };
const VENDING_S = { src: 'assets/vending.asset.js', rotation: [0, Math.PI, 0] };
const CRATE = { src: 'assets/crate.asset.js' };
const BARREL = { src: 'assets/barrel.asset.js' };

// soft contact-shadow decal under an object
const decal = (name, size, position, opacity = 0.5) =>
  node(MeshInstance3D, { name, mesh: { shape: 'plane', size }, position, material: decalMaterial(opacity), shadows: false });

// Two express lanes over the road. No physics bodies or extra shadow lights.
function courier(name, direction, stripe) {
  return node(Node3D, { name, rotation: [0, direction < 0 ? Math.PI : 0, 0] }, [
    slab([2.9, 0.56, 1.18], [0, 0, 0], MAT.darkPanel),
    slab([1.54, 0.34, 1], [0.27, 0.42, 0], MAT.darkPanel),
    lightStrip([0.04, 0.21, 0.91], [1.05, 0.4, 0], '#63caff'),
    lightStrip([0.04, 0.11, 1], [1.46, 0.08, 0], '#bfffff'),
    lightStrip([0.04, 0.14, 1], [-1.46, 0.08, 0], '#ff274f'),
    ...[-1, 1].flatMap(side => [
      lightStrip([2.6, 0.075, 0.04], [0, 0, side * 0.6], stripe),
      slab([1.6, 0.27, 0.38], [-0.52, -0.17, side * 0.77], MAT.darkPanel),
      lightStrip([1.3, 0.055, 0.2], [-0.52, -0.32, side * 0.77], stripe),
    ]),
  ]);
}

export default node(Node3D, { name: 'Main' }, [
  // AI systems first: the shared LLM client + inference queue + Observatory, and
  // the two overlays. NPCs reach them through tree.find('Brain').
  node(Brain, { name: 'Brain' }),
  node(VoiceManager, { name: 'Voice' }),
  node(DialogueUI, { name: 'Dialogue' }),
  node(ObservatoryUI, { name: 'ObservatoryUI' }),
  node(City, { name: 'City' }),
  node(EchoFight, { name: 'EchoFight' }),
  courier('AirFreight', 1, '#ffb840'),
  courier('NightCab', -1, '#ff408a'),
  courier('MedEvac', -1, '#48ffce'),
  node(Quality, { name: 'Quality' }),
  node(Megacity, { name: 'Megacity' }),
  ...blocks.map((b, i) => solid('Block' + i, [b.x, 0, b.z],
    walls(b).map(([x, y, z, w, h, d]) => [[w, h, d], [x, y, z * b.front]]))),
  node(Skyline, { name: 'Skyline' }),
  node(WorldEnvironment, {
    name: 'World',
    background: '#05070f',
    ambientColor: '#31406e',
    ambientEnergy: 0.35,
    groundColor: '#141021',
    environment: 'studio',
    environmentIntensity: 0.35,
    exposure: 1.05,
  }),
  node(DirectionalLight3D, {
    name: 'Sun',
    direction: [-0.45, -1, -0.55],
    energy: 0.5,
    color: '#8fb4ff',
    shadows: true,
    shadowRange: 20,
  }),

  // neon fills (no shadows: the sun owns them)
  node(OmniLight3D, { name: 'MarketGlow', position: [-14, 4.2, 8], color: '#ff4fd8', energy: 22, range: 17 }),
  node(OmniLight3D, { name: 'CafeGlow', position: [-16, 3.4, -5.8], color: '#22d8ff', energy: 15, range: 13 }),
  node(OmniLight3D, { name: 'NoodleGlow', position: [18, 3, 6.2], color: '#ffaa44', energy: 15, range: 13 }),
  node(OmniLight3D, { name: 'TowerGlow', position: [-2.5, 8, -6.2], color: '#7a5cff', energy: 11, range: 15 }),
  node(OmniLight3D, { name: 'ClinicGlow', position: [25, 4, -6.2], color: '#44ff88', energy: 9, range: 11 }),
  node(OmniLight3D, { name: 'StreetGlowW', position: [-24, 5, 0], color: '#3aa0ff', energy: 13, range: 18, groups: ['streetglow'] }),
  node(OmniLight3D, { name: 'CafeInterior', position: [-16, 4.5, -11], color: '#ffd9a0', energy: 55, range: 15 }),
  node(OmniLight3D, { name: 'WorkshopInterior', position: [11, 4, -11], color: '#ffcf9a', energy: 24, range: 11 }),
  node(OmniLight3D, { name: 'NoodleInterior', position: [18, 2.6, 10.5], color: '#ff8a5e', energy: 14, range: 7 }),
  node(OmniLight3D, { name: 'StreetGlowE', position: [24, 5, 0], color: '#3aa0ff', energy: 13, range: 18, groups: ['streetglow'] }),

  // ---- ground, street, sidewalks -------------------------------------------
  node(StaticBody3D, { name: 'Ground', position: [0, -0.5, 0] }, [
    node(CollisionShape3D, { shape: 'box', size: [2 * HALF + 2, 1, 2 * HALF + 2] }),
    node(MeshInstance3D, {
      mesh: { shape: 'box', size: [2 * HALF + 2, 1, 2 * HALF + 2] },
      material: { color: '#14161d', roughness: 0.55 },
      shader: 'shaders/wet-street.shader.js',
      params: { puddles: 0.6, shine: 0.07 },
    }),
  ]),
  node(StaticBody3D, { name: 'SidewalkN', position: [0, 0, -6] }, [
    node(CollisionShape3D, { shape: 'box', size: [152, 0.3, 3] }),
    slab([152, 0.3, 3], [0, 0, 0], MAT.concrete),
  ]),
  node(StaticBody3D, { name: 'SidewalkS', position: [0, 0, 6] }, [
    node(CollisionShape3D, { shape: 'box', size: [152, 0.3, 3] }),
    slab([152, 0.3, 3], [0, 0, 0], MAT.concrete),
  ]),
  lightStrip([152, 0.06, 0.12], [0, 0.17, -4.55], '#19d3ff', 1.2),
  lightStrip([152, 0.06, 0.12], [0, 0.17, 4.55], '#19d3ff', 1.2),
  ...[-3.2, -1.6, 0, 1.6, 3.2].map((z) =>
    slab([2.2, 0.02, 0.4], [0, 0.012, z], { color: '#5d7480', emissive: '#4a6472', emissiveIntensity: 0.18, roughness: 0.6 }),
  ),
  lightStrip([0.12, 0.02, 8], [-15.2, 0.02, 11], '#ff4fd8', 0.8),
  lightStrip([0.12, 0.02, 8], [-12.8, 0.02, 11], '#ff4fd8', 0.8),

  // district boundary walls
  ...[
    ['WallN', [0, 1.5, -HALF], [2 * HALF + 1, 3, 1]],
    ['WallS', [0, 1.5, HALF], [2 * HALF + 1, 3, 1]],
    ['WallW', [-HALF, 1.5, 0], [1, 3, 2 * HALF + 1]],
    ['WallE', [HALF, 1.5, 0], [1, 3, 2 * HALF + 1]],
  ].map(([name, position, size]) =>
    node(StaticBody3D, { name, position }, [
      node(CollisionShape3D, { shape: 'box', size }),
      slab(size, [0, 0, 0], MAT.darkPanel),
      lightStrip([size[0] === 1 ? 0.12 : size[0], 0.08, size[2] === 1 ? 0.12 : size[2]], [0, 1.54, 0], '#ff4fd8', 0.9),
    ]),
  ),

  // ---- charging café (x -21..-11, z -16..-7, h 7.2) --------------------------
  solid('CafeSolid', [-16, 0, -11.5], [
    [[3.7, 7.2, 0.3], [-3.15, 3.6, 4.5]],
    [[3.7, 7.2, 0.3], [3.15, 3.6, 4.5]],
    [[2.6, 4.2, 0.3], [0, 5.1, 4.5]],
    [[10, 7.2, 0.3], [0, 3.6, -4.5]],
    [[0.3, 7.2, 9], [-5, 3.6, 0]],
    [[0.3, 7.2, 9], [5, 3.6, 0]],
    [[10, 0.3, 9], [0, 7.05, 0]],
    [[10, 0.45, 0.2], [0, 7.42, -4.4]],
    [[10, 0.45, 0.2], [0, 7.42, 4.4]],
    [[0.2, 0.45, 6.6], [-4.9, 7.42, -12.7]],
    [[0.2, 0.45, 9], [4.9, 7.42, 0]],
  ]),
  node(Asset, {
    name: 'Cafe',
    ...CAFE,
    position: [-16, 0, -11.5],
    materials: {
      'well-orb': {
        shader: 'shaders/plasma.shader.js',
        params: { core: '#19e3ff', rim: '#7adfff', speed: 0.9, scale: 2.6, turbulence: 0.16, glow: 1.0 },
      },
    },
  }),

  // café roof stair (west side): two flights + landing + top platform
  ...flight('CafeStair1', -23.75, -7.8, -15, 0, 3.6, 7.2, 1.6, true),
  ...flight('CafeStair2', -22.0, -15, -7.0, 3.6, 3.6, 8.0, 1.85, false),
  landing('CafeLanding', [-23.2, 3.475, -15.8], [3.2, 0.25, 1.8]),

  // ---- helix tower (x -7..2, z -16..-7, h 12.6) ------------------------------
  // Helix service gate. Flush reader and recessed floor bars leave the doorway clear.
  slab([0.64, 1.15, 0.18], [-4.25, 1.55, -6.73], MAT.darkPanel),
  lightStrip([0.48, 0.32, 0.035], [-4.25, 1.76, -6.62], '#ff436e'),
  ...[0, 1, 2].map(i => lightStrip([0.33 - i * 0.07, 0.035, 0.035], [-4.29, 1.44 - i * 0.09, -6.62], '#ffbb50')),
  ...[-1, 1].flatMap(side => [
    lightStrip([0.055, 2.85, 0.05], [-2.5 + side * 1.34, 1.58, -6.76], '#ff436e'),
    lightStrip([0.055, 0.014, 1.55], [-2.5 + side * 1.34, 0.165, -5.93], '#ff436e'),
  ]),
  ...[0, 1, 2, 3].map(i => lightStrip([0.92 + i * 0.28, 0.016, 0.06], [-2.5, 0.165, -6.58 + i * 0.36], '#ffbb50')),
  solid('TowerSolid', [-2.5, 0, -11.5], [
    [[3.2, 6.3, 0.3], [-2.9, 3.15, 4.5]],
    [[3.2, 6.3, 0.3], [2.9, 3.15, 4.5]],
    [[2.6, 3.3, 0.3], [0, 4.65, 4.5]],
    [[9, 6.3, 0.3], [0, 3.15, -4.5]],
    [[0.3, 6.3, 9], [-4.5, 3.15, 0]],
    [[0.3, 6.3, 9], [4.5, 3.15, 0]],
    [[9, 0.3, 9], [0, 6.3, 0]],                                    // terrace slab
    [[7.2, 6.15, 0.3], [0, 9.525, 3.45]],                            // upper walls
    [[7.2, 6.15, 0.3], [0, 9.525, -3.45]],
    [[0.3, 6.15, 7.2], [-3.45, 9.525, 0]],
    [[0.3, 6.15, 7.2], [3.45, 9.525, 0]],
    [[7.5, 0.3, 7.5], [0, 12.45, 0]],                               // roof slab
    [[6.85, 0.45, 0.15], [-2.825, 12.82, -3.68]],                     // roof parapets (gap at the stair access)
    [[7.5, 0.45, 0.15], [0, 12.82, 3.68]],
    [[0.15, 0.45, 7.5], [-3.68, 12.82, 0]],
    [[0.15, 0.45, 7.5], [3.68, 12.82, 0]],
  ]),
  node(Asset, { name: 'Tower', ...TOWER, position: [-2.5, 0, -11.5] }),

  // tower roof stair (east side): three flights + two landings + top platform
  ...flight('TowerStair1', 2.85, -7.6, -15.6, 0, 4.2, 8, 1.85, true),
  ...flight('TowerStair2', 4.35, -15.6, -7.6, 4.2, 4.2, 8, 1.85, false),
  ...flight('TowerStair3', 2.85, -7.6, -15.6, 8.4, 4.2, 8, 1.85, true),
  landing('TowerLanding1', [3.4, 4.075, -16.3], [3.2, 0.25, 1.4]),
  landing('TowerLanding2', [3.6, 8.275, -6.9], [3.6, 0.25, 1.4]),
  landing('TowerTopPlatform', [2.25, 12.475, -16.4], [3.3, 0.25, 1.6]),

  // ---- industrial workshop (x 5..17, z -16..-7, h 6) --------------------------
  solid('WorkshopSolid', [11, 0, -11.5], [
    [[4, 6, 0.3], [-4, 3, 4.5]],
    [[3, 6, 0.3], [4.5, 3, 4.5]],
    [[5, 1.8, 0.3], [0, 5.1, 4.5]],
    [[12, 6, 0.3], [0, 3, -4.5]],
    [[0.3, 6, 9], [-6, 3, 0]],
    [[0.3, 6, 9], [6, 3, 0]],
    [[12, 0.3, 9], [0, 5.85, 0]],
    [[12, 0.45, 0.2], [0, 6.22, -4.4]],
    [[12, 0.45, 0.2], [0, 6.22, 4.4]],
    [[0.2, 0.45, 9], [-5.9, 6.22, 0]],
    [[0.2, 0.45, 7.4], [5.9, 6.22, -10.7]],
  ]),
  node(Asset, { name: 'Workshop', ...WORKSHOP, position: [11, 0, -11.5] }),

  // ramp up to the workshop roof (east side)
  node(StaticBody3D, { name: 'WorkshopRamp', position: [18.6, 2.86, -10.2], rotation: [Math.atan2(6, 10.8), 0, 0] }, [
    node(CollisionShape3D, { shape: 'box', size: [2.8, 0.25, 12.35] }),
  ]),
  node(Asset, { name: 'WorkshopRampModel', src: 'assets/ramp.asset.js', position: [18.6, 0, -10.2], rotation: [0, Math.PI, 0] }),
  landing('WorkshopTopLanding', [18.4, 5.875, -16.4], [3.6, 0.25, 1.6]),

  // ---- clinic (x 21..29, z -14..-7, h 8) --------------------------------------
  solid('ClinicSolid', [25, 0, -10.5], [
    [[3, 8, 0.3], [-2.5, 4, 3.5]],
    [[2.6, 8, 0.3], [2.7, 4, 3.5]],
    [[2.4, 5.2, 0.3], [0.2, 5.4, 3.5]],
    [[8, 8, 0.3], [0, 4, -3.5]],
    [[0.3, 8, 7], [-4, 4, 0]],
    [[0.3, 8, 7], [4, 4, 0]],
    [[8, 0.3, 7], [0, 7.85, 0]],
  ]),
  node(Asset, { name: 'Clinic', ...CLINIC, position: [25, 0, -10.5] }),

  // ---- neon marketplace (x -21..-7, z 7..17, canopy h 5) ------------------------
  solid('MarketSolid', [-14, 0, 12], [
    [[14, 0.35, 10], [0, 4.85, 0]],
    [[0.4, 5, 0.4], [-6.5, 2.5, -4.5]],
    [[0.4, 5, 0.4], [0, 2.5, -4.5]],
    [[0.4, 5, 0.4], [6.5, 2.5, -4.5]],
    [[0.4, 5, 0.4], [-6.5, 2.5, 4.5]],
    [[0.4, 5, 0.4], [6.5, 2.5, 4.5]],
    [[14, 5, 0.3], [0, 2.5, 5]],
    [[0.3, 1.1, 10], [-6.85, 0.55, 0]],
    [[0.3, 1.1, 10], [6.85, 0.55, 0]],
  ]),
  node(Asset, { name: 'Market', ...MARKET, position: [-14, 0, 12] }),

  // ---- noodle bar (x 14..22, z 7..14, h 4.5) ------------------------------------
  solid('NoodleSolid', [18, 0, 10.5], [
    [[2, 4.5, 0.3], [-3, 2.25, -3.5]],
    [[2, 4.5, 0.3], [3, 2.25, -3.5]],
    [[4, 0.9, 0.3], [0, 0.45, -3.5]],
    [[4, 1.9, 0.3], [0, 3.55, -3.5]],
    [[8, 4.5, 0.3], [0, 2.25, 3.5]],
    [[0.3, 4.5, 7], [-4, 2.25, 0]],
    [[0.3, 4.5, 7], [4, 2.25, 0]],
    [[8, 0.3, 7], [0, 4.35, 0]],
  ]),
  node(Asset, { name: 'NoodleBar', ...NOODLE, position: [18, 0, 10.5] }),

  // ---- public garden (x -5..11, z 7..19) ----------------------------------------
  node(Node3D, { name: 'Garden', position: [3, 0, 13] }, [
    slab([16, 0.06, 4], [0, 0.03, 0], { color: '#1d2b22', roughness: 0.95 }),
    slab([6.5, 0.05, 10.5], [-4.5, 0.025, -0.5], { color: '#16241c', roughness: 0.95 }),
    slab([6.5, 0.05, 10.5], [4.5, 0.025, -0.5], { color: '#16241c', roughness: 0.95 }),
    node(MeshInstance3D, {
      mesh: { shape: 'cylinder', radius: 2, height: 0.08, segments: 24 },
      position: [4, 0.05, 3.2],
      material: { color: '#123a52', roughness: 0.08, metalness: 0.1, emissive: '#0a2438', emissiveIntensity: 0.8 },
    }),
  ]),

  // ---- street furniture ---------------------------------------------------------
  ...[-30, -19, -8, 8, 24].map((x, i) =>
    node(Node3D, { name: `LampN${i}`, position: [x, 0.15, -5.8] }, [
      node(StaticBody3D, { name: `LampNC${i}`, position: [0, 2.2, 0] }, [node(CollisionShape3D, { shape: 'box', size: [0.2, 4.4, 0.2] })]),
      node(Asset, { ...LAMP_N }),
    ]),
  ),
  ...[-30, -20, -4, 8, 24].map((x, i) =>
    node(Node3D, { name: `LampS${i}`, position: [x, 0.15, 5.8] }, [
      node(StaticBody3D, { name: `LampSC${i}`, position: [0, 2.2, 0] }, [node(CollisionShape3D, { shape: 'box', size: [0.2, 4.4, 0.2] })]),
      node(Asset, { ...LAMP_S }),
    ]),
  ),
  ...[[-2, 10, 4.6, 71], [8, 10, 3.8, 72], [-2, 16, 4.2, 73], [8, 16.5, 5, 74], [-30, 5.8, 4.4, 75], [30, -5.8, 4.4, 76]].map(
    ([x, z, h, seed], i) => node(Asset, { name: `Tree${i}`, src: 'assets/tree.asset.js', params: { height: h, seed }, position: [x, 0, z] }),
  ),
  ...[[-8, -6, 1], [-24, 6, 2], [10, 6, 3], [-24.5, -6, 4], [6.5, -6, 5], [-4, 8, 6], [10, 8, 7], [-4, 18, 8], [10, 18, 9]].map(
    ([x, z, seed], i) => node(StaticBody3D, { name: `Planter${i}`, position: [x, 0.45, z] }, [
      node(CollisionShape3D, { shape: 'box', size: [1.2, 0.6, 1.2] }),
      node(Asset, { ...PLANTER, params: { seed }, position: [0, -0.3, 0] }),
    ]),
  ),
  ...[[-1, 10.5, 0], [7, 15.5, 0], [-24, 6, Math.PI]].map(([x, z, ry], i) =>
    node(StaticBody3D, { name: `Bench${i}`, position: [x, 0.25, z], rotation: [0, ry, 0] }, [
      node(CollisionShape3D, { shape: 'box', size: [1.8, 0.5, 0.55] }),
      node(Asset, { ...BENCH, position: [0, -0.25, 0] }),
    ]),
  ),
  ...[[-19, 7.2, -14], [8, 6, -14], [13.5, 6, -9], [23, 8, -9]].map(([x, y, z], i) =>
    node(StaticBody3D, { name: `AC${i}`, position: [x, y + 0.52, z] }, [
      node(CollisionShape3D, { shape: 'box', size: [1.4, 1.05, 1.1] }),
      node(Asset, { ...ACUNIT, position: [0, -0.52, 0] }),
    ]),
  ),
  ...[[-6, -5.9, HOLO], [6, 5.9, HOLO2], [-26, 5.9, HOLO]].map(([x, z, src], i) =>
    node(StaticBody3D, { name: `Holo${i}`, position: [x, 0.15, z] }, [
      node(CollisionShape3D, { shape: 'box', size: [0.6, 3.2, 0.6] }),
      node(Asset, { ...src, position: [0, 0, 0] }),
    ]),
  ),
  node(StaticBody3D, { name: 'Vending1', position: [-10.8, 1.1, -6.4] }, [
    node(CollisionShape3D, { shape: 'box', size: [0.95, 1.9, 0.7] }),
    node(Asset, { ...VENDING, position: [0, -0.95, 0] }),
  ]),
  node(StaticBody3D, { name: 'Vending2', position: [-22, 1.1, 6.4] }, [
    node(CollisionShape3D, { shape: 'box', size: [0.95, 1.9, 0.7] }),
    node(Asset, { ...VENDING_S, position: [0, -0.95, 0] }),
  ]),
  node(StaticBody3D, { name: 'Vending3', position: [4.5, 1.1, -6.4] }, [
    node(CollisionShape3D, { shape: 'box', size: [0.95, 1.9, 0.7] }),
    node(Asset, { ...VENDING, position: [0, -0.95, 0] }),
  ]),

  // rooftop gardens: café terrace and tower roof
  // café terrace: collision for planters, bench pair and the charge well
  ...[
    ['CafeRoofPlanter1', [-15.5, 7.5, -7.6], [2.2, 0.6, 0.7]],
    ['CafeRoofPlanter2', [-12.1, 7.5, -11], [0.7, 0.6, 2.2]],
    ['CafeRoofPlanter3', [-16.5, 7.5, -15.4], [2.2, 0.6, 0.7]],
    ['CafeRoofBench', [-13.5, 7.5, -8.5], [1.6, 0.5, 1.3]],
    ['CafeWell', [-16, 7.5, -11.5], [2.2, 0.5, 2.2]],
  ].map(([name, position, size]) =>
    node(StaticBody3D, { name, position }, [node(CollisionShape3D, { shape: 'box', size })]),
  ),
  node(Asset, { name: 'RoofTree2', src: 'assets/tree.asset.js', params: { height: 2.2, seed: 82 }, position: [0.1, 12.6, -9.1] }),
  node(Asset, { name: 'RoofTree3', src: 'assets/tree.asset.js', params: { height: 2.6, seed: 83 }, position: [-5.1, 12.6, -14.1] }),
  node(StaticBody3D, { name: 'RoofBench2', position: [-2.5, 12.85, -10.5] }, [
    node(CollisionShape3D, { shape: 'box', size: [1.8, 0.5, 0.55] }),
    node(Asset, { ...BENCH, position: [0, -0.25, 0] }),
  ]),

  // café interior collision: counter, bar, pods, lounge, tables, planters, crate
  ...[
    ['CafeCounter', [-17.6, 0.55, -15.3], [4.6, 1.1, 0.9]],
    ['CafeCounterReturn', [-15.0, 0.55, -14.8], [0.9, 1.1, 2.0]],
    ['CafeBar', [-20.0, 0.55, -9.9], [0.65, 1.1, 3.4]],
    ['CafeLounge', [-12.8, 0.3, -8.9], [2.4, 0.6, 2.0]],
    ['CafeTable1', [-17.8, 0.4, -10.1], [1.0, 0.8, 1.0]],
    ['CafeTable2', [-16.6, 0.4, -8.9], [1.0, 0.8, 1.0]],
    ['CafePlanterIn1', [-20.1, 0.35, -15.0], [0.8, 0.7, 0.8]],
    ['CafePlanterIn2', [-11.9, 0.35, -7.5], [0.8, 0.7, 0.8]],
    ['CafeCrateIn', [-13.8, 0.25, -7.5], [0.6, 0.5, 0.6]],
  ].map(([name, position, size]) =>
    node(StaticBody3D, { name, position }, [node(CollisionShape3D, { shape: 'box', size })]),
  ),
  ...[-3.0, -1.2, 0.6, 2.4].map((z, i) =>
    node(StaticBody3D, { name: `CafePod${i}`, position: [-11.7, 0.85, -11.5 + z] }, [
      node(CollisionShape3D, { shape: 'box', size: [0.7, 1.7, 0.7] }),
    ]),
  ),
  // exterior seating on the sidewalk, flanking the entrance
  ...[[-26.5, -5.8], [-12.5, -5.8]].map(([x, z], i) =>
    node(StaticBody3D, { name: `CafeSet${i}`, position: [x, 0.55, z] }, [
      node(CollisionShape3D, { shape: 'box', size: [2.6, 0.8, 1.6] }),
      node(Asset, { src: 'assets/cafe-set.asset.js', position: [0, -0.4, 0] }),
    ]),
  ),
  node(OmniLight3D, { name: 'CafeCounterLight', position: [-17.6, 2.6, -14], color: '#ffcf9a', energy: 14, range: 7 }),
  node(OmniLight3D, { name: 'CafePendant', position: [-17.5, 4.4, -9.5], color: '#ffcf9a', energy: 12, range: 8 }),
  node(OmniLight3D, { name: 'CafeRoof', position: [-16, 9.6, -11.5], color: '#ffd9a0', energy: 10, range: 9 }),
  // sign lights: neon actually illuminates its surroundings
  node(OmniLight3D, { name: 'SignLightCafe', position: [-16, 5.6, -6.4], color: '#19d3ff', energy: 11, range: 5.5, groups: ['signlight'] }),
  node(OmniLight3D, { name: 'SignLightDoor', position: [-16, 2.8, -6.6], color: '#ffcf9a', energy: 8, range: 4, groups: ['signlight'] }),
  node(OmniLight3D, { name: 'SignLightMarket', position: [-14, 4.4, 6.4], color: '#ff4fd8', energy: 13, range: 6, groups: ['signlight'] }),
  node(OmniLight3D, { name: 'SignLightNoodle', position: [18, 3.2, 6.2], color: '#ffaa44', energy: 10, range: 5, groups: ['signlight'] }),
  node(OmniLight3D, { name: 'SignLightTower', position: [-2.5, 5.8, -6.4], color: '#7a5cff', energy: 8, range: 6, groups: ['signlight'] }),
  node(OmniLight3D, { name: 'SignLightClinic', position: [25, 5.6, -6.4], color: '#44ff88', energy: 7, range: 5, groups: ['signlight'] }),

  // contact shadows: furniture, planters, lamps, machines, rooftop pieces
  ...[[-8, -6], [-24, 6], [10, 6], [-24.5, -6], [6.5, -6], [-4, 8], [10, 8], [-4, 18], [10, 18]].map(([x, z], i) =>
    decal(`DecalPlanter${i}`, [1.9, 1.9], [x, 0.17, z]),
  ),
  ...[[-1, 10.5, 0], [7, 15.5, 0], [-24, 6, Math.PI]].map(([x, z, ry], i) =>
    decal(`DecalBench${i}`, [2.4, 1.0], [x, 0.17, z], 0.45),
  ),
  ...[[-26.5, -5.8], [-12.5, -5.8]].map(([x, z], i) => decal(`DecalCafeSet${i}`, [3.0, 1.8], [x, 0.17, z], 0.45)),
  ...[[-10.8, -6.4], [-22, 6.4], [4.5, -6.4]].map(([x, z], i) => decal(`DecalVending${i}`, [1.4, 1.1], [x, 0.17, z], 0.45)),
  ...[[-6, -5.9], [6, 5.9], [-26, 5.9]].map(([x, z], i) => decal(`DecalHolo${i}`, [1.2, 1.2], [x, 0.17, z], 0.4)),
  ...[-30, -19, -8, 8, 24].map((x, i) => decal(`DecalLampN${i}`, [0.9, 0.9], [x, 0.17, -5.8], 0.4)),
  ...[-30, -20, -4, 8, 24].map((x, i) => decal(`DecalLampS${i}`, [0.9, 0.9], [x, 0.17, 5.8], 0.4)),
  ...[[-19, 7.2, -14], [8, 6, -14], [13.5, 6, -9], [23, 8, -9]].map(([x, y, z], i) =>
    decal(`DecalAC${i}`, [2.0, 1.6], [x, y + 0.02, z], 0.45),
  ),
  ...[[-15.5, 7.28, -7.6, 2.4, 1.0], [-12.1, 7.28, -11, 1.0, 2.4], [-16.5, 7.28, -15.4, 2.4, 1.0], [-13.5, 7.28, -8.5, 2.0, 1.4], [-16, 7.28, -11.5, 2.8, 2.8]].map(
    ([x, y, z, w, d], i) => decal(`DecalRoof${i}`, [w, d], [x, y, z], 0.45),
  ),
  decal('DecalCounter', [5.2, 1.5], [-17.6, 0.08, -15.3], 0.4),
  decal('DecalBar', [1.3, 3.9], [-20.0, 0.08, -9.9], 0.4),
  decal('DecalLounge', [3.0, 2.6], [-12.8, 0.08, -8.9], 0.4),
  decal('DecalTable1', [1.6, 1.6], [-17.8, 0.08, -10.1], 0.35),
  decal('DecalTable2', [1.6, 1.6], [-16.6, 0.08, -8.9], 0.35),

  // ---- movable crates and barrels ------------------------------------------------
  ...[
    ['Crate1', [-8, 0.55, 5.6]],
    ['Crate2', [-6.9, 0.55, 6.3]],
    ['Crate3', [4.2, 0.55, -5.6]],
  ].map(([name, position]) =>
    node(RigidBody3D, { name, position, mass: 3, groups: ['pushable'] }, [
      node(CollisionShape3D, { shape: 'box', size: [0.75, 0.75, 0.75] }),
      node(Asset, { ...CRATE, position: [0, -0.375, 0] }),
      decal(`${name}Decal`, [1.2, 1.2], [0, -0.53, 0], 0.5),
    ]),
  ),
  ...[
    ['Barrel1', [15.8, 0.6, -5.4]],
    ['Barrel2', [16.6, 0.6, -4.6]],
  ].map(([name, position]) =>
    node(RigidBody3D, { name, position, mass: 4, groups: ['pushable'] }, [
      node(CollisionShape3D, { shape: 'cylinder', radius: 0.35, height: 0.9 }),
      node(Asset, { ...BARREL, position: [0, -0.45, 0] }),
      decal(`${name}Decal`, [1.0, 1.0], [0, -0.58, 0], 0.5),
    ]),
  ),

  // ---- the player, its light, the camera ------------------------------------------
  node(PlasmaPlayer, { name: 'Player', position: [0, 1.2, 0], layer: 4, mask: 1, stepHeight: 0.5 }, [
    node(CollisionShape3D, { shape: 'capsule', radius: 0.4, height: 1.6 }),
    node(Node3D, { name: 'Plasma' }, [
      node(MeshInstance3D, {
        name: 'PlasmaCore',
        mesh: { shape: 'sphere', radius: 0.34, segments: 32 },
        shader: 'shaders/plasma.shader.js',
        params: { layer: 'core', core: '#19e3ff', rim: '#ff4fd8', speed: 1.5, scale: 1.8, warp: 2.0, turbulence: 0.1, filaments: 1.3, glow: 0.85, opacity: 0.9 },
      }),
      node(MeshInstance3D, {
        name: 'PlasmaShell',
        mesh: { shape: 'sphere', radius: 0.62, segments: 48 },
        shader: 'shaders/plasma.shader.js',
        params: { layer: 'shell', core: '#19e3ff', rim: '#ff4fd8', speed: 1.2, scale: 1.5, warp: 1.8, turbulence: 0.16, filaments: 1.0, glow: 1.0, opacity: 0.8 },
      }),
    ]),
    node(OmniLight3D, { color: '#33e0ff', energy: 12, range: 9 }),
  ]),
  node(PlasmaCamera, { name: 'Camera', fov: 62, near: 0.1, far: 220 }),

  // ---- plasma NPCs: five embodied citizens with persistent identities --------
  // profileId picks the identity (ai/npc-profiles); colours match the profiles so
  // the five read distinctly. They collide with the world (layer 1) and pass
  // through each other and the player, as before.
  ...[
    ['sable', 'NPCWest', [-24, 0.75, 0], 6, '#7a5cff', '#4f6cff'],
    ['marlow', 'NPCEast', [20, 0.75, 0], 6, '#ffb347', '#ff5e3a'],
    ['ash', 'NPCGarden', [3, 0.75, 13], 4, '#54ff9e', '#19e3ff'],
    ['quill', 'NPCMarket', [-14, 0.75, 12], 3.5, '#ff4fd8', '#ffd36c'],
    ['vireo', 'NPCCafe', [-16, 0.75, -11.5], 2.5, '#19e3ff', '#4fa8ff'],
  ].map(([profileId, name, position, radius, core, rim]) =>
    node(PlasmaNPC, { name, position, radius, profileId, layer: 2, mask: 1, stepHeight: 0.4, groups: ['npc'] }, [
      node(CollisionShape3D, { shape: 'capsule', radius: 0.3, height: 1.2 }),
      node(Node3D, { name: 'Plasma' }, [
        node(MeshInstance3D, {
          name: 'PlasmaCore',
          mesh: { shape: 'sphere', radius: 0.22, segments: 24 },
          shader: 'shaders/plasma.shader.js',
          params: { layer: 'core', core, rim, speed: 1.2, scale: 2.4, warp: 2.0, turbulence: 0.07, filaments: 1.3, glow: 0.8, opacity: 0.9 },
        }),
        node(MeshInstance3D, {
          name: 'PlasmaShell',
          mesh: { shape: 'sphere', radius: 0.42, segments: 32 },
          shader: 'shaders/plasma.shader.js',
          params: { layer: 'shell', core, rim, speed: 1.0, scale: 2.0, warp: 1.8, turbulence: 0.11, filaments: 0.9, glow: 0.9, opacity: 0.75 },
        }),
      ]),
      node(OmniLight3D, { name: 'Glow', color: core, energy: 5, range: 5 }),
    ]),
  ),

  // ---- public charging posts (street level) ----------------------------------
  ...[
    ['charger_west', 'ChargerWest', [-10, 0, -5.6]],
    ['charger_east', 'ChargerEast', [8, 0, 5.6]],
  ].map(([chargerId, name, position]) =>
    node(ChargingStation, { name, chargerId, position }, [
      node(CollisionShape3D, { shape: 'box', size: [0.34, 1.3, 0.34], position: [0, 0.65, 0] }),
      node(MeshInstance3D, { name: 'Post', mesh: { shape: 'box', size: [0.26, 1.3, 0.26] }, position: [0, 0.65, 0], material: { color: '#2a3140', roughness: 0.4, metalness: 0.7 } }),
      node(MeshInstance3D, { name: 'Orb', mesh: { shape: 'sphere', radius: 0.16, segments: 16 }, position: [0, 1.42, 0], material: { color: '#0a0a12', emissive: '#19d3ff', emissiveIntensity: 2.4, roughness: 0.3 } }),
      node(OmniLight3D, { name: 'Glow', position: [0, 1.5, 0], color: '#19d3ff', energy: 6, range: 4.5 }),
      decal(`${name}Decal`, [1.0, 1.0], [0, 0.02, 0], 0.4),
    ]),
  ),

  node(ScreenEffect, { name: 'Bloom', shader: 'shaders/neon-bloom.shader.js', params: { intensity: 0.7, threshold: 0.72 }, order: 0 }),
]);