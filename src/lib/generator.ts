import type { PrimitiveKind, SceneObject, Vec3 } from './domain';
import { dimensions, halfHeight, makeObject } from './domain';
import { annotateObjects } from './realism';

/**
 * GA1A Design Generator — procedural complete concept models + auto-completion.
 *
 * Deterministic (seeded): the same seed + parameters always build the same
 * model, so a design can be regenerated, shared, and iterated. Everything is
 * ordinary editable scene objects — generation never creates opaque geometry,
 * and nothing here is engineering-validated. It extends the assistant's
 * preview-before-apply contract (spec §4.12): the Studio UI shows parts
 * before placing them.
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

/** Box whose base sits at baseY. */
const box = (c: BuildCtx, n: string, col: string, x: number, z: number, w: number, h: number, d: number, baseY = 0, rotY = 0, mat?: string) =>
  obj(c, 'box', n, col, x, baseY + h / 2, z, [w, h, d], { rot: [0, rotY, 0], material: mat });
const cyl = (c: BuildCtx, n: string, col: string, x: number, z: number, dia: number, h: number, baseY = 0, rot: Vec3 = [0, 0, 0], mat?: string) =>
  obj(c, 'cylinder', n, col, x, baseY + h / 2, z, [dia, h, dia], { rot, material: mat });
const sph = (c: BuildCtx, n: string, col: string, x: number, z: number, dia: number, baseY = 0, scale: Vec3 = [1, 1, 1], mat?: string) =>
  obj(c, 'sphere', n, col, x, baseY + dia / 2, z, [dia, dia, dia], { scale, material: mat });
const cone = (c: BuildCtx, n: string, col: string, x: number, z: number, dia: number, h: number, baseY = 0, rot: Vec3 = [0, 0, 0], scale: Vec3 = [1, 1, 1]) =>
  obj(c, 'cone', n, col, x, baseY + h / 2, z, [dia, h, dia], { rot, scale });

const GLASS = 'Glass (visual)';
const STEEL = 'Concept steel';

function buildHouse(c: BuildCtx, floors: number): SceneObject[] {
  const { pal, rng } = c;
  const W = 8, D = 6.5, wallH = 2.9 * floors, t = 0.25;
  const out: SceneObject[] = [
    box(c, 'House floor slab', '#a8a29e', 0, 0, W + 0.6, 0.14, D + 0.6),
    box(c, 'Wall — north', pal.secondary, 0, -D / 2, W, wallH, t, 0.14),
    box(c, 'Wall — east', pal.secondary, W / 2, 0, t, wallH, D, 0.14),
    box(c, 'Wall — west', pal.secondary, -W / 2, 0, t, wallH, D, 0.14),
    box(c, 'Wall — south L', pal.secondary, -(0.7 + (W / 2 - 0.7) / 2), D / 2, W / 2 - 0.7, wallH, t, 0.14),
    box(c, 'Wall — south R', pal.secondary, 0.7 + (W / 2 - 0.7) / 2, D / 2, W / 2 - 0.7, wallH, t, 0.14),
    box(c, 'Wall — header over door', pal.secondary, 0, D / 2, 1.4, Math.max(0.3, wallH - 2.1), t, 2.24),
    box(c, 'Door', pal.dark, 0, D / 2 + 0.03, 1.2, 2.05, 0.08, 0.14, 0, 'Timber (visual)'),
    box(c, 'Porch slab', '#78716c', 0, D / 2 + 0.9, 2.6, 0.12, 1.7),
    box(c, 'Path', '#d6d3d1', 0, D / 2 + 2.6, 1.8, 0.05, 2.2),
  ];
  for (let f = 0; f < floors; f += 1) {
    const y = 0.14 + f * 2.9 + 0.95;
    for (const x of [-2.7, 2.7]) {
      out.push(box(c, `Window — south F${f + 1}`, pal.accent, x, D / 2 + 0.04, 1.4, 1.15, 0.06, y, 0, GLASS));
      out.push(box(c, `Window — north F${f + 1}`, pal.accent, x, -D / 2 - 0.04, 1.4, 1.15, 0.06, y, 0, GLASS));
    }
    for (const z of [-1.9, 1.9]) {
      out.push(box(c, `Window — east F${f + 1}`, pal.accent, W / 2 + 0.04, z, 0.06, 1.15, 1.3, y, 0, GLASS));
      out.push(box(c, `Window — west F${f + 1}`, pal.accent, -W / 2 - 0.04, z, 0.06, 1.15, 1.3, y, 0, GLASS));
    }
    if (f > 0) out.push(box(c, `Floor band F${f + 1}`, pal.primary, 0, 0, W + 0.16, 0.22, D + 0.16, 0.14 + f * 2.9 - 0.11));
  }
  out.push(cone(c, 'Roof (concept)', pal.primary, 0, 0, W + 1.7, 2.3, 0.14 + wallH, [0, 0, 0], [1, 1, (D + 1.4) / (W + 1.7)]));
  out.push(box(c, 'Chimney', '#b91c1c', W * 0.28, -D * 0.18, 0.55, 1.3, 0.55, wallH + 0.9));
  for (const [x, z] of [[-W / 2 - 0.8, D / 2 + 0.5], [W / 2 + 0.8, D / 2 + 0.5], [-W / 2 - 0.7, -D / 2 - 0.4]] as const) {
    out.push(sph(c, 'Garden shrub (concept)', rng() > 0.4 ? '#16a34a' : '#15803d', x, z, 0.75 + rng() * 0.3));
  }
  out.push(sph(c, 'Door knob', '#fbbf24', 0.42, D / 2 + 0.12, 0.11, 1.0, [1, 1, 1], 'Metal (visual)'));
  return out;
}

