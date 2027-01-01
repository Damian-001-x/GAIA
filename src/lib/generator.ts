import type { PrimitiveKind, SceneObject, Vec3 } from './domain';
import { dimensions, halfHeight, makeObject } from './domain';
import { annotateObjects, inferRole } from './realism';
import {
  airfoilLoop, featureBounds, rectLoop, roundedRectLoop, superellipseLoop, validateFeature,
  type FeatureSpec, type Pt2, type Pt3, type SweepStation,
} from './features';

/**
 * GA1A Design Generator — design-intent concept models + auto-completion.
 *
 * Engine requirement (primitive-dependent modelling eliminated): complex
 * objects are NOT assembled from stacked cubes/spheres/cylinders/cones.
 * The pipeline per generator is: interpret the request → object category →
 * functional components → dimensional constraints → modelling methodology
 * per component (LOFT through cross-sections, REVOLUTION of profiles,
 * SWEEP of airfoil/tube profiles, EXTRUDE of sketch profiles incl. annular
 * wall rings and chamfers) → features → assembly → topology validation
 * (watertightness/volume, reported in the summary). See lib/features.ts.
 *
 * Primitives remain ONLY under the kernel exception: simple manufactured
 * components (lamp globes, spherical tanks, rotor/safety rings) and the
 * user palette. Deterministic (seeded) as before; nothing here is
 * engineering-validated, and feature solids are tessellated meshes with
 * validated topology — not a B-rep kernel (OMN-122 spike).
 */

export function hashSeed(input: string | number): number {
  const s = String(input);
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 — small deterministic PRNG. */
export function createRng(seed: string | number): () => number {
  let a = hashSeed(seed) || 1;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Palette { id: string; name: string; primary: string; secondary: string; accent: string; dark: string }

export const PALETTES: Palette[] = [
  { id: 'ocean', name: 'Ocean', primary: '#0ea5e9', secondary: '#e2e8f0', accent: '#22d3ee', dark: '#164e63' },
  { id: 'solar', name: 'Solar', primary: '#f59e0b', secondary: '#e7e5e4', accent: '#38bdf8', dark: '#292524' },
  { id: 'forest', name: 'Forest', primary: '#16a34a', secondary: '#d6d3d1', accent: '#fbbf24', dark: '#14532d' },
  { id: 'crimson', name: 'Crimson', primary: '#dc2626', secondary: '#f5f5f4', accent: '#f59e0b', dark: '#450a0a' },
  { id: 'mono', name: 'Mono', primary: '#64748b', secondary: '#e2e8f0', accent: '#38bdf8', dark: '#0f172a' },
  { id: 'candy', name: 'Candy', primary: '#ec4899', secondary: '#fdf4ff', accent: '#a78bfa', dark: '#500724' },
];

export function paletteById(id?: string): Palette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0];
}

export type GeneratorId = 'house' | 'tower' | 'car' | 'aircraft' | 'drone' | 'rocket' | 'turbine' | 'bridge' | 'boat' | 'robot';

export interface GeneratorDef {
  id: GeneratorId;
  label: string;
  blurb: string;
  param: { key: string; label: string; min: number; max: number; step: number; def: number; format: (v: number) => string };
}