function buildTower(c: BuildCtx, floors: number): SceneObject[] {
  const { pal, rng } = c;
  const W = 4.6, D = 4.6, fh = 0.95, H = floors * fh;
  const out: SceneObject[] = [
    box(c, 'Tower plaza', '#78716c', 0, 0, W + 3.4, 0.16, D + 3.4),
    box(c, 'Tower core', pal.secondary, 0, 0, W, H, D, 0.16, 0, 'Concept glazing system'),
    box(c, 'Entrance', pal.dark, 0, D / 2 + 0.05, 1.7, 2.2, 0.1, 0.16, 0, GLASS),
    box(c, 'Entrance canopy', pal.primary, 0, D / 2 + 0.7, 2.6, 0.14, 1.3, 2.36),
    box(c, 'Roof plant', pal.dark, -0.9, -0.8, 1.9, 0.75, 1.6, 0.16 + H),
    cyl(c, 'Antenna', '#94a3b8', 1.2, 1.0, 0.09, 1.9, 0.16 + H, [0, 0, 0], STEEL),
    sph(c, 'Aviation beacon (visual)', '#ef4444', 1.2, 1.0, 0.2, 0.16 + H + 1.9, [1, 1, 1], 'Lamp (visual)'),
  ];
  for (let f = 0; f < floors; f += 1) {
    if (rng() < 0.12) continue; // a mechanical/plant floor
    const y = 0.16 + f * fh + 0.32;
    out.push(box(c, `Windows S F${f + 1}`, pal.accent, 0, D / 2 + 0.03, W * 0.82, 0.42, 0.06, y, 0, GLASS));
    out.push(box(c, `Windows N F${f + 1}`, pal.accent, 0, -D / 2 - 0.03, W * 0.82, 0.42, 0.06, y, 0, GLASS));
    out.push(box(c, `Windows E F${f + 1}`, pal.accent, W / 2 + 0.03, 0, 0.06, 0.42, D * 0.82, y, 0, GLASS));
    out.push(box(c, `Windows W F${f + 1}`, pal.accent, -W / 2 - 0.03, 0, 0.06, 0.42, D * 0.82, y, 0, GLASS));
  }
  out.push(box(c, 'Accent fin', pal.primary, 0, D / 2 + 0.1, 0.55, H, 0.14, 0.16, 0, STEEL));
  return out;
}

function buildCar(c: BuildCtx, L: number): SceneObject[] {
  const { pal, rng } = c;
  const W = L * 0.43, r = 0.34 * (L / 4.4);
  const bodyBase = r + 0.1;
  const out: SceneObject[] = [
    box(c, 'Display pad', '#334155', 0, 0, L + 2.6, 0.05, W + 2.2),
    box(c, 'Lower body', pal.dark, 0, 0, L * 0.97, 0.3, W * 0.97, bodyBase),
    box(c, 'Body shell (concept)', pal.primary, 0, 0, L, 0.58, W, bodyBase + 0.22, 0, 'Painted concept surface'),
    box(c, 'Glazed cabin', pal.accent, -L * 0.07, 0, L * 0.47, 0.52, W * 0.84, bodyBase + 0.78, 0, GLASS),
    box(c, 'Roof', pal.primary, -L * 0.07, 0, L * 0.43, 0.09, W * 0.8, bodyBase + 1.3),
    box(c, 'Front grille', pal.dark, L / 2 + 0.02, 0, 0.06, 0.3, W * 0.55, bodyBase + 0.32),
    box(c, 'Rear light bar', '#ef4444', -L / 2 - 0.02, 0, 0.06, 0.16, W * 0.7, bodyBase + 0.55, 0, 'Lamp (visual)'),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * L * 0.32, z = sz * (W / 2 - 0.06);
    out.push(cyl(c, 'Wheel (concept)', '#111827', x, z, r * 2, 0.24, 0.02, [90, 0, 0], 'Tyre (visual)'));
    out.push(cyl(c, 'Wheel hub', '#cbd5e1', x, z + sz * 0.02, r, 0.26, 0.02, [90, 0, 0], 'Metal (visual)'));
    out.push(sph(c, 'Headlamp (visual)', '#fde68a', L / 2 + 0.03, sz * W * 0.3, 0.17, bodyBase + 0.5, [1, 1, 1], 'Lamp (visual)'));
    out.push(box(c, 'Mirror (concept)', pal.dark, L * 0.17, sz * (W / 2 + 0.1), 0.09, 0.16, 0.22, bodyBase + 1.12));
  }
  if (rng() > 0.35) {
    out.push(box(c, 'Rear spoiler blade', pal.dark, -L * 0.46, 0, 0.34, 0.06, W * 0.82, bodyBase + 1.18, 0, STEEL));
    out.push(box(c, 'Spoiler post L', pal.dark, -L * 0.46, -W * 0.28, 0.08, 0.3, 0.08, bodyBase + 0.88));
    out.push(box(c, 'Spoiler post R', pal.dark, -L * 0.46, W * 0.28, 0.08, 0.3, 0.08, bodyBase + 0.88));
  }
  return out;
}