export const GENERATORS: GeneratorDef[] = [
  { id: 'house', label: 'House', blurb: 'Walls, openings, roof, porch and path', param: { key: 'floors', label: 'Storeys', min: 1, max: 3, step: 1, def: 1, format: (v) => `${v}` } },
  { id: 'tower', label: 'Office tower', blurb: 'Stacked floors, window bands, roof plant', param: { key: 'floors', label: 'Floors', min: 3, max: 24, step: 1, def: 9, format: (v) => `${v}` } },
  { id: 'car', label: 'Car', blurb: 'Body shell, glazed cabin, wheels, lights', param: { key: 'length', label: 'Length (m)', min: 3.4, max: 6, step: 0.2, def: 4.4, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'aircraft', label: 'Aircraft', blurb: 'Fuselage, wing, tail, engines, gear', param: { key: 'span', label: 'Wingspan (m)', min: 5, max: 11, step: 0.5, def: 7.5, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'drone', label: 'Drone', blurb: 'Quadcopter with arms, motors and rotors', param: { key: 'span', label: 'Span (m)', min: 1.4, max: 3.4, step: 0.2, def: 2.2, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'rocket', label: 'Rocket', blurb: 'Stage body, fins, pad and launch tower', param: { key: 'height', label: 'Height (m)', min: 5, max: 10, step: 0.5, def: 7, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'turbine', label: 'Wind turbine', blurb: 'Tower, nacelle and three blades', param: { key: 'height', label: 'Tower height (m)', min: 6, max: 12, step: 0.5, def: 8.5, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'bridge', label: 'Suspension bridge', blurb: 'Deck, piers, towers and cables over water', param: { key: 'segments', label: 'Span segments', min: 3, max: 7, step: 1, def: 5, format: (v) => `${v}` } },
  { id: 'boat', label: 'Boat', blurb: 'Hull, cabin, mast and sail over water', param: { key: 'length', label: 'Length (m)', min: 5, max: 9, step: 0.5, def: 6.5, format: (v) => `${v.toFixed(1)} m` } },
  { id: 'robot', label: 'Robot arm', blurb: 'Articulated arm on a factory base', param: { key: 'links', label: 'Arm links', min: 2, max: 4, step: 1, def: 3, format: (v) => `${v}` } },
];

export function generatorById(id: GeneratorId): GeneratorDef {
  return GENERATORS.find((g) => g.id === id) ?? GENERATORS[0];
}

export interface GenerateOptions {
  seed: string | number;
  paletteId?: string;
  scale?: number;
  param?: number;
  at?: [number, number];
}

interface BuildCtx { rng: () => number; pal: Palette; layer: string }

function obj(
  ctx: BuildCtx, kind: PrimitiveKind, name: string, color: string,
  cx: number, cy: number, cz: number, size: Vec3,
  opts: { rot?: Vec3; scale?: Vec3; material?: string } = {},
): SceneObject {
  return makeObject(kind, {
    name, color, layer: ctx.layer, position: [cx, cy, cz], size,
    rotationDeg: opts.rot ?? [0, 0, 0], scale: opts.scale ?? [1, 1, 1],
    material: opts.material ?? 'Concept material — unassigned',
  });
}

const cyl = (c: BuildCtx, n: string, col: string, x: number, z: number, dia: number, h: number, baseY = 0, rot: Vec3 = [0, 0, 0], mat?: string) =>
  obj(c, 'cylinder', n, col, x, baseY + h / 2, z, [dia, h, dia], { rot, material: mat });
const sph = (c: BuildCtx, n: string, col: string, x: number, z: number, dia: number, baseY = 0, scale: Vec3 = [1, 1, 1], mat?: string) =>
  obj(c, 'sphere', n, col, x, baseY + dia / 2, z, [dia, dia, dia], { scale, material: mat });


// ------------------------------------------------- feature-first builders
// feat(): parametric feature solid placed by its bottom (baseY at the
// lowest point after rotation). featC(): placed by centre (sweeps).

function feat(
  ctx: BuildCtx, spec: FeatureSpec, name: string, color: string,
  cx: number, baseY: number, cz: number,
  opts: { rot?: Vec3; material?: string } = {},
): SceneObject {
  const b = featureBounds(spec).size;
  const size: Vec3 = [Math.max(0.02, b[0]), Math.max(0.02, b[1]), Math.max(0.02, b[2])];
  const o = makeObject('feature', {
    name, color, layer: ctx.layer, position: [cx, baseY + size[1] / 2, cz], size,
    rotationDeg: opts.rot ?? [0, 0, 0], material: opts.material ?? 'Concept material — unassigned', feature: spec,
  });
  o.position[1] = baseY + halfHeight(o);
  return o;
}

function featC(
  ctx: BuildCtx, spec: FeatureSpec, name: string, color: string, centre: Vec3,
  opts: { rot?: Vec3; material?: string } = {},
): SceneObject {
  const b = featureBounds(spec).size;
  const size: Vec3 = [Math.max(0.02, b[0]), Math.max(0.02, b[1]), Math.max(0.02, b[2])];
  return makeObject('feature', {
    name, color, layer: ctx.layer, position: centre, size,
    rotationDeg: opts.rot ?? [0, 0, 0], material: opts.material ?? 'Concept material — unassigned', feature: spec,
  });
}

/** Flat slab from a rounded-rect sketch profile, extruded (rotated flat). */
const slab = (c: BuildCtx, n: string, col: string, x: number, z: number, w: number, d: number, thick: number, baseY = 0, mat?: string) =>
  feat(c, { type: 'extrude', profile: roundedRectLoop(w / 2, d / 2, Math.min(0.08, thick), 2), depth: thick, bevel: Math.min(0.03, thick * 0.3) }, n, col, x, baseY, z, { rot: [90, 0, 0], material: mat });

/** Annular sketch extrusion — a wall ring / proud band as ONE feature. */
const ringExtrude = (c: BuildCtx, n: string, col: string, x: number, z: number, ow: number, od: number, iw: number, id2: number, h: number, baseY: number, mat?: string) =>
  feat(c, { type: 'extrude', profile: roundedRectLoop(ow / 2, od / 2, 0.05, 2), inner: roundedRectLoop(iw / 2, id2 / 2, 0.04, 2), depth: h, segments: 36 }, n, col, x, baseY, z, { rot: [90, 0, 0], material: mat });

/** Wheel as one revolved solid: tyre carcass + rim face + hub, single profile. */
function wheelSpec(r: number, w: number): FeatureSpec {
  return {
    type: 'revolution', segments: 30,
    profile: [[0.02, -w / 2], [r * 0.52, -w / 2], [r * 0.9, -w / 2 + 0.015], [r, -w * 0.3], [r, w * 0.3], [r * 0.9, w / 2 - 0.015], [r * 0.52, w / 2], [0.02, w / 2]],
  };
}

/** Engine nacelle: revolved shell with a curved intake lip (single profile). */
function nacelleSpec(r: number, len: number): FeatureSpec {
  return {
    type: 'revolution', segments: 30,
    profile: [[0.03, -len / 2], [r * 0.82, -len / 2 + 0.02], [r, -len * 0.18], [r, len * 0.3], [r * 0.94, len * 0.46], [r * 0.62, len / 2], [0.03, len / 2]],
  };
}

/** Ogive nose points (r, y) from fromY to the tip — a curve, not a cone. */
function ogivePts(R: number, noseLen: number, fromY: number, n = 9): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 1; i <= n; i += 1) {
    const t = i / n;
    pts.push([Math.max(0.03, R * Math.sqrt(Math.max(0.0009, 1 - 0.995 * t * t))), fromY + t * noseLen]);
  }
  return pts;
}

/** Circular-profile tube swept along 3D centre points (cables, rails, legs). */
function sweepTube(centres: Pt3[], radius: number, seg = 12): FeatureSpec {
  const stations = centres.map((c, i) => {
    const prev = centres[Math.max(0, i - 1)], next = centres[Math.min(centres.length - 1, i + 1)];
    const T: Pt3 = [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]];
    const tl = Math.hypot(T[0], T[1], T[2]) || 1;
    const tv: Pt3 = [T[0] / tl, T[1] / tl, T[2] / tl];
    const up: Pt3 = Math.abs(tv[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let N: Pt3 = [tv[1] * up[2] - tv[2] * up[1], tv[2] * up[0] - tv[0] * up[2], tv[0] * up[1] - tv[1] * up[0]];
    const nl = Math.hypot(N[0], N[1], N[2]) || 1;
    N = [N[0] / nl, N[1] / nl, N[2] / nl];
    const B: Pt3 = [tv[1] * N[2] - tv[2] * N[1], tv[2] * N[0] - tv[0] * N[2], tv[0] * N[1] - tv[1] * N[0]];
    const points: Pt3[] = [];
    for (let j = 0; j < seg; j += 1) {
      const a = (j / seg) * Math.PI * 2;
      const ca = Math.cos(a) * radius, sa = Math.sin(a) * radius;
      points.push([c[0] + N[0] * ca + B[0] * sa, c[1] + N[1] * ca + B[1] * sa, c[2] + N[2] * ca + B[2] * sa]);
    }
    return { at: c, points };
  });
  return { type: 'sweep', stations, segments: seg, smooth: false };
}

/** Stations of a 2D profile swept along a path (robot links, drone arms). */
function orientedStations(centres: Pt3[], loop2d: Pt2[]): SweepStation[] {
  return centres.map((c, i) => {
    const prev = centres[Math.max(0, i - 1)], next = centres[Math.min(centres.length - 1, i + 1)];
    let T: Pt3 = [next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]];
    const tl = Math.hypot(T[0], T[1], T[2]) || 1;
    T = [T[0] / tl, T[1] / tl, T[2] / tl];
    const up: Pt3 = Math.abs(T[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let N: Pt3 = [T[1] * up[2] - T[2] * up[1], T[2] * up[0] - T[0] * up[2], T[0] * up[1] - T[1] * up[0]];
    const nl = Math.hypot(N[0], N[1], N[2]) || 1;
    N = [N[0] / nl, N[1] / nl, N[2] / nl];
    const B: Pt3 = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
    return {
      at: c,
      points: loop2d.map(([u, v]): Pt3 => [c[0] + N[0] * u + B[0] * v, c[1] + N[1] * u + B[1] * v, c[2] + N[2] * u + B[2] * v]),
    };
  });
}

/** Wing/tailplane: airfoil sections swept along the span with taper,
 *  sweepback and dihedral — one continuous surface, not a slab. */
function wingSpec(span: number, rootChord: number, tipChord: number, thick = 0.1): FeatureSpec {
  const stations = [-0.5, -0.25, 0, 0.25, 0.5].map((f) => {
    const z = f * span;
    const chord = rootChord + (tipChord - rootChord) * Math.abs(f * 2);
    const sweepX = -Math.abs(f) * span * 0.06;
    const y = Math.abs(f) * span * 0.035;
    const twist = (1 - Math.abs(f * 2)) * -2;
    const a = (twist * Math.PI) / 180;
    const points = airfoilLoop(chord, thick, 14).map(([lx, ly]): Pt3 =>
      [sweepX + lx * Math.cos(a) - ly * Math.sin(a), y + lx * Math.sin(a) + ly * Math.cos(a), z]);
    return { at: [sweepX, y, z] as Pt3, points };
  });
  return { type: 'sweep', stations, segments: 26 };
}

/** Vertical fin: airfoil sections swept upward with taper and sweepback. */
function finSpec(height: number, rootChord: number, tipChord: number): FeatureSpec {
  const stations = [0, 0.5, 1].map((f) => {
    const y = (f - 0.5) * height;
    const chord = rootChord + (tipChord - rootChord) * f;
    const sweepX = -f * height * 0.18;
    const points = airfoilLoop(chord, 0.1, 12).map(([lx, ly]): Pt3 => [sweepX + lx, y, ly]);
    return { at: [sweepX, y, 0] as Pt3, points };
  });
  return { type: 'sweep', stations, segments: 22 };
}

const GLASS = 'Glass (visual)';
const STEEL = 'Concept steel';

function buildHouse(c: BuildCtx, floors: number): SceneObject[] {
  const { pal, rng } = c;
  const W = 8, D = 6.5, wallH = 2.9 * floors, t = 0.25, slabY = 0.14;
  // Category: dwelling. Components: foundation slab (extrude), wall shell
  // (annular extrude = one continuous wall ring, not four boxes), glazed
  // openings (extruded panels), gable roof (profile extrude), chimney.
  const out: SceneObject[] = [
    slab(c, 'House floor slab', '#a8a29e', 0, 0, W + 0.6, D + 0.6, 0.14, 0, 'Concrete (visual)'),
    ringExtrude(c, 'Wall shell (concept)', pal.secondary, 0, 0, W, D, W - 2 * t, D - 2 * t, wallH, slabY),
    feat(c, { type: 'extrude', profile: rectLoop(0.6, 1.025), depth: 0.08, bevel: 0.02 }, 'Door', pal.dark, 0, slabY, D / 2 + 0.02, { material: 'Timber (visual)' }),
    slab(c, 'Porch slab', '#78716c', 0, D / 2 + 0.9, 2.6, 1.7, 0.12, 0.02),
    slab(c, 'Path', '#d6d3d1', 0, D / 2 + 2.6, 1.8, 2.2, 0.05, 0.01),
  ];
  const winSN: FeatureSpec = { type: 'extrude', profile: rectLoop(0.7, 0.575), depth: 0.06, bevel: 0.015 };
  const winEW: FeatureSpec = { type: 'extrude', profile: rectLoop(0.65, 0.575), depth: 0.06, bevel: 0.015 };
  for (let f = 0; f < floors; f += 1) {
    const y = slabY + f * 2.9 + 0.95;
    for (const x of [-2.7, 2.7]) {
      out.push(feat(c, winSN, `Window — south F${f + 1}`, pal.accent, x, y, D / 2 + 0.02, { material: GLASS }));
      out.push(feat(c, winSN, `Window — north F${f + 1}`, pal.accent, x, y, -D / 2 - 0.08, { material: GLASS }));
    }
    for (const z of [-1.9, 1.9]) {
      out.push(feat(c, winEW, `Window — east F${f + 1}`, pal.accent, W / 2 + 0.02, y, z, { rot: [0, 90, 0], material: GLASS }));
      out.push(feat(c, winEW, `Window — west F${f + 1}`, pal.accent, -W / 2 - 0.08, y, z, { rot: [0, 90, 0], material: GLASS }));
    }
    if (f > 0) out.push(ringExtrude(c, `Floor band F${f + 1}`, pal.primary, 0, 0, W + 0.16, D + 0.16, W - 0.3, D - 0.3, 0.22, slabY + f * 2.9 - 0.11));
  }
  out.push(feat(c, { type: 'extrude', profile: [[-(D + 1.4) / 2, 0], [(D + 1.4) / 2, 0], [0, 2.3]], depth: W + 1.7, bevel: 0.03 }, 'Roof — gable (concept)', pal.primary, 0, slabY + wallH, 0, { rot: [0, 90, 0] }));
  out.push(feat(c, { type: 'extrude', profile: rectLoop(0.275, 0.275), depth: 1.3, bevel: 0.02 }, 'Chimney', '#b91c1c', W * 0.28, wallH + 0.9, -D * 0.18, { rot: [90, 0, 0] }));
  for (const [x, z] of [[-W / 2 - 0.8, D / 2 + 0.5], [W / 2 + 0.8, D / 2 + 0.5], [-W / 2 - 0.7, -D / 2 - 0.4]] as const) {
    const dia = 0.75 + rng() * 0.3, h = dia * 0.95;
    out.push(feat(c, { type: 'revolution', segments: 22, profile: [[0.02, -h / 2], [dia * 0.38, -h * 0.28], [dia * 0.5, 0], [dia * 0.36, h * 0.3], [0.02, h / 2]] }, 'Garden shrub (concept)', rng() > 0.4 ? '#16a34a' : '#15803d', x, 0, z));
  }
  // Exception path: a door knob is a simple manufactured part — sphere kept.
  out.push(sph(c, 'Door knob', '#fbbf24', 0.42, D / 2 + 0.12, 0.11, 1.0, [1, 1, 1], 'Metal (visual)'));
  return out;
}

function buildTower(c: BuildCtx, floors: number): SceneObject[] {
  const { pal, rng } = c;
  const W = 4.6, D = 4.6, fh = 0.95, H = floors * fh;
  // Category: high-rise. Core = one vertical extrusion of the plan profile;
  // window bands = annular extrusions proud of the core per floor.
  const out: SceneObject[] = [
    slab(c, 'Tower plaza', '#78716c', 0, 0, W + 3.4, D + 3.4, 0.16, 0, 'Concrete (visual)'),
    feat(c, { type: 'extrude', profile: roundedRectLoop(W / 2, D / 2, 0.18, 3), depth: H }, 'Tower core (concept)', pal.secondary, 0, 0.16, 0, { rot: [90, 0, 0], material: 'Concept glazing system' }),
    feat(c, { type: 'extrude', profile: rectLoop(0.85, 1.1), depth: 0.1, bevel: 0.02 }, 'Entrance', pal.dark, 0, 0.16, D / 2 + 0.05, { material: GLASS }),
    slab(c, 'Entrance canopy', pal.primary, 0, D / 2 + 0.7, 2.6, 1.3, 0.14, 2.36),
    feat(c, { type: 'extrude', profile: rectLoop(0.95, 0.8), depth: 0.75, bevel: 0.03 }, 'Roof plant', pal.dark, -0.9, 0.16 + H, -0.8, { rot: [90, 0, 0] }),
    feat(c, { type: 'revolution', segments: 14, profile: [[0.05, 0], [0.035, 1.0], [0.015, 1.9]] }, 'Antenna', '#94a3b8', 1.2, 0.16 + H, 1.0, { material: STEEL }),
    feat(c, { type: 'revolution', segments: 16, profile: [[0.02, 0], [0.09, 0.05], [0.1, 0.12], [0.05, 0.2], [0.02, 0.22]] }, 'Aviation beacon (visual)', '#ef4444', 1.2, 0.16 + H + 1.88, 1.0, { material: 'Lamp (visual)' }),
    feat(c, { type: 'extrude', profile: rectLoop(0.275, H / 2), depth: 0.14, bevel: 0.02 }, 'Accent fin', pal.primary, 0, 0.16, D / 2 + 0.08, { material: STEEL }),
  ];
  for (let f = 0; f < floors; f += 1) {
    if (rng() < 0.12) continue; // a mechanical/plant floor
    const y = 0.16 + f * fh + 0.32;
    out.push(ringExtrude(c, `Window band F${f + 1}`, pal.accent, 0, 0, W + 0.07, D + 0.07, W - 0.04, D - 0.04, 0.42, y, GLASS));
  }
  return out;
}

function buildCar(c: BuildCtx, L: number): SceneObject[] {
  const { pal, rng } = c;
  const W = L * 0.43, r = 0.34 * (L / 4.4);
  const bodyBase = r + 0.1;
  // Category: road vehicle. Body = loft through superellipse cross-sections
  // (nose→tail stations); cabin = second loft; wheels = single revolved
  // profile (tyre+rim+hub); spoiler = airfoil-profile extrusion.
  const bodyStations: [number, number, number, number][] = [
    [-0.5, 0.30, 0.16, -0.10], [-0.42, 0.44, 0.26, -0.04], [-0.2, 0.5, 0.32, 0],
    [0.05, 0.5, 0.33, 0], [0.3, 0.47, 0.29, -0.02], [0.44, 0.42, 0.22, -0.05], [0.5, 0.30, 0.14, -0.07],
  ];
  const out: SceneObject[] = [
    slab(c, 'Display pad', '#334155', 0, 0, L + 2.6, W + 2.2, 0.05, 0),
    feat(c, {
      type: 'loft', segments: 28,
      sections: bodyStations.map(([fx, hw, hh, cy]) => ({ x: fx * L, points: superellipseLoop(hw * W, hh * (L / 4.4) * 2, 2.8, 24, { cy }) })),
    }, 'Body shell — lofted (concept)', pal.primary, 0, bodyBase, 0, { material: 'Painted concept surface' }),
    feat(c, {
      type: 'loft', segments: 24,
      sections: [
        { x: -0.24 * L, points: superellipseLoop(W * 0.34, 0.2, 3, 22, { cy: 0.02, flatBottom: -0.12 }) },
        { x: -0.1 * L, points: superellipseLoop(W * 0.42, 0.27, 3, 22, { cy: 0.05, flatBottom: -0.12 }) },
        { x: 0.08 * L, points: superellipseLoop(W * 0.42, 0.27, 3, 22, { cy: 0.05, flatBottom: -0.12 }) },
        { x: 0.2 * L, points: superellipseLoop(W * 0.35, 0.2, 3, 22, { cy: 0.03, flatBottom: -0.12 }) },
      ],
    }, 'Glazed cabin — lofted (concept)', pal.accent, -L * 0.07, bodyBase + 0.42, 0, { material: GLASS }),
    feat(c, { type: 'extrude', profile: rectLoop(W * 0.27, 0.15), depth: 0.06, bevel: 0.02 }, 'Front grille', pal.dark, L / 2 + 0.02, bodyBase + 0.3, 0, { rot: [0, 90, 0] }),
    feat(c, { type: 'extrude', profile: rectLoop(W * 0.35, 0.08), depth: 0.06, bevel: 0.02 }, 'Rear light bar', '#ef4444', -L / 2 - 0.02, bodyBase + 0.52, 0, { rot: [0, 90, 0], material: 'Lamp (visual)' }),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * L * 0.32, z = sz * (W / 2 - 0.06);
    out.push(feat(c, wheelSpec(r, 0.24), 'Wheel — tyre & rim, revolved (concept)', '#111827', x, 0.02, z, { rot: [90, 0, 0], material: 'Tyre (visual)' }));
    out.push(featC(c, { type: 'revolution', segments: 18, profile: [[0.02, -0.045], [0.07, -0.03], [0.085, 0.005], [0.055, 0.04], [0.02, 0.05]] }, 'Headlamp (visual)', '#fde68a', [L / 2 + 0.03, bodyBase + 0.5, sz * W * 0.3], { rot: [0, 0, -90], material: 'Lamp (visual)' }));
    out.push(feat(c, { type: 'extrude', profile: rectLoop(0.11, 0.08), depth: 0.09, bevel: 0.02 }, 'Mirror (concept)', pal.dark, L * 0.17, bodyBase + 1.1, sz * (W / 2 + 0.1), { rot: [0, 90, 0] }));
  }
  if (rng() > 0.35) {
    out.push(feat(c, { type: 'extrude', profile: airfoilLoop(0.34, 0.09, 12), depth: W * 0.82, bevel: 0.01 }, 'Rear spoiler blade — airfoil extrusion (concept)', pal.dark, -L * 0.46, bodyBase + 1.16, 0, { material: STEEL }));
    out.push(feat(c, { type: 'extrude', profile: rectLoop(0.04, 0.15), depth: 0.08 }, 'Spoiler post L', pal.dark, -L * 0.46, bodyBase + 0.88, -W * 0.28));
    out.push(feat(c, { type: 'extrude', profile: rectLoop(0.04, 0.15), depth: 0.08 }, 'Spoiler post R', pal.dark, -L * 0.46, bodyBase + 0.88, W * 0.28));
  }
  return out;
}

function buildAircraft(c: BuildCtx, span: number): SceneObject[] {
  const { pal } = c;
  const len = span * 0.96, cy = 1.7;
  // Category: fixed-wing aircraft. Fuselage = lofted superellipse stations
  // (nose taper, constant section, upswept tail); wing/tail = airfoil sweeps;
  // nacelles = revolved shells; glazing = shallow lofted dome section.
  const fus = (fx: number, hw: number, hh: number, cyOff: number) => ({ x: fx * len, points: superellipseLoop(hw, hh, 2.4, 26, { cy: cyOff }) });
  const out: SceneObject[] = [
    feat(c, {
      type: 'loft', segments: 28,
      sections: [fus(-0.5, 0.3, 0.34, 0.16), fus(-0.4, 0.58, 0.56, 0.07), fus(-0.15, 0.75, 0.75, 0), fus(0.2, 0.75, 0.75, 0), fus(0.4, 0.66, 0.64, -0.02), fus(0.5, 0.28, 0.3, -0.05)],
    }, 'Fuselage — lofted (concept)', pal.secondary, 0, cy - 0.75, 0, { material: 'Aluminium (concept)' }),
    feat(c, {
      type: 'loft', segments: 22,
      sections: [
        { x: len * 0.14, points: superellipseLoop(0.4, 0.34, 2.2, 20, { cy: 0.3, flatBottom: -0.16 }) },
        { x: len * 0.24, points: superellipseLoop(0.55, 0.46, 2.2, 20, { cy: 0.34, flatBottom: -0.16 }) },
        { x: len * 0.34, points: superellipseLoop(0.5, 0.42, 2.2, 20, { cy: 0.32, flatBottom: -0.16 }) },
        { x: len * 0.42, points: superellipseLoop(0.32, 0.26, 2.2, 20, { cy: 0.26, flatBottom: -0.16 }) },
      ],
    }, 'Cockpit glazing — lofted (visual)', pal.accent, 0, cy - 0.35, 0, { material: GLASS }),
    featC(c, wingSpec(span, len * 0.17, len * 0.11), 'Main wing — swept airfoil (concept)', pal.primary, [len * 0.02, cy - 0.2, 0], { material: 'Composite (concept)' }),
    featC(c, wingSpec(span * 0.34, len * 0.13, len * 0.09), 'Tailplane — swept airfoil (concept)', pal.primary, [-len / 2 + 0.45, cy + 0.42, 0]),
    featC(c, finSpec(1.35, len * 0.17, len * 0.1), 'Vertical fin — swept airfoil (concept)', pal.primary, [-len / 2 + 0.45, cy + 1.15, 0]),
  ];
  for (const sz of [-1, 1]) {
    out.push(featC(c, nacelleSpec(0.28, 1.5), 'Engine nacelle — revolved (concept)', pal.dark, [len * 0.16, cy - 0.62, sz * span * 0.21], { rot: [0, 0, -90] }));
    out.push(featC(c, { type: 'revolution', segments: 24, profile: [[0.02, -0.015], [0.19, -0.015], [0.2, 0.015], [0.02, 0.03]] }, 'Engine intake (visual)', '#0f172a', [len * 0.16 + 0.73, cy - 0.62, sz * span * 0.21], { rot: [0, 0, -90] }));
    out.push(feat(c, wheelSpec(0.26, 0.2), 'Wheel — main (concept)', '#111827', -len * 0.12, 0.02, sz * 0.7, { rot: [90, 0, 0], material: 'Tyre (visual)' }));
    out.push(feat(c, sweepTube([[0, -0.48, 0], [0, 0.48, 0]], 0.045), sz < 0 ? 'Landing gear — main L' : 'Landing gear — main R', pal.dark, -len * 0.12, 0.45, sz * 0.7, { material: STEEL }));
  }
  out.push(feat(c, wheelSpec(0.2, 0.16), 'Wheel — nose (concept)', '#111827', len * 0.26, 0.02, 0, { rot: [90, 0, 0], material: 'Tyre (visual)' }));
  out.push(feat(c, sweepTube([[0, -0.5, 0], [0, 0.5, 0]], 0.04), 'Landing gear — nose', pal.dark, len * 0.26, 0.42, 0, { material: STEEL }));
  return out;
}

function buildDrone(c: BuildCtx, s: number): SceneObject[] {
  const { pal, rng } = c;
  const bodyY = 0.55, corner = s * 0.44;
  // Category: quadcopter. Body = lofted planing hull section; arms = swept
  // profiles along diagonals; motors = revolved shells; legs = bent sweeps.
  const out: SceneObject[] = [
    feat(c, {
      type: 'loft', segments: 24,
      sections: [
        { x: -s * 0.22, points: superellipseLoop(s * 0.16, 0.09, 3, 20, { flatBottom: -0.05 }) },
        { x: -s * 0.1, points: superellipseLoop(s * 0.22, 0.11, 3, 20, { flatBottom: -0.05 }) },
        { x: s * 0.1, points: superellipseLoop(s * 0.22, 0.11, 3, 20, { flatBottom: -0.05 }) },
        { x: s * 0.22, points: superellipseLoop(s * 0.16, 0.09, 3, 20, { flatBottom: -0.05 }) },
      ],
    }, 'Drone body — lofted (concept)', pal.dark, 0, bodyY, 0, { material: 'Composite (concept)' }),
    slab(c, 'Battery pack', pal.primary, 0, 0, s * 0.3, s * 0.3, 0.12, bodyY + 0.22),
    featC(c, { type: 'revolution', segments: 20, profile: [[0.02, -0.13], [0.11, -0.08], [0.13, 0.03], [0.06, 0.12], [0.02, 0.13]] }, 'Camera gimbal (visual)', pal.accent, [s * 0.16, bodyY - 0.02, 0.1], { material: 'Optics (visual)' }),
    featC(c, { type: 'sweep', stations: orientedStations([[-corner * 0.35, 0, -corner * 0.35], [corner * 0.35, 0, corner * 0.35]], roundedRectLoop(0.065, 0.035, 0.02, 2)), segments: 14, smooth: false }, 'Arm pair A — swept (concept)', pal.dark, [0, bodyY + 0.06, 0], { material: STEEL }),
    featC(c, { type: 'sweep', stations: orientedStations([[-corner * 0.35, 0, corner * 0.35], [corner * 0.35, 0, -corner * 0.35]], roundedRectLoop(0.065, 0.035, 0.02, 2)), segments: 14, smooth: false }, 'Arm pair B — swept (concept)', pal.dark, [0, bodyY + 0.06, 0], { material: STEEL }),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * corner, z = sz * corner;
    out.push(feat(c, { type: 'revolution', segments: 18, profile: [[0.02, -0.1], [0.08, -0.09], [0.09, 0.04], [0.05, 0.1], [0.02, 0.1]] }, 'Motor — revolved (concept)', '#1f2937', x, bodyY + 0.1, z, { material: STEEL }));
    // Exception: propeller guard rings are a manufactured torus component.
    out.push(obj(c, 'torus', 'Rotor ring (concept)', pal.secondary, x, bodyY + 0.42, z, [s * 0.36, 0.035, s * 0.36], { material: 'Composite (visual)' }));
    out.push(feat(c, { type: 'extrude', profile: airfoilLoop(s * 0.33, 0.05, 10), depth: 0.02, bevel: 0.004 }, 'Rotor blade — airfoil extrusion (visual)', pal.secondary, x, bodyY + 0.4, z, { rot: [0, rng() * 180, 8] }));
    out.push(feat(c, sweepTube([[0, -0.27, 0], [0.05, -0.08, 0], [0.12, 0.28, 0]], 0.025, 10), 'Landing leg — swept (concept)', pal.dark, x * 0.55, 0, z * 0.55, { material: STEEL }));
    out.push(sph(c, 'Nav light (visual)', sz > 0 ? '#22c55e' : '#ef4444', x, z, 0.07, bodyY + 0.3, [1, 1, 1], 'Lamp (visual)'));
  }
  return out;
}

function buildRocket(c: BuildCtx, H: number): SceneObject[] {
  const { pal } = c;
  const dia = H * 0.19, bodyH = H * 0.72, noseH = H * 0.28, padY = 0.25;
  // Category: launch vehicle. Stage body + ogive nose = ONE revolution of an
  // ogive profile (no cylinder+cone stack); fins = extruded fin profiles;
  // bell = revolved flare. The spherical tank keeps the sphere exception.
  const out: SceneObject[] = [
    feat(c, { type: 'revolution', segments: 30, profile: [[0.02, 0], [dia * 1.15, 0], [dia * 1.15, 0.12], [dia * 0.72, 0.16], [dia * 0.68, padY], [0.02, padY]] }, 'Launch pad', '#475569', 0, 0, 0, { material: 'Concrete (visual)' }),
    feat(c, { type: 'revolution', segments: 32, profile: [[0.02, 0], [dia * 0.49, 0.01], [dia / 2, 0.08], [dia / 2, bodyH * 0.97], ...ogivePts(dia / 2, noseH, bodyH * 0.97)] }, 'Stage body & ogive nose — revolved (concept)', pal.secondary, 0, padY, 0, { material: 'Alloy (concept)' }),
    feat(c, { type: 'revolution', segments: 32, profile: [[dia * 0.51, 0], [dia * 0.53, 0.08], [dia * 0.51, 0.16]] }, 'Stage band (visual)', pal.primary, 0, padY + bodyH * 0.52, 0),
    featC(c, { type: 'revolution', segments: 24, profile: [[0.02, -0.035], [dia * 0.19, -0.035], [dia * 0.19, 0.035], [0.02, 0.035]] }, 'Porthole (visual)', pal.accent, [0, padY + bodyH * 0.68, dia / 2 + 0.02], { rot: [90, 0, 0], material: GLASS }),
    feat(c, { type: 'revolution', segments: 28, profile: [[dia * 0.36, 0], [dia * 0.3, 0.16], [dia * 0.12, 0.42], [dia * 0.1, 0.55]] }, 'Engine bell — revolved (concept)', '#334155', 0, 0.02, 0),
    cyl(c, 'Fuel sphere tank (concept)', pal.secondary, dia * 1.5, -dia * 0.7, dia * 0.9, dia * 0.9, 0.02),
    feat(c, { type: 'extrude', profile: rectLoop(0.275, 0.275), depth: H * 0.82, bevel: 0.02 }, 'Launch tower (concept)', '#7c2d12', dia * 1.45, 0, -dia * 0.4, { rot: [90, 0, 0] }),
    feat(c, { type: 'extrude', profile: rectLoop(dia * 0.75, 0.11), depth: 0.3, bevel: 0.02 }, 'Tower crane arm (concept)', '#7c2d12', dia * 0.95, H * 0.72, -dia * 0.4, { rot: [0, 90, 0], material: STEEL }),
  ];
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(a) * (dia / 2 + 0.3), z = Math.sin(a) * (dia / 2 + 0.3);
    out.push(feat(c, { type: 'extrude', profile: [[0, 0], [0.55, 0], [0.48, H * 0.2], [0.1, H * 0.2]], depth: 0.08, bevel: 0.015 }, `Fin ${i + 1} — extruded profile (concept)`, pal.primary, x, padY, z, { rot: [0, (-a * 180) / Math.PI, 0] }));
  }
  return out;
}

function buildTurbine(c: BuildCtx, H: number): SceneObject[] {
  const { pal, rng } = c;
  const topY = 0.4 + H;
  const hub = { x: 0.35, y: topY, z: 0.55 };
  // Category: wind turbine. Tower = single tapered revolution; nacelle =
  // lofted shell; blades = twisted airfoil sweeps from the hub.
  const out: SceneObject[] = [
    feat(c, { type: 'revolution', segments: 26, profile: [[0.02, 0], [0.9, 0], [0.9, 0.22], [0.55, 0.34], [0.52, 0.4], [0.02, 0.4]] }, 'Turbine foundation', '#a8a29e', 0, 0, 0, { material: 'Concrete (visual)' }),
    feat(c, { type: 'revolution', segments: 28, profile: [[0.02, 0], [0.31, 0.02], [0.28, H * 0.5], [0.24, H * 0.75], [0.22, H - 0.04], [0.02, H]] }, 'Tower — tapered revolution (concept)', pal.secondary, 0, 0.4, 0, { material: STEEL }),
    feat(c, {
      type: 'loft', segments: 24,
      sections: [
        { x: -0.8, points: superellipseLoop(0.2, 0.2, 2.6, 20) },
        { x: -0.3, points: superellipseLoop(0.28, 0.28, 2.6, 20) },
        { x: 0.4, points: superellipseLoop(0.28, 0.28, 2.6, 20) },
        { x: 0.8, points: superellipseLoop(0.16, 0.18, 2.6, 20) },
      ],
    }, 'Nacelle — lofted (concept)', pal.secondary, -0.25, topY - 0.28, 0, { material: 'Composite (concept)' }),
    feat(c, { type: 'extrude', profile: rectLoop(0.25, 0.35), depth: 0.07, bevel: 0.015 }, 'Tail fin (concept)', pal.primary, -1.05, topY - 0.1, 0),
    featC(c, { type: 'revolution', segments: 24, profile: [[0.02, -0.2], [0.18, -0.16], [0.21, 0.02], [0.12, 0.18], [0.02, 0.22]] }, 'Hub — revolved (concept)', pal.primary, [hub.x, hub.y, hub.z], { rot: [0, 0, -90], material: STEEL }),
  ];
  const base = rng() * 120;
  const bladeLen = H * 0.44;
  for (let i = 0; i < 3; i += 1) {
    const a = ((base + i * 120) * Math.PI) / 180;
    const radial: Pt3 = [Math.cos(a), Math.sin(a), 0];
    const perp: Pt3 = [-Math.sin(a), Math.cos(a), 0];
    const stations = [0.02, 0.5, 1].map((f) => {
      const dist = 0.15 + f * bladeLen;
      const chord = 0.34 + (0.13 - 0.34) * f;
      const twist = ((14 + (4 - 14) * f) * Math.PI) / 180;
      const centre: Pt3 = [hub.x + radial[0] * dist, hub.y + radial[1] * dist, hub.z];
      const points = airfoilLoop(chord, 0.14, 12).map(([u, v]): Pt3 => [
        centre[0] + (u * Math.cos(twist) * perp[0] + u * Math.sin(twist) * radial[0]) + v * perp[0] * 0,
        centre[1] + (u * Math.cos(twist) * perp[1] + u * Math.sin(twist) * radial[1]),
        centre[2] + v * Math.cos(twist),
      ]);
      return { at: centre, points };
    });
    out.push(featC(c, { type: 'sweep', stations, segments: 24 }, `Blade ${i + 1} — twisted airfoil sweep (concept)`, pal.secondary, [hub.x + radial[0] * (0.15 + bladeLen / 2), hub.y + radial[1] * (0.15 + bladeLen / 2), hub.z], { material: 'Composite (concept)' }));
  }
  return out;
}

function cable(c: BuildCtx, name: string, x1: number, y1: number, x2: number, y2: number, z: number): SceneObject {
  return featC(c, sweepTube([[0, 0, 0], [x2 - x1, y2 - y1, 0]], 0.03, 10), name, '#1f2937', [(x1 + x2) / 2, (y1 + y2) / 2, z], { material: STEEL });
}

function buildBridge(c: BuildCtx, segments: number): SceneObject[] {
  const { pal } = c;
  const span = segments * 3, deckY = 2.2;
  // Category: suspension bridge. Deck/piers/towers = profile extrusions;
  // cables and rails = circular-profile sweeps along their paths.
  const out: SceneObject[] = [
    slab(c, 'Water (concept)', '#0284c7', 0, 0, span + 9, 11, 0.06, 0.01, 'Water (visual)'),
    feat(c, { type: 'extrude', profile: rectLoop(1.5, 0.175), depth: span, bevel: 0.03 }, 'Bridge deck (concept)', pal.primary, 0, deckY, 0, { rot: [0, 90, 0], material: STEEL }),
    feat(c, { type: 'extrude', profile: rectLoop(1.1, 0.03), depth: span, bevel: 0.01 }, 'Deck roadway (visual)', '#1f2937', 0, deckY + 0.35, 0, { rot: [0, 90, 0] }),
  ];
  for (let i = 0; i <= segments; i += 1) {
    const x = -span / 2 + i * 3;
    out.push(feat(c, { type: 'extrude', profile: rectLoop(0.35, 1.3), depth: deckY, bevel: 0.03 }, `Pier ${i + 1} (concept)`, pal.dark, x, 0.05, 0, { rot: [90, 0, 0], material: 'Concrete (visual)' }));
  }
  const towerXs = [-span * 0.25, span * 0.25];
  for (const [ti, tx] of towerXs.entries()) {
    out.push(feat(c, { type: 'extrude', profile: rectLoop(0.3, 1.4), depth: 5.2, bevel: 0.03 }, `Tower ${ti + 1} (concept)`, pal.secondary, tx, 0, 0, { rot: [90, 0, 0], material: STEEL }));
    out.push(sph(c, `Tower beacon ${ti + 1} (visual)`, '#ef4444', tx, 0, 0.22, 5.2, [1, 1, 1], 'Lamp (visual)'));
    const anchors = [-span / 2 + 0.4, -span * 0.38, -span * 0.14, span * 0.14, span * 0.38, span / 2 - 0.4];
    for (const ax of anchors) {
      if (Math.abs(ax - tx) < 1.2) continue;
      for (const sz of [-1.25, 1.25]) out.push(cable(c, 'Suspension cable — swept (concept)', tx, 5.05, ax, deckY + 0.45, sz));
    }
  }
  for (const sz of [-1.42, 1.42]) {
    out.push(featC(c, sweepTube([[-span / 2, 0, 0], [span / 2, 0, 0]], 0.035, 10), 'Deck rail (concept)', pal.secondary, [0, deckY + 1.25, sz], { material: STEEL }));
    for (let i = 0; i <= segments * 2; i += 1) {
      const x = -span / 2 + (i * span) / (segments * 2);
      out.push(feat(c, { type: 'extrude', profile: rectLoop(0.03, 0.045), depth: 0.9, bevel: 0.01 }, 'Rail post (concept)', pal.secondary, x, deckY + 0.35, sz, { rot: [90, 0, 0], material: STEEL }));
    }
  }
  for (const lx of [-span * 0.4, 0, span * 0.4]) {
    out.push(feat(c, sweepTube([[0, -0.75, 0], [0, 0.75, 0]], 0.035, 10), 'Deck lamp post (concept)', pal.dark, lx, deckY + 0.35, -1.35, { material: STEEL }));
    out.push(sph(c, 'Deck lamp (visual)', '#fde68a', lx, -1.35, 0.2, deckY + 1.85, [1, 1, 1], 'Lamp (visual)'));
  }
  return out;
}

function buildBoat(c: BuildCtx, L: number): SceneObject[] {
  const { pal } = c;
  // Category: boat. Hull = loft through flattened-top sections tapering to
  // the bow (replaces box+cone); deck = plan-profile extrusion; mast =
  // tapered sweep; sail = triangular profile extrusion.
  const hullStation = (x: number, hw: number, hh: number, cy: number) =>
    ({ x, points: superellipseLoop(hw, hh, 2.0, 20, { cy, flatTop: hh * 0.35 }) });
  const mastStations = [0, 0.5, 1].map((f) => {
    const r = 0.05 + (0.028 - 0.05) * f;
    const y = (f - 0.5) * L * 0.55;
    const points: Pt3[] = [];
    for (let j = 0; j < 12; j += 1) {
      const a = (j / 12) * Math.PI * 2;
      points.push([r * Math.cos(a), y, r * Math.sin(a)]);
    }
    return { at: [0, y, 0] as Pt3, points };
  });
  const out: SceneObject[] = [
    slab(c, 'Water (concept)', '#0369a1', 0, 0, L + 7, L * 0.75, 0.06, 0.01, 'Water (visual)'),
    feat(c, {
      type: 'loft', segments: 26,
      sections: [
        hullStation(-L * 0.44, L * 0.135, 0.5, 0.08), hullStation(-L * 0.2, L * 0.15, 0.6, 0),
        hullStation(L * 0.12, L * 0.145, 0.56, 0.02), hullStation(L * 0.34, L * 0.105, 0.44, 0.1),
        hullStation(L * 0.48, L * 0.03, 0.3, 0.2),
      ],
    }, 'Hull — lofted (concept)', pal.primary, 0, 0.32, 0, { material: 'GRP (concept)' }),
    feat(c, { type: 'extrude', profile: [[-L * 0.44, -L * 0.16], [L * 0.28, -L * 0.17], [L * 0.5, 0], [L * 0.28, L * 0.17], [-L * 0.44, L * 0.16]], depth: 0.09, bevel: 0.02 }, 'Deck (concept)', pal.secondary, 0, 1.2, 0, { rot: [90, 0, 0] }),
    feat(c, {
      type: 'loft', segments: 22,
      sections: [
        { x: -L * 0.17, points: superellipseLoop(L * 0.09, 0.38, 2.6, 20, { flatBottom: -0.2 }) },
        { x: 0, points: superellipseLoop(L * 0.12, 0.45, 2.6, 20, { flatBottom: -0.2 }) },
        { x: L * 0.17, points: superellipseLoop(L * 0.09, 0.38, 2.6, 20, { flatBottom: -0.2 }) },
      ],
    }, 'Cabin — lofted (concept)', pal.secondary, -L * 0.18, 1.29, 0, { material: 'Composite (concept)' }),
    feat(c, { type: 'extrude', profile: rectLoop(L * 0.1, 0.22), depth: 0.06, bevel: 0.015 }, 'Cabin glazing (visual)', pal.accent, -L * 0.18 + L * 0.175, 1.65, 0, { rot: [0, 90, 0], material: GLASS }),
    featC(c, { type: 'sweep', stations: mastStations, segments: 14, smooth: false }, 'Mast — tapered sweep (concept)', '#92400e', [L * 0.16, 1.29 + L * 0.275, 0], { material: 'Timber (visual)' }),
    feat(c, { type: 'extrude', profile: [[0, 0], [-L * 0.3, 0.06], [0, L * 0.42]], depth: 0.04, bevel: 0.008 }, 'Sail (concept)', '#f8fafc', L * 0.16, 1.45, 0, { material: 'Canvas (visual)' }),
    feat(c, { type: 'revolution', segments: 20, profile: [[0.02, 0], [0.14, 0.02], [0.15, 0.4], [0.17, 0.7], [0.02, 0.7]] }, 'Stack (concept)', pal.dark, -L * 0.38, 1.29, 0, { material: STEEL }),
    // Exception: a life ring is a manufactured torus component.
    obj(c, 'torus', 'Life ring (visual)', '#ef4444', -L * 0.18, 1.35, L * 0.15, [0.42, 0.13, 0.42], {}),
  ];
  return out;
}

function buildRobot(c: BuildCtx, links: number): SceneObject[] {
  const { pal } = c;
  // Category: articulated robot arm. Links = profile sweeps along the joint
  // path; joints/base/column = revolved housings; gripper = extruded profiles.
  const jointSpec: FeatureSpec = { type: 'revolution', segments: 24, profile: [[0.02, -0.26], [0.24, -0.26], [0.27, 0], [0.24, 0.26], [0.02, 0.26]] };
  const angles = [55, -15, -55, 25];
  const joints: Pt3[] = [[0.3, 1.55, 0]];
  {
    let px = 0.3, py = 1.55;
    for (let i = 0; i < links; i += 1) {
      const a = (angles[i % angles.length] * Math.PI) / 180;
      px += Math.cos(a) * 1.45; py += Math.sin(a) * 1.45;
      joints.push([px, py, 0]);
    }
  }
  const end = joints[joints.length - 1];
  const lastA = (angles[(links - 1) % angles.length] * Math.PI) / 180;
  const out: SceneObject[] = [
    slab(c, 'Work-cell pad (visual)', '#334155', 0.6, 0, 5.4, 4.2, 0.06, 0),
    obj(c, 'torus', 'Safety ring (visual)', '#facc15', 0, 0.1, 0, [2.6, 0.12, 2.6], { material: 'Floor marking (visual)' }),
    feat(c, { type: 'revolution', segments: 28, profile: [[0.02, 0], [0.75, 0], [0.75, 0.12], [0.5, 0.3], [0.5, 0.4], [0.02, 0.4]] }, 'Robot base — revolved (concept)', pal.dark, 0, 0.05, 0, { material: STEEL }),
    feat(c, { type: 'revolution', segments: 26, profile: [[0.02, 0], [0.42, 0.02], [0.42, 0.7], [0.36, 0.95], [0.02, 0.95]] }, 'Rotating column — revolved (concept)', pal.primary, 0, 0.45, 0, { material: 'Painted steel (concept)' }),
    feat(c, { type: 'extrude', profile: rectLoop(0.45, 0.75), depth: 0.6, bevel: 0.03 }, 'Control cabinet (concept)', '#475569', -1.7, 0.05, -1.1, { rot: [90, 0, 0], material: 'Steel enclosure (visual)' }),
    sph(c, 'Status lamp (visual)', '#22c55e', -1.7, -1.1, 0.16, 1.55, [1, 1, 1], 'Lamp (visual)'),
  ];
  joints.forEach((j, i) => {
    out.push(featC(c, jointSpec, i === 0 ? 'Shoulder joint — revolved housing (concept)' : `Joint ${i} — revolved housing (concept)`, pal.dark, [j[0], j[1], j[2]], { rot: [90, 0, 0], material: STEEL }));
  });
  for (let i = 0; i < links; i += 1) {
    const a = joints[i], b = joints[i + 1];
    out.push(featC(c, { type: 'sweep', stations: orientedStations([a, b], roundedRectLoop(0.21, 0.21, 0.09, 2)), segments: 16, smooth: false }, `Arm link ${i + 1} — swept profile (concept)`, pal.primary, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0]));
  }
  const palmX = end[0] + Math.cos(lastA) * 0.28, palmY = end[1] + Math.sin(lastA) * 0.28;
  out.push(featC(c, { type: 'extrude', profile: rectLoop(0.27, 0.12), depth: 0.4, bevel: 0.02 }, 'Gripper palm (concept)', pal.dark, [palmX, palmY, 0], { rot: [0, 0, (lastA * 180) / Math.PI], material: STEEL }));
  for (const s of [-1, 1]) {
    const fx = palmX + Math.cos(lastA) * 0.4, fy = palmY + Math.sin(lastA) * 0.4;
    out.push(featC(c, { type: 'extrude', profile: rectLoop(0.15, 0.045), depth: 0.3, bevel: 0.012 }, s < 0 ? 'Gripper finger A (concept)' : 'Gripper finger B (concept)', pal.dark, [fx, fy, s * 0.17], { rot: [0, 0, (lastA * 180) / Math.PI], material: STEEL }));
  }
  return out;
}

const BUILDERS: Record<GeneratorId, (c: BuildCtx, param: number) => SceneObject[]> = {
  house: buildHouse, tower: buildTower, car: buildCar, aircraft: buildAircraft,
  drone: buildDrone, rocket: buildRocket, turbine: buildTurbine, bridge: buildBridge,
  boat: buildBoat, robot: buildRobot,
};

export interface GeneratedModel { objects: SceneObject[]; summary: string; parts: string[]; validation: string[] }

export function generateModel(id: GeneratorId, opts: GenerateOptions): GeneratedModel {
  const def = generatorById(id);
  const pal = paletteById(opts.paletteId);
  const param = opts.param ?? def.param.def;
  const scale = Math.min(3, Math.max(0.3, opts.scale ?? 1));
  const at = opts.at ?? [0, 0];
  const ctx: BuildCtx = { rng: createRng(opts.seed), pal, layer: `Gen · ${def.label}` };
  const raw = BUILDERS[id](ctx, param);
  const objects = raw.map((o) => ({
    ...o,
    position: [at[0] + o.position[0] * scale, o.position[1] * scale, at[1] + o.position[2] * scale] as Vec3,
    size: o.size.map((v) => v * scale) as Vec3,
  }));
  const annotated = annotateObjects(objects);
  // Pipeline step 9–10: validate every feature solid's topology; failures
  // are reported in the summary rather than hidden.
  const validation: string[] = [];
  let featureCount = 0;
  for (const o of annotated) {
    if (!o.feature) continue;
    featureCount += 1;
    try {
      const v = validateFeature(o.feature);
      if (!v.ok) validation.push(`${o.name}: ${v.issues.join(' ')}`);
    } catch (e) {
      validation.push(`${o.name}: ${(e as Error).message}`);
    }
  }
  const featureNote = featureCount
    ? validation.length
      ? ` · ⚠ ${validation.length} feature validation issue(s): ${validation.join(' · ')}`
      : ` · ${featureCount} feature solids watertight-validated`
    : '';
  return {
    objects: annotated,
    summary: `${def.label} — ${annotated.length} editable parts · seed “${String(opts.seed)}” · ${pal.name} palette · ×${scale.toFixed(2)} · Conceptual (unverified)${featureNote}`,
    parts: annotated.map((o) => o.name),
    validation,
  };
}

// ---------------------------------------------------------- auto-completion

export type CompleteTarget = 'vehicle' | 'building' | 'aircraft' | 'tower' | 'device';

export const COMPLETE_TARGETS: { id: CompleteTarget; label: string }[] = [
  { id: 'vehicle', label: 'Vehicle' },
  { id: 'building', label: 'Building' },
  { id: 'aircraft', label: 'Aircraft' },
  { id: 'tower', label: 'Tower' },
  { id: 'device', label: 'Device / product' },
];

export function completeSelectedAs(selected: SceneObject, target: CompleteTarget, paletteId?: string): { objects: SceneObject[]; reasons: string[] } {
  const pal = paletteById(paletteId);
  const ctx: BuildCtx = { rng: createRng('complete'), pal, layer: 'Auto-complete' };
  const [px, py, pz] = selected.position;
  const [w, h, d] = dimensions(selected);
  const top = py + h / 2;
  const bottom = py - halfHeight(selected);
  const out: SceneObject[] = [];
  const reasons: string[] = [];

  if (target === 'vehicle') {
    const cabinH = Math.max(0.45, h * 0.62);
    out.push(feat(ctx, {
      type: 'loft', segments: 22,
      sections: [
        { x: -w * 0.24, points: superellipseLoop(d * 0.34, cabinH * 0.34, 3, 20, { cy: 0.02, flatBottom: -0.1 }) },
        { x: -w * 0.05, points: superellipseLoop(d * 0.42, cabinH * 0.5, 3, 20, { cy: 0.05, flatBottom: -0.1 }) },
        { x: w * 0.12, points: superellipseLoop(d * 0.42, cabinH * 0.5, 3, 20, { cy: 0.05, flatBottom: -0.1 }) },
        { x: w * 0.24, points: superellipseLoop(d * 0.36, cabinH * 0.36, 3, 20, { cy: 0.03, flatBottom: -0.1 }) },
      ],
    }, 'Auto: cabin — lofted (concept)', pal.accent, px - w * 0.08, top, pz, { material: GLASS }));
    const r = Math.max(0.22, Math.min(0.5, bottom > 0.2 ? bottom : h * 0.42));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      out.push(feat(ctx, wheelSpec(r, 0.22), 'Auto: wheel — revolved (concept)', '#111827', px + sx * w * 0.32, 0.02, pz + sz * (d / 2 - 0.04), { rot: [90, 0, 0], material: 'Tyre (visual)' }));
    }
    out.push(feat(ctx, { type: 'extrude', profile: rectLoop(0.07, h * 0.16), depth: d * 0.9, bevel: 0.02 }, 'Auto: front bumper (concept)', pal.dark, px + w / 2 + 0.07, py - h * 0.16, pz, { rot: [0, 90, 0], material: STEEL }));
    out.push(feat(ctx, { type: 'extrude', profile: rectLoop(0.07, h * 0.16), depth: d * 0.9, bevel: 0.02 }, 'Auto: rear bumper (concept)', pal.dark, px - w / 2 - 0.07, py - h * 0.16, pz, { rot: [0, 90, 0], material: STEEL }));
    reasons.push(`Vehicle completion around “${selected.name}”: lofted glazed cabin, 4 revolved wheels to the ground, extruded bumpers.`);
  } else if (target === 'building') {
    out.push(slab(ctx, 'Auto: foundation slab', '#78716c', px, pz, w + 1.1, d + 1.1, 0.18, 0, 'Concrete (visual)'));
    if (bottom > 0.18) out.push(feat(ctx, { type: 'extrude', profile: rectLoop(w / 2, (bottom - 0.1) / 2), depth: d, bevel: 0.02 }, 'Auto: plinth infill (concept)', pal.secondary, px, 0.1, pz, { rot: [90, 0, 0] }));
    const roofH = Math.max(0.7, h * 0.38);
    out.push(feat(ctx, { type: 'extrude', profile: [[-(d + 0.9) / 2, 0], [(d + 0.9) / 2, 0], [0, roofH]], depth: w + 0.9, bevel: 0.03 }, 'Auto: roof — gable extrusion (concept)', pal.primary, px, top, pz, { rot: [0, 90, 0] }));
    const doorH = Math.min(1.9, h * 0.72);
    out.push(feat(ctx, { type: 'extrude', profile: rectLoop(Math.min(0.55, w * 0.15), doorH / 2), depth: 0.08, bevel: 0.02 }, 'Auto: door (visual)', pal.dark, px, Math.max(0.18, bottom), pz + d / 2 + 0.03, { material: 'Timber (visual)' }));
    const cols = Math.max(1, Math.floor(w / 1.8));
    for (let i = 0; i < cols; i += 1) {
      const x = cols === 1 ? px : px - w / 2 + (w / cols) * (i + 0.5);
      if (Math.abs(x - px) < 0.8) continue;
      out.push(feat(ctx, { type: 'extrude', profile: rectLoop(0.525, Math.min(0.525, h * 0.21)), depth: 0.06, bevel: 0.015 }, 'Auto: window (visual)', pal.accent, x, py - h * 0.1, pz + d / 2 + 0.03, { material: GLASS }));
    }
    reasons.push(`Building completion around “${selected.name}”: foundation, infill to ground, gable roof extrusion, door and window row.`);
  } else if (target === 'aircraft') {
    const span = Math.max(d * 2.6, w * 1.7);
    out.push(featC(ctx, wingSpec(span, w * 0.3, w * 0.18), 'Auto: main wing — swept airfoil (concept)', pal.primary, [px, py - 0.15, pz], { material: 'Composite (concept)' }));
    out.push(featC(ctx, wingSpec(span * 0.36, w * 0.16, w * 0.1), 'Auto: tailplane — swept airfoil (concept)', pal.primary, [px - w / 2 + w * 0.06, top - 0.05, pz]));
    out.push(featC(ctx, finSpec(Math.max(0.8, h * 0.8), w * 0.18, w * 0.11), 'Auto: vertical fin — swept airfoil (concept)', pal.primary, [px - w / 2 + w * 0.06, top - 0.1 + Math.max(0.8, h * 0.8) / 2, pz]));
    const noseR = Math.min(d, h) / 2 + 0.07, noseLen = Math.min(1.8, w * 0.3);
    out.push(feat(ctx, { type: 'revolution', segments: 26, profile: [[0.03, 0], [noseR * 0.98, 0.04], [noseR, noseLen * 0.25], ...ogivePts(noseR, noseLen * 0.75, noseLen * 0.25)] }, 'Auto: nose — ogive revolution (concept)', pal.accent, px + w / 2 + noseLen / 2 - 0.15, py - noseR, pz, { rot: [0, 0, -90] }));
    for (const sz of [-1, 1]) {
      out.push(featC(ctx, nacelleSpec(Math.min(d, h) * 0.27, Math.max(0.9, w * 0.22)), 'Auto: engine — revolved nacelle (concept)', pal.dark, [px + w * 0.12, py - h * 0.42, pz + sz * span * 0.2], { rot: [0, 0, -90] }));
    }
    reasons.push(`Aircraft completion around “${selected.name}”: swept-airfoil wing through the body, tailplane + fin aft, ogive nose forward, twin revolved engines.`);
  } else if (target === 'tower') {
    let y = top;
    for (let i = 0; i < 3; i += 1) {
      const sh = Math.max(0.7, h * 0.55);
      const sw = w * (1 - i * 0.12), sd = d * (1 - i * 0.12);
      out.push(feat(ctx, { type: 'extrude', profile: roundedRectLoop(sw / 2, sd / 2, 0.06, 2), depth: sh, bevel: 0.03 }, `Auto: tower stage ${i + 1} (concept)`, i % 2 ? pal.secondary : pal.primary, px, y, pz, { rot: [90, 0, 0] }));
      out.push(ringExtrude(ctx, `Auto: tower glazing S${i + 1} (visual)`, pal.accent, px, pz, sw + 0.06, sd + 0.06, sw - 0.04, sd - 0.04, sh * 0.45, y + sh * 0.25, GLASS));
      y += sh;
    }
    out.push(feat(ctx, { type: 'revolution', segments: 14, profile: [[0.04, 0], [0.025, 0.9], [0.01, 1.5]] }, 'Auto: antenna (concept)', '#94a3b8', px, y, pz, { material: STEEL }));
    reasons.push(`Tower completion on “${selected.name}”: three set-back extruded stages with annular glazing bands, capped by a revolved antenna.`);
  } else {
    out.push(feat(ctx, { type: 'extrude', profile: rectLoop(w * 0.52, Math.max(0.05, h * 0.07)), depth: d * 1.04, bevel: 0.02 }, 'Auto: lid (concept)', pal.dark, px, top, pz, { rot: [90, 0, 0] }));
    out.push(feat(ctx, { type: 'extrude', profile: rectLoop(w * 0.35, h * 0.25), depth: 0.06, bevel: 0.015 }, 'Auto: front panel (visual)', pal.accent, px, py - h * 0.18, pz + d / 2 + 0.03, { material: GLASS }));
    const dialR = Math.min(0.5, w * 0.22);
    out.push(featC(ctx, { type: 'revolution', segments: 22, profile: [[0.02, -0.06], [dialR * 0.5, -0.06], [dialR * 0.5, 0.06], [0.02, 0.06]] }, 'Auto: control dial (visual)', '#fbbf24', [px + w * 0.22, py - h * 0.05 + dialR / 2, pz + d / 2 + 0.1], { rot: [90, 0, 0], material: 'Control (visual)' }));
    out.push(feat(ctx, sweepTube([[-w * 0.25, 0, 0], [-w * 0.25, 0.14, 0], [w * 0.25, 0.14, 0], [w * 0.25, 0, 0]], 0.035, 10), 'Auto: carry handle — swept tube (concept)', pal.dark, px, top + Math.max(0.1, h * 0.14), pz, { material: STEEL }));
    if (bottom > 0.12) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        out.push(feat(ctx, { type: 'revolution', segments: 16, profile: [[0.08, 0], [0.08, bottom * 0.8], [0.13, bottom], [0.02, bottom]] }, 'Auto: foot (concept)', pal.dark, px + sx * (w / 2 - 0.18), 0, pz + sz * (d / 2 - 0.18), { material: STEEL }));
      }
      reasons.push('Device completion: lid, front panel, dial, swept carry handle, and revolved feet reaching the ground.');
    } else {
      reasons.push('Device completion: lid, front panel, dial and swept carry handle (object already sits on the ground).');
    }
  }
  return { objects: annotateObjects(out), reasons };
}