function buildAircraft(c: BuildCtx, span: number): SceneObject[] {
  const { pal } = c;
  const len = span * 0.96, cy = 1.7;
  const out: SceneObject[] = [
    obj(c, 'cylinder', 'Fuselage (concept)', pal.secondary, 0, cy, 0, [1.5, len, 1.5], { rot: [0, 0, 90], material: 'Aluminium (concept)' }),
    obj(c, 'cone', 'Nose cone (concept)', pal.primary, len / 2 + 0.8, cy, 0, [1.5, 1.7, 1.5], { rot: [0, 0, -90] }),
    sph(c, 'Cockpit glazing (visual)', pal.accent, len * 0.27, 0, 1.15, cy - 0.12, [1.5, 0.72, 1], GLASS),
    box(c, 'Window band (visual)', pal.dark, 0, 0, len * 0.62, 0.2, 1.54, cy + 0.18, 0, GLASS),
    box(c, 'Main wing (concept)', pal.primary, len * 0.02, 0, len * 0.17, 0.1, span, cy - 0.28, 0, 'Composite (concept)'),
    box(c, 'Tailplane (concept)', pal.primary, -len / 2 + 0.45, 0, len * 0.13, 0.09, span * 0.34, cy + 0.35),
    box(c, 'Vertical fin (concept)', pal.primary, -len / 2 + 0.45, 0, len * 0.17, 1.35, 0.1, cy + 0.55),
    cyl(c, 'Landing gear — nose', pal.dark, len * 0.26, 0, 0.09, 0.95, 0, [0, 0, 0], STEEL),
    cyl(c, 'Landing gear — main L', pal.dark, -len * 0.12, -0.7, 0.09, 0.95, 0, [0, 0, 0], STEEL),
    cyl(c, 'Landing gear — main R', pal.dark, -len * 0.12, 0.7, 0.09, 0.95, 0, [0, 0, 0], STEEL),
  ];
  for (const sz of [-1, 1]) {
    out.push(obj(c, 'cylinder', 'Engine nacelle (concept)', pal.dark, len * 0.16, cy - 0.62, sz * span * 0.21, [0.55, 1.5, 0.55], { rot: [0, 0, 90] }));
    out.push(obj(c, 'cylinder', 'Engine intake (visual)', '#0f172a', len * 0.16 + 0.76, cy - 0.62, sz * span * 0.21, [0.46, 0.05, 0.46], { rot: [0, 0, 90] }));
    out.push(cyl(c, 'Wheel — main (concept)', '#111827', -len * 0.12, sz * 0.7, 0.52, 0.2, 0.02, [90, 0, 0], 'Tyre (visual)'));
  }
  out.push(cyl(c, 'Wheel — nose (concept)', '#111827', len * 0.26, 0, 0.4, 0.16, 0.02, [90, 0, 0], 'Tyre (visual)'));
  return out;
}

function buildDrone(c: BuildCtx, s: number): SceneObject[] {
  const { pal, rng } = c;
  const bodyY = 0.55;
  const out: SceneObject[] = [
    box(c, 'Drone body (concept)', pal.dark, 0, 0, s * 0.44, 0.2, s * 0.44, bodyY, 0, 'Composite (concept)'),
    box(c, 'Battery pack', pal.primary, 0, 0, s * 0.3, 0.12, s * 0.3, bodyY + 0.2),
    sph(c, 'Camera gimbal (visual)', pal.accent, s * 0.16, 0.1, 0.26, bodyY - 0.18, [1, 1, 1], 'Optics (visual)'),
    box(c, 'Arm pair A (concept)', pal.dark, 0, 0, s * 1.18, 0.07, 0.13, bodyY + 0.06, 45, STEEL),
    box(c, 'Arm pair B (concept)', pal.dark, 0, 0, s * 1.18, 0.07, 0.13, bodyY + 0.06, -45, STEEL),
  ];
  const corner = s * 0.44;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * corner, z = sz * corner;
    out.push(cyl(c, 'Motor (concept)', '#1f2937', x, z, 0.17, 0.2, bodyY + 0.1, [0, 0, 0], STEEL));
    out.push(obj(c, 'torus', 'Rotor ring (concept)', pal.secondary, x, bodyY + 0.42, z, [s * 0.36, 0.035, s * 0.36], { material: 'Composite (visual)' }));
    out.push(box(c, 'Rotor blade (visual)', pal.secondary, x, z, s * 0.33, 0.02, 0.055, bodyY + 0.4, rng() * 180));
    out.push(cyl(c, 'Landing leg', pal.dark, x * 0.55, z * 0.55, 0.05, bodyY, 0, [0, 0, 0], STEEL));
    out.push(sph(c, 'Nav light (visual)', sz > 0 ? '#22c55e' : '#ef4444', x, z, 0.07, bodyY + 0.3, [1, 1, 1], 'Lamp (visual)'));
  }
  return out;
}

function buildRocket(c: BuildCtx, H: number): SceneObject[] {
  const { pal } = c;
  const dia = H * 0.19, bodyH = H * 0.72, padY = 0.25;
  const out: SceneObject[] = [
    cyl(c, 'Launch pad', '#475569', 0, 0, dia * 2.3, padY, 0, [0, 0, 0], 'Concrete (visual)'),
    cyl(c, 'Rocket body (concept)', pal.secondary, 0, 0, dia, bodyH, padY, [0, 0, 0], 'Alloy (concept)'),
    cone(c, 'Nose cone (concept)', pal.primary, 0, 0, dia, H * 0.28, padY + bodyH),
    cyl(c, 'Stage band (visual)', pal.primary, 0, 0, dia * 1.04, 0.16, padY + bodyH * 0.52),
    cyl(c, 'Porthole (visual)', pal.accent, 0, dia / 2 + 0.02, dia * 0.38, 0.07, padY + bodyH * 0.68, [90, 0, 0], GLASS),
    cone(c, 'Engine bell (concept)', '#334155', 0, 0, dia * 0.66, 0.55, padY - 0.3, [180, 0, 0]),
    cyl(c, 'Fuel sphere tank (concept)', pal.secondary, dia * 1.5, -dia * 0.7, dia * 0.9, dia * 0.9, 0.02),
    box(c, 'Launch tower (concept)', '#7c2d12', dia * 1.45, -dia * 0.4, 0.55, H * 0.82, 0.55, 0),
    box(c, 'Tower crane arm (concept)', '#7c2d12', dia * 0.95, -dia * 0.4, dia * 1.5, 0.22, 0.3, H * 0.72, 0, STEEL),
  ];
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const x = Math.cos(a) * (dia / 2 + 0.12), z = Math.sin(a) * (dia / 2 + 0.12);
    out.push(box(c, `Fin ${i + 1} (concept)`, pal.primary, x, z, 0.55, H * 0.2, 0.08, padY, (-a * 180) / Math.PI));
  }
  return out;
}

function buildTurbine(c: BuildCtx, H: number): SceneObject[] {
  const { pal, rng } = c;
  const topY = 0.4 + H;
  const hub = { x: 0.35, y: topY, z: 0.55 };
  const out: SceneObject[] = [
    cyl(c, 'Turbine foundation', '#a8a29e', 0, 0, 1.8, 0.4, 0, [0, 0, 0], 'Concrete (visual)'),
    cyl(c, 'Tower lower (concept)', pal.secondary, 0, 0, 0.62, H * 0.55, 0.4, [0, 0, 0], STEEL),
    cyl(c, 'Tower upper (concept)', pal.secondary, 0, 0, 0.44, H * 0.47, 0.4 + H * 0.55, [0, 0, 0], STEEL),
    box(c, 'Nacelle (concept)', pal.secondary, -0.25, 0, 1.6, 0.55, 0.55, topY - 0.27, 0, 'Composite (concept)'),
    box(c, 'Tail fin (concept)', pal.primary, -1.05, 0, 0.5, 0.7, 0.07, topY - 0.1),
    sph(c, 'Hub (concept)', pal.primary, hub.x, hub.z, 0.42, hub.y - 0.21, [1, 1, 1], STEEL),
  ];
  const base = rng() * 120;
  const bladeLen = H * 0.44;
  for (let i = 0; i < 3; i += 1) {
    const a = ((base + i * 120) * Math.PI) / 180;
    const cx = hub.x + Math.cos(a) * (bladeLen / 2 + 0.15);
    const cy = hub.y + Math.sin(a) * (bladeLen / 2 + 0.15);
    out.push(obj(c, 'box', `Blade ${i + 1} (concept)`, pal.secondary, cx, cy, hub.z, [0.3, bladeLen, 0.06], { rot: [0, 0, (a * 180) / Math.PI - 90], material: 'Composite (concept)' }));
  }
  return out;
}

function cable(c: BuildCtx, name: string, x1: number, y1: number, x2: number, y2: number, z: number): SceneObject {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return obj(c, 'box', name, '#1f2937', (x1 + x2) / 2, (y1 + y2) / 2, z, [len, 0.06, 0.06], { rot: [0, 0, ang], material: STEEL });
}