/** Whole-scene auto-completion: explainable rules over the current model. */
export function planSceneCompletion(objects: SceneObject[]): { objects: SceneObject[]; reasons: string[] } {
  const ctx: BuildCtx = { rng: createRng('scene-complete'), pal: paletteById('ocean'), layer: 'Auto-complete' };
  const out: SceneObject[] = [];
  const reasons: string[] = [];
  if (!objects.length) return { objects: out, reasons: ['Scene is empty — generate a model first, then auto-complete adds context around it.'] };

  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, minBase = Infinity;
  for (const o of objects) {
    const d = dimensions(o);
    minX = Math.min(minX, o.position[0] - d[0] / 2);
    maxX = Math.max(maxX, o.position[0] + d[0] / 2);
    minZ = Math.min(minZ, o.position[2] - d[2] / 2);
    maxZ = Math.max(maxZ, o.position[2] + d[2] / 2);
    minBase = Math.min(minBase, o.position[1] - halfHeight(o));
  }
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const spanX = maxX - minX, spanZ = maxZ - minZ;

  const hasGround = objects.some((o) => /ground|slab|pad|plaza|deck|water/i.test(o.name) && dimensions(o)[0] * dimensions(o)[2] >= spanX * spanZ * 0.55 && o.position[1] - halfHeight(o) < 0.35);
  if (!hasGround) {
    out.push(slab(ctx, 'Auto: ground slab', '#64748b', cx, cz, spanX + 4, spanZ + 4, 0.06, 0, 'Ground (visual)'));
    reasons.push(`No ground under the design — added a slab sized to the model footprint (${(spanX + 4).toFixed(1)} × ${(spanZ + 4).toFixed(1)} m).`);
  }

  if (minBase > 0.8) {
    out.push(slab(ctx, 'Auto: support plinth (concept)', '#57534e', cx, cz, spanX + 0.8, spanZ + 0.8, minBase, 0, 'Concrete (visual)'));
    reasons.push(`Everything floats ${minBase.toFixed(2)} m up — added a support plinth to the ground.`);
  }

  const walls = objects.filter((o) => (inferRole(o) === 'wall' || (o.kind === 'box' && Math.min(dimensions(o)[0], dimensions(o)[2]) <= 0.35)) && dimensions(o)[1] >= 2);
  const wallTop = walls.length ? Math.max(...walls.map((o) => o.position[1] + dimensions(o)[1] / 2)) : 0;
  const hasRoof = objects.some((o) => inferRole(o) === 'roof' && o.position[1] > wallTop - 0.6);
  if (walls.length >= 3 && !hasRoof) {
    let wx0 = Infinity, wx1 = -Infinity, wz0 = Infinity, wz1 = -Infinity;
    for (const w of walls) {
      const d = dimensions(w);
      wx0 = Math.min(wx0, w.position[0] - d[0] / 2); wx1 = Math.max(wx1, w.position[0] + d[0] / 2);
      wz0 = Math.min(wz0, w.position[2] - d[2] / 2); wz1 = Math.max(wz1, w.position[2] + d[2] / 2);
    }
    const ww = wx1 - wx0, wd = wz1 - wz0;
    out.push(feat(ctx, { type: 'extrude', profile: [[-(wd + 1.2) / 2, 0], [(wd + 1.2) / 2, 0], [0, Math.max(1.1, ww * 0.28)]], depth: ww + 1.2, bevel: 0.03 }, 'Auto: roof — gable extrusion (concept)', '#b45309', (wx0 + wx1) / 2, wallTop, (wz0 + wz1) / 2, { rot: [0, 90, 0] }));
    reasons.push(`Detected ${walls.length} wall-like objects with no roof — added a pitched gable roof extrusion over them.`);
  }

  const body = [...objects]
    .filter((o) => (o.kind === 'box' || o.kind === 'feature') && dimensions(o)[0] >= 2.5 && dimensions(o)[1] <= 1.4 && o.position[1] - halfHeight(o) < 1.2 && /body|shell|hull/i.test(o.name))
    .sort((a, b) => dimensions(b)[0] - dimensions(a)[0])[0];
  if (body) {
    const bd = dimensions(body);
    const wheelNear = objects.some((o) => /wheel/i.test(o.name) && Math.abs(o.position[0] - body.position[0]) < bd[0] / 2 && o.position[1] < body.position[1]);
    if (!wheelNear) {
      const r = 0.36;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        out.push(feat(ctx, wheelSpec(r, 0.22), 'Auto: wheel — revolved (concept)', '#111827', body.position[0] + sx * bd[0] * 0.32, 0.02, body.position[2] + sz * (bd[2] / 2 - 0.04), { rot: [90, 0, 0], material: 'Tyre (visual)' }));
      }
      out.push(feat(ctx, { type: 'loft', segments: 22, sections: [{ x: -bd[0] * 0.24, points: superellipseLoop(bd[2] * 0.34, 0.18, 3, 20, { flatBottom: -0.08 }) }, { x: 0, points: superellipseLoop(bd[2] * 0.42, 0.28, 3, 20, { flatBottom: -0.08 }) }, { x: bd[0] * 0.2, points: superellipseLoop(bd[2] * 0.36, 0.2, 3, 20, { flatBottom: -0.08 }) }] }, 'Auto: glazed cabin — lofted (concept)', '#7dd3fc', body.position[0] - bd[0] * 0.08, body.position[1] + bd[1] / 2, body.position[2], { material: GLASS }));
      reasons.push(`Detected a low, wide body (“${body.name}”) with no wheels — added four wheels and a glazed cabin.`);
    }
  }

  const fuselage = objects.find((o) => /fuselage/i.test(o.name) && dimensions(o)[0] >= 3 && dimensions(o)[0] > dimensions(o)[2]);
  if (fuselage) {
    const hasWing = objects.some((o) => /wing/i.test(o.name) && dimensions(o)[2] > dimensions(o)[0] * 2 && dimensions(o)[1] < 0.25);
    if (!hasWing) {
      const fd = dimensions(fuselage);
      out.push(featC(ctx, wingSpec(Math.max(4, fd[0] * 1.1), fd[0] * 0.28, fd[0] * 0.17), 'Auto: main wing — swept airfoil (concept)', '#93c5fd', [fuselage.position[0], fuselage.position[1] - 0.2, fuselage.position[2]], { material: 'Composite (concept)' }));
      out.push(featC(ctx, wingSpec(Math.max(1.6, fd[0] * 0.32), fd[0] * 0.16, fd[0] * 0.1), 'Auto: tailplane — swept airfoil (concept)', '#93c5fd', [fuselage.position[0] - fd[0] / 2 + 0.4, fuselage.position[1] + 0.35, fuselage.position[2]]));
      reasons.push('Detected a horizontal fuselage cylinder with no wing — added main wing and tailplane.');
    }
  }

  if (!reasons.length) reasons.push('Scene already looks complete: ground present, nothing floating, no obvious missing roof/wheels/wing detected.');
  return { objects: annotateObjects(out), reasons };
}