function buildBridge(c: BuildCtx, segments: number): SceneObject[] {
  const { pal } = c;
  const span = segments * 3, deckY = 2.2;
  const out: SceneObject[] = [
    box(c, 'Water (concept)', '#0284c7', 0, 0, span + 9, 0.06, 11, 0.01, 0, 'Water (visual)'),
    box(c, 'Bridge deck (concept)', pal.primary, 0, 0, span, 0.35, 3, deckY, 0, STEEL),
    box(c, 'Deck roadway (visual)', '#1f2937', 0, 0, span, 0.06, 2.2, deckY + 0.35),
  ];
  for (let i = 0; i <= segments; i += 1) {
    const x = -span / 2 + i * 3;
    out.push(box(c, `Pier ${i + 1} (concept)`, pal.dark, x, 0, 0.7, deckY, 2.6, 0.05, 0, 'Concrete (visual)'));
  }
  const towerXs = [-span * 0.25, span * 0.25];
  for (const [ti, tx] of towerXs.entries()) {
    out.push(box(c, `Tower ${ti + 1} (concept)`, pal.secondary, tx, 0, 0.6, 5.2, 2.8, 0, 0, STEEL));
    out.push(sph(c, `Tower beacon ${ti + 1} (visual)`, '#ef4444', tx, 0, 0.22, 5.2, [1, 1, 1], 'Lamp (visual)'));
    const anchors = [-span / 2 + 0.4, -span * 0.38, -span * 0.14, span * 0.14, span * 0.38, span / 2 - 0.4];
    for (const ax of anchors) {
      if (Math.abs(ax - tx) < 1.2) continue;
      for (const sz of [-1.25, 1.25]) out.push(cable(c, 'Suspension cable (concept)', tx, 5.05, ax, deckY + 0.45, sz));
    }
  }
  for (const sz of [-1.42, 1.42]) {
    out.push(box(c, 'Deck rail (concept)', pal.secondary, 0, sz, span, 0.07, 0.07, deckY + 1.25, 0, STEEL));
    for (let i = 0; i <= segments * 2; i += 1) {
      const x = -span / 2 + (i * span) / (segments * 2);
      out.push(box(c, 'Rail post (concept)', pal.secondary, x, sz, 0.06, 0.9, 0.06, deckY + 0.35));
    }
  }
  for (const lx of [-span * 0.4, 0, span * 0.4]) {
    out.push(cyl(c, 'Deck lamp post (concept)', pal.dark, lx, -1.35, 0.07, 1.5, deckY + 0.35, [0, 0, 0], STEEL));
    out.push(sph(c, 'Deck lamp (visual)', '#fde68a', lx, -1.35, 0.2, deckY + 1.85, [1, 1, 1], 'Lamp (visual)'));
  }
  return out;
}

function buildBoat(c: BuildCtx, L: number): SceneObject[] {
  const { pal } = c;
  const out: SceneObject[] = [
    box(c, 'Water (concept)', '#0369a1', 0, 0, L + 7, 0.06, L * 0.75, 0.01, 0, 'Water (visual)'),
    box(c, 'Hull (concept)', pal.primary, -L * 0.06, 0, L * 0.72, 0.85, L * 0.3, 0.35, 0, 'GRP (concept)'),
    obj(c, 'cone', 'Bow (concept)', pal.primary, L * 0.42, 0.78, 0, [L * 0.3, L * 0.34, L * 0.3], { rot: [0, 0, -90] }),
    box(c, 'Deck (concept)', pal.secondary, -L * 0.04, 0, L * 0.88, 0.09, L * 0.34, 1.2),
    box(c, 'Cabin (concept)', pal.secondary, -L * 0.18, 0, L * 0.34, 0.9, L * 0.24, 1.29, 0, 'Composite (concept)'),
    box(c, 'Cabin glazing (visual)', pal.accent, -L * 0.18 + L * 0.175, 0, 0.06, 0.45, L * 0.2, 1.65, 0, GLASS),
    cyl(c, 'Mast (concept)', '#92400e', L * 0.16, 0, 0.09, L * 0.55, 1.29, [0, 0, 0], 'Timber (visual)'),
    box(c, 'Sail (concept)', '#f8fafc', L * 0.16 - L * 0.16, 0, 0.05, L * 0.42, L * 0.3, 1.45, 0, 'Canvas (visual)'),
    cyl(c, 'Stack (concept)', pal.dark, -L * 0.38, 0, 0.28, 0.7, 1.29, [0, 0, 0], STEEL),
    obj(c, 'torus', 'Life ring (visual)', '#ef4444', -L * 0.18, 1.35, L * 0.15, [0.42, 0.13, 0.42], {}),
  ];
  return out;
}

function buildRobot(c: BuildCtx, links: number): SceneObject[] {
  const { pal } = c;
  const out: SceneObject[] = [
    box(c, 'Work-cell pad (visual)', '#334155', 0.6, 0, 5.4, 0.06, 4.2),
    obj(c, 'torus', 'Safety ring (visual)', '#facc15', 0, 0.1, 0, [2.6, 0.12, 2.6], { material: 'Floor marking (visual)' }),
    cyl(c, 'Robot base (concept)', pal.dark, 0, 0, 1.5, 0.4, 0.05, [0, 0, 0], STEEL),
    cyl(c, 'Rotating column (concept)', pal.primary, 0, 0, 0.85, 0.95, 0.45, [0, 0, 0], 'Painted steel (concept)'),
    box(c, 'Control cabinet (concept)', '#475569', -1.7, -1.1, 0.9, 1.5, 0.6, 0.05, 0, 'Steel enclosure (visual)'),
    sph(c, 'Status lamp (visual)', '#22c55e', -1.7, -1.1, 0.16, 1.55, [1, 1, 1], 'Lamp (visual)'),
  ];
  const angles = [55, -15, -55, 25];
  let px = 0.3, py = 1.55;
  const jointH = 0.42, linkLen = 1.45;
  out.push(sph(c, 'Shoulder joint (concept)', pal.dark, px, 0, 0.52, py - 0.26, [1, 1, 1], STEEL));
  for (let i = 0; i < links; i += 1) {
    const a = (angles[i % angles.length] * Math.PI) / 180;
    const cx = px + Math.cos(a) * (linkLen / 2);
    const cy = py + Math.sin(a) * (linkLen / 2);
    out.push(obj(c, 'box', `Arm link ${i + 1} (concept)`, pal.primary, cx, cy, 0, [linkLen, jointH, jointH], { rot: [0, 0, (a * 180) / Math.PI] }));
    px += Math.cos(a) * linkLen;
    py += Math.sin(a) * linkLen;
    out.push(sph(c, `Joint ${i + 1} (concept)`, pal.dark, px, 0, 0.46, py - 0.23, [1, 1, 1], STEEL));
  }
  out.push(box(c, 'Gripper palm (concept)', pal.dark, px + 0.28, 0, 0.55, 0.24, 0.4, py - 0.12, 0, STEEL));
  out.push(box(c, 'Gripper finger A (concept)', pal.dark, px + 0.62, -0.17, 0.3, 0.09, 0.3, py - 0.34, 0, STEEL));
  out.push(box(c, 'Gripper finger B (concept)', pal.dark, px + 0.62, 0.17, 0.3, 0.09, 0.3, py - 0.34, 0, STEEL));
  return out;
}

const BUILDERS: Record<GeneratorId, (c: BuildCtx, param: number) => SceneObject[]> = {
  house: buildHouse, tower: buildTower, car: buildCar, aircraft: buildAircraft,
  drone: buildDrone, rocket: buildRocket, turbine: buildTurbine, bridge: buildBridge,
  boat: buildBoat, robot: buildRobot,
};

export interface GeneratedModel { objects: SceneObject[]; summary: string; parts: string[] }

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
  return {
    objects: annotated,
    summary: `${def.label} — ${annotated.length} editable parts · seed “${String(opts.seed)}” · ${pal.name} palette · ×${scale.toFixed(2)} · Conceptual (unverified)`,
    parts: annotated.map((o) => o.name),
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
    out.push(box(ctx, 'Auto: cabin (concept)', pal.accent, px - w * 0.08, pz, w * 0.48, Math.max(0.45, h * 0.62), d * 0.84, top, 0, GLASS));
    out.push(box(ctx, 'Auto: roof (concept)', pal.primary, px - w * 0.08, pz, w * 0.44, 0.09, d * 0.78, top + Math.max(0.45, h * 0.62)));
    const r = Math.max(0.22, Math.min(0.5, bottom > 0.2 ? bottom : h * 0.42));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      out.push(cyl(ctx, 'Auto: wheel (concept)', '#111827', px + sx * w * 0.32, pz + sz * (d / 2 - 0.04), r * 2, 0.22, 0.02, [90, 0, 0], 'Tyre (visual)'));
      out.push(cyl(ctx, 'Auto: hub (visual)', '#cbd5e1', px + sx * w * 0.32, pz + sz * (d / 2 - 0.02), r, 0.24, 0.02, [90, 0, 0], 'Metal (visual)'));
    }
    out.push(box(ctx, 'Auto: front bumper (concept)', pal.dark, px + w / 2 + 0.07, pz, 0.14, h * 0.32, d * 0.9, py - h * 0.16, 0, STEEL));
    out.push(box(ctx, 'Auto: rear bumper (concept)', pal.dark, px - w / 2 - 0.07, pz, 0.14, h * 0.32, d * 0.9, py - h * 0.16, 0, STEEL));
    reasons.push(`Vehicle completion around “${selected.name}”: glazed cabin + roof, 4 wheels to the ground, bumpers.`);
  } else if (target === 'building') {
    out.push(box(ctx, 'Auto: foundation slab', '#78716c', px, pz, w + 1.1, 0.18, d + 1.1, 0));
    if (bottom > 0.18) out.push(box(ctx, 'Auto: plinth infill (concept)', pal.secondary, px, pz, w, bottom - 0.1, d, 0.1));
    const roofH = Math.max(0.7, h * 0.38);
    out.push(cone(ctx, 'Auto: roof (concept)', pal.primary, px, pz, Math.max(w, d) + 0.9, roofH, top, [0, 0, 0], [1, 1, Math.min(d, w) / Math.max(d, w)]));
    const doorH = Math.min(1.9, h * 0.72);
    out.push(box(ctx, 'Auto: door (visual)', pal.dark, px, pz + d / 2 + 0.04, Math.min(1.1, w * 0.3), doorH, 0.08, Math.max(0.18, bottom), 0, 'Timber (visual)'));
    const cols = Math.max(1, Math.floor(w / 1.8));
    for (let i = 0; i < cols; i += 1) {
      const x = cols === 1 ? px : px - w / 2 + (w / cols) * (i + 0.5);
      if (Math.abs(x - px) < 0.8) continue;
      out.push(box(ctx, 'Auto: window (visual)', pal.accent, x, pz + d / 2 + 0.04, 1.05, Math.min(1.05, h * 0.42), 0.06, py - h * 0.1, 0, GLASS));
    }
    reasons.push(`Building completion around “${selected.name}”: foundation, infill to ground, roof, door and window row.`);
  } else if (target === 'aircraft') {
    const span = Math.max(d * 2.6, w * 1.7);
    out.push(box(ctx, 'Auto: main wing (concept)', pal.primary, px, pz, w * 0.3, 0.1, span, py - 0.2, 0, 'Composite (concept)'));
    out.push(box(ctx, 'Auto: tailplane (concept)', pal.primary, px - w / 2 + w * 0.06, pz, w * 0.16, 0.09, span * 0.36, top - 0.15));
    out.push(box(ctx, 'Auto: vertical fin (concept)', pal.primary, px - w / 2 + w * 0.06, pz, w * 0.18, Math.max(0.8, h * 0.8), 0.1, top - 0.1));
    out.push(cone(ctx, 'Auto: nose cone (concept)', pal.accent, px + w / 2 + Math.min(1.4, w * 0.22), pz, Math.min(d, h) + 0.15, Math.min(1.8, w * 0.3), py - Math.min(d, h) / 2, [0, 0, -90]));
    for (const sz of [-1, 1]) {
      out.push(obj(ctx, 'cylinder', 'Auto: engine (concept)', pal.dark, px + w * 0.12, py - h * 0.42, pz + sz * span * 0.2, [Math.min(d, h) * 0.55, Math.max(0.9, w * 0.22), Math.min(d, h) * 0.55], { rot: [0, 0, 90] }));
    }
    reasons.push(`Aircraft completion around “${selected.name}”: wing through the body, tailplane + fin aft, nose cone forward, twin engines.`);
  } else if (target === 'tower') {
    let y = top;
    for (let i = 0; i < 3; i += 1) {
      const sh = Math.max(0.7, h * 0.55);
      out.push(box(ctx, `Auto: tower stage ${i + 1} (concept)`, i % 2 ? pal.secondary : pal.primary, px, pz, w * (1 - i * 0.12), sh, d * (1 - i * 0.12), y));
      out.push(box(ctx, `Auto: tower glazing S${i + 1} (visual)`, pal.accent, px, pz + (d * (1 - i * 0.12)) / 2 + 0.03, w * (1 - i * 0.12) * 0.8, sh * 0.45, 0.06, y + sh * 0.25, 0, GLASS));
      y += sh;
    }
    out.push(cyl(ctx, 'Auto: antenna (concept)', '#94a3b8', px, pz, 0.08, 1.5, y, [0, 0, 0], STEEL));
    reasons.push(`Tower completion on “${selected.name}”: three set-back stages with a glazing band, capped by an antenna.`);
  } else {
    out.push(box(ctx, 'Auto: lid (concept)', pal.dark, px, pz, w * 1.04, Math.max(0.1, h * 0.14), d * 1.04, top));
    out.push(box(ctx, 'Auto: front panel (visual)', pal.accent, px, pz + d / 2 + 0.03, w * 0.7, h * 0.5, 0.06, py - h * 0.18, 0, GLASS));
    out.push(cyl(ctx, 'Auto: control dial (visual)', '#fbbf24', px + w * 0.22, pz + d / 2 + 0.1, Math.min(0.5, w * 0.22), 0.12, py - h * 0.05, [90, 0, 0], 'Control (visual)'));
    out.push(obj(ctx, 'torus', 'Auto: carry handle (concept)', pal.dark, px, top + Math.max(0.1, h * 0.14) + 0.1, pz, [Math.min(w, d) * 0.5, 0.09, Math.min(w, d) * 0.5], { material: STEEL }));
    if (bottom > 0.12) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        out.push(cyl(ctx, 'Auto: foot (concept)', pal.dark, px + sx * (w / 2 - 0.18), pz + sz * (d / 2 - 0.18), 0.16, bottom, 0, [0, 0, 0], STEEL));
      }
      reasons.push('Device completion: lid, front panel, dial, handle, and feet reaching the ground.');
    } else {
      reasons.push('Device completion: lid, front panel, dial and carry handle (object already sits on the ground).');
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

  const hasGround = objects.some((o) => o.kind === 'plane' && o.size[0] * o.size[2] >= spanX * spanZ * 0.55 && o.position[1] < 0.35);
  if (!hasGround) {
    out.push(obj(ctx, 'plane', 'Auto: ground slab', '#64748b', cx, 0.03, cz, [spanX + 4, 0.06, spanZ + 4], { material: 'Ground (visual)' }));
    reasons.push(`No ground under the design — added a slab sized to the model footprint (${(spanX + 4).toFixed(1)} × ${(spanZ + 4).toFixed(1)} m).`);
  }

  if (minBase > 0.8) {
    out.push(box(ctx, 'Auto: support plinth (concept)', '#57534e', cx, cz, spanX + 0.8, minBase, spanZ + 0.8, 0, 0, 'Concrete (visual)'));
    reasons.push(`Everything floats ${minBase.toFixed(2)} m up — added a support plinth to the ground.`);
  }

  const walls = objects.filter((o) => o.kind === 'box' && dimensions(o)[1] >= 2 && Math.min(dimensions(o)[0], dimensions(o)[2]) <= 0.35);
  const wallTop = walls.length ? Math.max(...walls.map((o) => o.position[1] + dimensions(o)[1] / 2)) : 0;
  const hasRoof = objects.some((o) => o.kind === 'cone' && o.position[1] > wallTop - 0.6);
  if (walls.length >= 3 && !hasRoof) {
    let wx0 = Infinity, wx1 = -Infinity, wz0 = Infinity, wz1 = -Infinity;
    for (const w of walls) {
      const d = dimensions(w);
      wx0 = Math.min(wx0, w.position[0] - d[0] / 2); wx1 = Math.max(wx1, w.position[0] + d[0] / 2);
      wz0 = Math.min(wz0, w.position[2] - d[2] / 2); wz1 = Math.max(wz1, w.position[2] + d[2] / 2);
    }
    const ww = wx1 - wx0, wd = wz1 - wz0;
    out.push(cone(ctx, 'Auto: roof (concept)', '#b45309', (wx0 + wx1) / 2, (wz0 + wz1) / 2, Math.max(ww, wd) + 1.2, Math.max(1.1, ww * 0.28), wallTop, [0, 0, 0], [1, 1, wd / Math.max(ww, wd)]));
    reasons.push(`Detected ${walls.length} wall-like objects with no roof — added a pitched cone roof over them.`);
  }

  const body = [...objects]
    .filter((o) => o.kind === 'box' && dimensions(o)[0] >= 2.5 && dimensions(o)[1] <= 1.4 && o.position[1] - halfHeight(o) < 1.2)
    .sort((a, b) => dimensions(b)[0] - dimensions(a)[0])[0];
  if (body) {
    const bd = dimensions(body);
    const wheelNear = objects.some((o) => (o.kind === 'cylinder' || o.kind === 'torus') && Math.abs(o.position[0] - body.position[0]) < bd[0] / 2 && o.position[1] < body.position[1]);
    if (!wheelNear) {
      const r = 0.36;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        out.push(cyl(ctx, 'Auto: wheel (concept)', '#111827', body.position[0] + sx * bd[0] * 0.32, body.position[2] + sz * (bd[2] / 2 - 0.04), r * 2, 0.22, 0.02, [90, 0, 0], 'Tyre (visual)'));
      }
      out.push(box(ctx, 'Auto: glazed cabin (concept)', '#7dd3fc', body.position[0] - bd[0] * 0.08, body.position[2], bd[0] * 0.48, 0.55, bd[2] * 0.84, body.position[1] + bd[1] / 2, 0, GLASS));
      reasons.push(`Detected a low, wide body (“${body.name}”) with no wheels — added four wheels and a glazed cabin.`);
    }
  }

  const fuselage = objects.find((o) => o.kind === 'cylinder' && o.size[1] >= 3 && Math.abs(Math.abs(o.rotationDeg[2]) - 90) < 20);
  if (fuselage) {
    const hasWing = objects.some((o) => o.kind === 'box' && dimensions(o)[2] > dimensions(o)[0] * 2 && dimensions(o)[1] < 0.25);
    if (!hasWing) {
      const fd = dimensions(fuselage);
      out.push(box(ctx, 'Auto: main wing (concept)', '#93c5fd', fuselage.position[0], fuselage.position[2], fd[0] * 0.28, 0.1, Math.max(4, fd[0] * 1.1), fuselage.position[1] - 0.25, 0, 'Composite (concept)'));
      out.push(box(ctx, 'Auto: tailplane (concept)', '#93c5fd', fuselage.position[0] - fd[0] / 2 + 0.4, fuselage.position[2], fd[0] * 0.16, 0.09, Math.max(1.6, fd[0] * 0.32), fuselage.position[1] + 0.3));
      reasons.push('Detected a horizontal fuselage cylinder with no wing — added main wing and tailplane.');
    }
  }

  if (!reasons.length) reasons.push('Scene already looks complete: ground present, nothing floating, no obvious missing roof/wheels/wing detected.');
  return { objects: annotateObjects(out), reasons };
}
