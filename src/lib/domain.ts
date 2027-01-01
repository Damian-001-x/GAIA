/**
 * GA1A domain core — framework-free, UI-free, renderer-free.
 *
 * The project model is the source of truth (spec §8). The Three.js viewport
 * is only a tessellation/display layer over these objects; it never owns
 * data. Canonical units are metres; display-unit conversion is explicit (§8.3).
 * Native project format: schemaVersion 1 JSON (`.ga1a`), documented in
 * docs/ARCHITECTURE.md.
 */

import { airfoilLoop, buildFeatureMesh, featureBounds, meshBounds, meshVolumeM3, rectLoop, roundedRectLoop, superellipseLoop, type FeatureSpec } from './features';

export type Vec3 = [number, number, number];
/**
 * 'feature' = parametric feature solid (loft/revolution/sweep/extrude — see
 * lib/features.ts); the design-intent default for generated geometry. The
 * primitive kinds remain only for the kernel exception path: palette parts,
 * construction references and simple manufactured components (tanks, rings).
 */
export type PrimitiveKind = 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus' | 'feature';
export type StudioId =
  | 'core' | 'architecture' | 'mechanical' | 'product'
  | 'automotive' | 'aerospace' | 'electrical' | 'industrial';
export type UnitSystem = 'metric' | 'imperial';

/** Visualisation environments (spec Phase: real-world context). Rendering-only:
 *  environment geometry is scene context and is never part of model exports. */
export type EnvId = 'studio' | 'outdoor' | 'city' | 'desert' | 'snow' | 'night';

export interface EnvironmentMeta {
  id: EnvId; name: string; description: string;
  skyTop: string; skyBottom: string; ground: string; fog: string;
  sunColor: string; sunIntensity: number; hemiIntensity: number;
  /** Image-based-lighting strength (scene.environmentIntensity) per context:
   *  a bright studio reflects strongly; night barely at all. */
  envMapIntensity: number;
}

export const ENVIRONMENTS: EnvironmentMeta[] = [
  { id: 'studio', name: 'Studio', description: 'Neutral production-studio backdrop', skyTop: '#0d1626', skyBottom: '#070b12', ground: '#111827', fog: '#0b0f16', sunColor: '#ffffff', sunIntensity: 2.4, hemiIntensity: 1.1, envMapIntensity: 0.55 },
  { id: 'outdoor', name: 'Outdoor · day', description: 'Grass, trees and open sky', skyTop: '#5ea9e6', skyBottom: '#cfe8f7', ground: '#3f7a3a', fog: '#bcd9ea', sunColor: '#fff3d6', sunIntensity: 2.6, hemiIntensity: 1.25, envMapIntensity: 0.35 },
  { id: 'city', name: 'City', description: 'Asphalt ground with surrounding blocks', skyTop: '#7d93ad', skyBottom: '#d7dee6', ground: '#3a3f47', fog: '#aeb9c4', sunColor: '#ffffff', sunIntensity: 2.1, hemiIntensity: 1.05, envMapIntensity: 0.4 },
  { id: 'desert', name: 'Desert', description: 'Sand, dunes and warm haze', skyTop: '#e8a558', skyBottom: '#f7ddae', ground: '#d9b77c', fog: '#eec98f', sunColor: '#ffd9a0', sunIntensity: 2.8, hemiIntensity: 0.95, envMapIntensity: 0.3 },
  { id: 'snow', name: 'Snowfield', description: 'Snow ground and pines', skyTop: '#9db8d2', skyBottom: '#eef3f8', ground: '#e8eef4', fog: '#dde7f0', sunColor: '#ffffff', sunIntensity: 2.2, hemiIntensity: 1.35, envMapIntensity: 0.5 },
  { id: 'night', name: 'Night', description: 'Dark sky, stars and city silhouettes', skyTop: '#05081a', skyBottom: '#16204a', ground: '#1a2233', fog: '#0d1430', sunColor: '#9db8ff', sunIntensity: 0.85, hemiIntensity: 0.45, envMapIntensity: 0.12 },
];

export function environmentById(id?: string): EnvironmentMeta {
  return ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[0];
}

/** Evidence labels (Realism Guide §16.3). Every derived number in GA1A carries
 *  one of these — concept geometry is never silently presented as verified. */
export type Confidence = 'verified' | 'calculated' | 'estimated' | 'conceptual' | 'unknown' | 'requires-review';

export const CONFIDENCE_LABELS: Record<Confidence, string> = {
  verified: 'Verified', calculated: 'Calculated', estimated: 'Estimated',
  conceptual: 'Conceptual', unknown: 'Unknown', 'requires-review': 'Requires review',
};

/** 2D sketch entities (§14.2 Geometry / Mechanical+Electrical studios). Points
 *  are plan coordinates in metres: {x, z}; `y` is the optional elevation for
 *  vertical runs (schematic boards, pipework). */
export type SketchKind = 'point' | 'line' | 'rectangle' | 'circle' | 'symbol';
export interface SketchPoint { x: number; z: number }
export interface SketchConstraint { id: string; type: 'horizontal' | 'vertical' | 'coincident' | 'parallel' | 'perpendicular' | 'dimension' | 'note'; label: string; targetId?: string }
export interface SketchEntity {
  id: string; kind: SketchKind; name: string; layer: string;
  visible: boolean; locked: boolean; color: string;
  points: SketchPoint[]; radius?: number;
  /** Electrical symbol type when kind==='symbol' (battery, motor, …). */
  symbol?: string;
  /** Net label for wires (sketch lines joining symbols) and symbols. */
  net?: string; role?: string;
  constraints: SketchConstraint[];
}

/** Project comment anchored to an object (§10.4 collaboration, local-first). */
export interface ProjectComment {
  id: string; objectId: string | null; author: string; body: string;
  resolved: boolean; createdAt: string;
}

/** Named building level / datum elevation (Architecture studio). */
export interface ProjectLevel { id: string; name: string; elevation: number }

/** A saved click-to-click measurement between two world points (metres). */
export interface ProjectMeasurement { id: string; label: string; a: Vec3; b: Vec3; createdAt: string }

/** A share link with an access role (§10.4). Roles gate editing in the store. */
export type AccessRole = 'owner' | 'editor' | 'reviewer' | 'viewer';
export interface ShareLink { id: string; role: Exclude<AccessRole, 'owner'>; label: string; createdAt: string }


export interface SceneObject {
  id: string;
  name: string;
  kind: PrimitiveKind;
  layer: string;
  /** Hex colour, e.g. "#38bdf8". */
  color: string;
  /** Free-form material / finish label (metadata, not a validated material). */
  material: string;
  visible: boolean;
  locked: boolean;
  /** Metres. */
  position: Vec3;
  /** Degrees, applied XYZ. Kept human-readable in the native file. */
  rotationDeg: Vec3;
  scale: Vec3;
  /**
   * Primitive dimensions in metres.
   * box/plane: [width, height, depth] · sphere: [diameter, diameter, diameter]
   * cylinder/cone: [diameter, height, diameter] · torus: [outer Ø, tube Ø, outer Ø]
   * feature: bounding-box dimensions of the parametric solid (the mesh is
   * generated from `feature`; size acts as a stretch scale over the spec).
   */
  size: Vec3;
  /** Parametric feature definition (kind 'feature' only): loft / revolution /
   *  sweep / extrude spec. Additive optional field — older files without it
   *  are pure primitives and load unchanged. */
  feature?: FeatureSpec;
  /** Group membership (§14.2 group/ungroup) — objects keep world transforms. */
  groupId?: string;
  /** Functional role within its system (wall, wheel, governing body…), used by
   *  schedules, realism checks and studio tools. Free-form, trimmed. */
  role?: string;
  /** Evidence label for this object/claim (Realism Guide §16.3). */
  confidence?: Confidence;
  /** Explicit material profile id (see lib/materials); derived from `material` when absent. */
  materialProfile?: string;
  /** Design-intent note: purpose, assumptions, unresolved questions. */
  notes?: string;
}

/** Full-system customisation, stored inside the project file so a shared
 *  .ga1a carries its presentation + workspace preferences with it. */
export interface ProjectCustomisation {
  theme: 'dark' | 'light';
  accent: string;
  density: 'comfortable' | 'compact';
  snapStep: number;
  shadows: boolean;
  showGrid: boolean;
  showAxes: boolean;
  /** 0..1 — how much surrounding environment context is shown. */
  envIntensity: number;
  defaultColor: string;
  defaultLayer: string;
}

export const DEFAULT_CUSTOMISATION: ProjectCustomisation = {
  theme: 'dark', accent: '#22d3ee', density: 'comfortable', snapStep: 0.25,
  shadows: true, showGrid: true, showAxes: true, envIntensity: 0.7,
  defaultColor: '#38bdf8', defaultLayer: 'Layer 1',
};

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const SNAP_STEPS = [0.1, 0.25, 0.5, 1];

export function getCustomisation(
  project?: { customisation?: Partial<ProjectCustomisation> | null } | null,
): ProjectCustomisation {
  const c = { ...DEFAULT_CUSTOMISATION, ...(project?.customisation ?? {}) };
  if (c.theme !== 'light') c.theme = 'dark';
  if (c.density !== 'compact') c.density = 'comfortable';
  if (!HEX_RE.test(c.accent)) c.accent = DEFAULT_CUSTOMISATION.accent;
  if (!HEX_RE.test(c.defaultColor)) c.defaultColor = DEFAULT_CUSTOMISATION.defaultColor;
  if (!SNAP_STEPS.includes(c.snapStep)) c.snapStep = 0.25;
  c.envIntensity = Math.min(1, Math.max(0, Number.isFinite(c.envIntensity) ? c.envIntensity : 0.7));
  c.shadows = c.shadows !== false;
  c.showGrid = c.showGrid !== false;
  c.showAxes = c.showAxes !== false;
  if (!c.defaultLayer?.trim()) c.defaultLayer = DEFAULT_CUSTOMISATION.defaultLayer;
  return c;
}

export interface Ga1aProject {
  /** Native format version. Bump only with a migration (§8.4). */
  schemaVersion: 1;
  id: string;
  name: string;
  studio: StudioId;
  units: UnitSystem;
  createdAt: string;
  updatedAt: string;
  objects: SceneObject[];
  /** Named checkpoints (spec §10.3) — label + full object snapshot. */
  checkpoints: { id: string; label: string; at: string; objects: SceneObject[]; message?: string; author?: string }[];
  /** Visualisation environment; additive optional field (schema stays v1). */
  environment?: EnvId;
  /** Full-system customisation; additive optional field (schema stays v1). */
  customisation?: ProjectCustomisation;
  /** 2D sketch layer: drafting entities, schematic symbols/wires. */
  sketches?: SketchEntity[];
  /** Collaboration comments (sync with the project document, §10.4). */
  comments?: ProjectComment[];
  /** Named levels/datums for architecture + elevation-based placement. */
  levels?: ProjectLevel[];
  /** Saved measurements between world points. */
  measurements?: ProjectMeasurement[];
  /** Share links + roles (§10.4). */
  sharing?: ShareLink[];
  /** Owning account id when known (cloud rows also enforce owner via RLS). */
  ownerId?: string;
}

export const PRIMITIVE_KINDS: PrimitiveKind[] = ['box', 'sphere', 'cylinder', 'cone', 'plane', 'torus'];

export const STUDIOS: { id: StudioId; name: string; tagline: string; accent: string }[] = [
  { id: 'core', name: 'Core Modelling', tagline: 'General-purpose 2D/3D workspace', accent: '#22d3ee' },
  { id: 'architecture', name: 'Architecture & Construction', tagline: 'Sites, buildings and spaces — concept stage', accent: '#f59e0b' },
  { id: 'mechanical', name: 'Mechanical Engineering', tagline: 'Parts, assemblies and fits', accent: '#818cf8' },
  { id: 'product', name: 'Product & Industrial Design', tagline: 'Products, enclosures and equipment', accent: '#34d399' },
  { id: 'automotive', name: 'Automotive Design', tagline: 'Vehicle concepts and packaging', accent: '#f472b6' },
  { id: 'aerospace', name: 'Aerospace & Space Systems', tagline: 'Aircraft / spacecraft concepts — not certified', accent: '#60a5fa' },
  { id: 'electrical', name: 'Electrical & Electronics', tagline: 'Schematic concepts and layouts', accent: '#facc15' },
  { id: 'industrial', name: 'Industrial & Infrastructure', tagline: 'Facilities and equipment layouts', accent: '#fb923c' },
];

export function studioById(id: StudioId) {
  return STUDIOS.find((s) => s.id === id) ?? STUDIOS[0];
}

let counter = 0;
export function createId(prefix = 'obj'): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

const DEFAULT_SIZES: Record<PrimitiveKind, Vec3> = {
  box: [1.6, 1.0, 1.2],
  sphere: [1.1, 1.1, 1.1],
  cylinder: [1.0, 1.4, 1.0],
  cone: [1.2, 1.4, 1.2],
  plane: [3.2, 0.06, 2.4],
  torus: [1.4, 0.42, 1.4],
  feature: [1, 1, 1],
};

export const KIND_LABELS: Record<PrimitiveKind, string> = {
  box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', plane: 'Plane / slab', torus: 'Torus', feature: 'Feature solid',
};

export function defaultSize(kind: PrimitiveKind): Vec3 {
  return [...DEFAULT_SIZES[kind]] as Vec3;
}

/** Keep size coherent per kind (e.g. a sphere stays spherical). */
export function normalizeSize(kind: PrimitiveKind, size: Vec3): Vec3 {
  const clamp = (v: number) => Math.min(200, Math.max(0.02, Number.isFinite(v) ? v : 0.02));
  const [a, b, c] = size.map(clamp);
  if (kind === 'sphere') return [a, a, a];
  if (kind === 'cylinder' || kind === 'cone') return [a, b, a];
  if (kind === 'torus') return [a, b, a];
  return [a, b, c];
}

export function makeObject(
  kind: PrimitiveKind,
  overrides: Partial<SceneObject> = {},
): SceneObject {
  return {
    id: createId('obj'),
    name: overrides.name ?? `${KIND_LABELS[kind]} ${Math.floor(Math.random() * 900 + 100)}`,
    kind,
    layer: overrides.layer ?? 'Layer 1',
    color: overrides.color ?? '#38bdf8',
    material: overrides.material ?? 'Concept material — unassigned',
    visible: overrides.visible ?? true,
    locked: overrides.locked ?? false,
    ...(overrides.groupId ? { groupId: overrides.groupId } : {}),
    ...(overrides.role ? { role: overrides.role } : {}),
    ...(overrides.confidence ? { confidence: overrides.confidence } : {}),
    ...(overrides.materialProfile ? { materialProfile: overrides.materialProfile } : {}),
    ...(overrides.feature ? { feature: overrides.feature } : {}),
    ...(overrides.notes ? { notes: overrides.notes } : {}),
    position: overrides.position ?? [0, 0.5, 0],
    rotationDeg: overrides.rotationDeg ?? [0, 0, 0],
    scale: overrides.scale ?? [1, 1, 1],
    size: normalizeSize(kind, overrides.size ?? defaultSize(kind)),
  };
}

/**
 * Rotation-aware vertical half-extent (centre → lowest point).
 * Uses the Y row of R = Rx·Ry·Rz (matching Three.js Euler XYZ + our
 * geometry3d compose order) over the primitive's local half-extents × scale.
 */
export function halfHeight(o: SceneObject): number {
  return dimensions(o)[1] / 2;
}

/** Approximate solid volume in m³ (display meshes, labelled approximate). */
export function approxVolume(o: SceneObject): number {
  const s = o.scale[0] * o.scale[1] * o.scale[2];
  const [a, b, c] = o.size;
  if (o.kind === 'feature' && o.feature) {
    // True tessellated volume of the parametric solid, scaled by the
    // effective stretch (size over spec bounds × object scale). Imported
    // lazily via the module graph (features.ts is type-only toward domain,
    // so there is no runtime cycle).
    try {
      const mesh = buildFeatureMesh(o.feature);
      const bounds = meshBounds(mesh.positions);
      const stretch = [0, 1, 2].map((i) => (o.scale[i] * o.size[i]) / Math.max(1e-6, bounds.size[i]));
      return meshVolumeM3(mesh.positions, mesh.indices) * stretch[0] * stretch[1] * stretch[2];
    } catch {
      return a * b * c * s * 0.6; // broken spec → conservative fallback, flagged by admin scan
    }
  }
  switch (o.kind) {
    case 'box': case 'plane': return a * b * c * s;
    case 'sphere': { const r = a / 2; return (4 / 3) * Math.PI * r ** 3 * s; }
    case 'cylinder': return Math.PI * (a / 2) ** 2 * b * s;
    case 'cone': return (Math.PI * (a / 2) ** 2 * b) / 3 * s;
    case 'torus': { const R = Math.max(0.01, a / 2 - b / 2); const r = b / 2; return 2 * Math.PI * Math.PI * R * r * r * s; }
    case 'feature': return a * b * c * s * 0.6; // spec handled above; spec-less fallback
  }
}

/** Overall dimensions (unrotated local size × scale), metres. */
/**
 * World-axis-aligned bounding-box dimensions: local extents rotated by the
 * object's Euler rotation (R = Rx·Ry·Rz, matching three.js 'XYZ'),
 * extent_i = Σ_j |R_ij| · full_j. Identical to size×scale when unrotated;
 * correctly reports e.g. a rotX-90° slab extrusion as [w, thickness, d]
 * instead of its local [w, d, thickness]. Schedules, drawings, plan
 * projection and scene-completion detection all read world dims from here.
 */
export function dimensions(o: SceneObject): Vec3 {
  const [a, b, c] = o.size;
  let hx = a / 2, hy = b / 2, hz = c / 2;
  if (o.kind === 'sphere') { hx = hy = hz = a / 2; }
  if (o.kind === 'torus') { hy = b / 2; hx = hz = a / 2; }
  hx *= Math.abs(o.scale[0]); hy *= Math.abs(o.scale[1]); hz *= Math.abs(o.scale[2]);
  const rad = (d: number) => (d * Math.PI) / 180;
  const [rx, ry, rz] = o.rotationDeg.map(rad);
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  const m = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const half = [hx, hy, hz];
  return m.map((row) => 2 * (Math.abs(row[0]) * half[0] + Math.abs(row[1]) * half[1] + Math.abs(row[2]) * half[2])) as Vec3;
}

// ---------------------------------------------------------------- units (§8.3)

export function metresToFeetInches(m: number): string {
  const totalInches = m * 39.3701;
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches - feet * 12;
  const whole = Math.floor(inches);
  const frac = inches - whole;
  const eighths = Math.round(frac * 8);
  let inchText = `${whole}`;
  if (eighths === 8) return metresToFeetInches(m + 0.003);
  if (eighths > 0) {
    const glyphs = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];
    inchText = whole === 0 ? glyphs[eighths] : `${whole}${glyphs[eighths]}`;
  }
  return feet > 0 ? `${feet}′ ${inchText}″` : `${inchText}″`;
}

export function formatLength(m: number, units: UnitSystem): string {
  if (!Number.isFinite(m)) return '—';
  return units === 'imperial' ? metresToFeetInches(m) : `${m.toFixed(2)} m`;
}

export function formatVolume(m3: number, units: UnitSystem): string {
  if (!Number.isFinite(m3)) return '—';
  return units === 'imperial' ? `${(m3 * 35.3147).toFixed(2)} ft³` : `${m3.toFixed(3)} m³`;
}

// ------------------------------------------------------------- templates (§14.1.4)
// Templates are feature-based starting assemblies (ADR-0004): slabs are
// sketch-profile extrusions, walls are annular extrusions, bodies are
// lofts, tanks/bosses are revolutions — never primitive stacks.

export type TemplateId = 'blank' | StudioId;

function tplFeat(spec: FeatureSpec, name: string, color: string, cx: number, baseY: number, cz: number, opts: Partial<SceneObject> & { rot?: Vec3 } = {}): SceneObject {
  const { rot, ...rest } = opts;
  const b = featureBounds(spec).size;
  const size: Vec3 = [Math.max(0.02, b[0]), Math.max(0.02, b[1]), Math.max(0.02, b[2])];
  const o = makeObject('feature', { ...rest, name, color, position: [cx, baseY, cz], size, rotationDeg: rot ?? rest.rotationDeg ?? [0, 0, 0], feature: spec });
  o.position[1] = baseY + halfHeight(o);
  return o;
}

function tplFeatC(spec: FeatureSpec, name: string, color: string, centre: Vec3, opts: Partial<SceneObject> & { rot?: Vec3 } = {}): SceneObject {
  const { rot, ...rest } = opts;
  const b = featureBounds(spec).size;
  const size: Vec3 = [Math.max(0.02, b[0]), Math.max(0.02, b[1]), Math.max(0.02, b[2])];
  return makeObject('feature', { ...rest, name, color, position: centre, size, rotationDeg: rot ?? rest.rotationDeg ?? [0, 0, 0], feature: spec });
}

/** Flat slab from a rounded-rect sketch profile extrusion (rotated flat). */
const tplSlab = (name: string, color: string, w: number, d: number, thick: number, cx: number, cz: number, baseY: number, opts: Partial<SceneObject> & { rot?: Vec3 } = {}): SceneObject =>
  tplFeat({ type: 'extrude', profile: roundedRectLoop(w / 2, d / 2, Math.min(0.08, w / 4, d / 4), 2), depth: thick, bevel: Math.min(0.03, thick * 0.3) }, name, color, cx, baseY, cz, { rot: [90, 0, 0], ...opts });

/** Bevelled prismatic part as ONE profile extrusion (not a scaled cube). */
const tplBox = (name: string, color: string, w: number, h: number, d: number, cx: number, baseY: number, cz: number, opts: Partial<SceneObject> & { rot?: Vec3 } = {}): SceneObject =>
  tplFeat({ type: 'extrude', profile: rectLoop(w / 2, h / 2), depth: d, bevel: Math.min(0.025, w * 0.18, h * 0.18, d * 0.3) }, name, color, cx, baseY, cz, opts);

/** Wheel as one revolved solid: tyre carcass + rim face + hub, single profile. */
const tplWheelSpec = (r: number, w: number): FeatureSpec => ({
  type: 'revolution', segments: 30,
  profile: [[0.02, -w / 2], [r * 0.52, -w / 2], [r * 0.92, -w / 2 + 0.015], [r, -w * 0.3], [r, w * 0.3], [r * 0.92, w / 2 - 0.015], [r * 0.52, w / 2], [0.02, w / 2]],
});

export function templateObjects(template: TemplateId): SceneObject[] {
  switch (template) {
    case 'blank':
    case 'core':
      return [tplSlab('Ground slab', '#64748b', 12, 12, 0.06, 0, 0, 0, { layer: 'Site', material: 'Ground (visual)' })];
    case 'architecture':
      return [
        tplSlab('Site slab', '#78716c', 12, 9, 0.06, 0, 0, 0, { layer: 'Site', material: 'Concrete (visual)' }),
        tplFeat({
          type: 'extrude', segments: 36,
          profile: roundedRectLoop(3.5, 2.5, 0.06, 2),
          inner: roundedRectLoop(3.25, 2.25, 0.05, 2),
          depth: 3,
        }, 'Wall shell — annular extrusion (concept)', '#e7e5e4', 0, 0.06, 0, { rot: [90, 0, 0], layer: 'Architecture', material: 'Masonry (visual)', role: 'wall', notes: 'One annular wall-ring extrusion (ADR-0004); openings to be reviewed.' }),
        tplFeat({
          type: 'extrude', profile: [[-3.1, 0], [3.1, 0], [0, 1.6]], depth: 7.6, bevel: 0.03,
        }, 'Gable roof — profile extrusion (concept)', '#b45309', 0, 3.06, 0, { rot: [0, 90, 0], layer: 'Architecture', material: 'Roofing (visual)', role: 'roof' }),
        tplSlab('Interior floor', '#a8a29e', 6.8, 4.8, 0.06, 0, 0, 0.06, { layer: 'Architecture', material: 'Concrete (visual)' }),
        tplBox('Window glazing (concept)', '#7dd3fc', 1.6, 1.2, 0.06, -1.6, 1.2, 2.53, { layer: 'Openings', material: 'Glass (visual)', role: 'opening-window' }),
        tplBox('Window glazing (concept)', '#7dd3fc', 1.6, 1.2, 0.06, 1.6, 1.2, 2.53, { layer: 'Openings', material: 'Glass (visual)', role: 'opening-window' }),
      ];
    case 'mechanical':
      return [
        tplFeat({ type: 'extrude', profile: roundedRectLoop(2.2, 1.5, 0.08, 2), depth: 0.36, bevel: 0.03 }, 'Base plate — extruded (concept)', '#94a3b8', 0, 0, 0, { rot: [90, 0, 0], layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
        tplFeat({ type: 'revolution', segments: 36, profile: [[0.03, 0], [0.75, 0], [0.75, 0.95], [0.66, 1.08], [0.03, 1.08]] }, 'Boss — revolved (concept)', '#818cf8', -1.2, 0.36, 0, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
        tplFeat({ type: 'revolution', segments: 28, profile: [[0.03, -0.03], [0.3, -0.03], [0.3, 0.03], [0.03, 0.03]] }, 'Bore (visual)', '#1e293b', -1.2, 1.44, 0, { layer: 'Part 1', material: 'Dark bore (visual)', role: 'mechanical-part' }),
        tplBox('Key block — extruded (concept)', '#38bdf8', 1.4, 0.6, 1.0, 1.2, 0.36, 0, { layer: 'Part 1', material: 'Concept steel', role: 'mechanical-part' }),
        ...([-1.9, 1.9].flatMap((x) => [-1.2, 1.2].map((z) =>
          tplFeat({ type: 'revolution', segments: 6, profile: [[0.03, 0], [0.09, 0], [0.13, 0.1], [0.13, 0.2], [0.05, 0.26], [0.03, 0.26]] }, 'Bolt — hex-head revolution (concept)', '#cbd5e1', x, 0.36, z, { layer: 'Fasteners', material: 'Concept steel', role: 'mechanical-part' })))),
      ];
    case 'product':
      return [
        ...([-1.05, 1.05].flatMap((x) => [-0.68, 0.68].map((z) =>
          tplFeat({ type: 'revolution', segments: 22, profile: [[0.03, 0], [0.15, 0], [0.15, 0.08], [0.1, 0.12], [0.03, 0.12]] }, 'Foot — revolved pad (concept)', '#334155', x, 0, z, { layer: 'Product', material: 'Rubber (visual)', role: 'component' })))),
        tplFeat({ type: 'extrude', profile: roundedRectLoop(1.3, 0.75, 0.12, 3), depth: 1.8, bevel: 0.04 }, 'Enclosure body — extruded shell (concept)', '#34d399', 0, 0.12, 0, { layer: 'Product', material: 'Plastic (visual)', role: 'primary-structure', notes: 'Wall thickness/process (moulding?) to confirm.' }),
        tplSlab('Lid — extruded (concept)', '#065f46', 2.75, 1.95, 0.14, 0, 0, 1.62, { layer: 'Product', material: 'Plastic (visual)', role: 'primary-structure' }),
        tplBox('Display (concept)', '#0ea5e9', 1.2, 0.05, 0.85, -0.55, 1.76, 0, { layer: 'Product', material: 'Glass (visual)', role: 'electrical' }),
        tplFeat({ type: 'revolution', segments: 28, profile: [[0.03, 0], [0.27, 0], [0.27, 0.08], [0.2, 0.14], [0.03, 0.14]] }, 'Control dial — revolved (concept)', '#fbbf24', 0.8, 1.76, 0, { layer: 'Product', material: 'Plastic (visual)', role: 'component' }),
      ];
    case 'automotive': {
      const L = 4.6, W = L * 0.43, r = 0.34 * (L / 4.4), bodyBase = r + 0.1;
      const bodyStations: [number, number, number, number][] = [
        [-0.5, 0.3, 0.16, -0.1], [-0.42, 0.44, 0.26, -0.04], [-0.2, 0.5, 0.32, 0],
        [0.05, 0.5, 0.33, 0], [0.3, 0.47, 0.29, -0.02], [0.44, 0.42, 0.22, -0.05], [0.5, 0.3, 0.14, -0.07],
      ];
      return [
        tplSlab('Ground reference', '#475569', 8, 4, 0.06, 0, 0, 0, { layer: 'Site', material: 'Ground (visual)' }),
        tplFeat({
          type: 'loft', segments: 28,
          sections: bodyStations.map(([fx, hw, hh, cy]) => ({ x: fx * L, points: superellipseLoop(hw * W, hh * (L / 4.4) * 2, 2.8, 24, { cy }) })),
        }, 'Body shell — lofted (concept)', '#f472b6', 0, bodyBase, 0, { layer: 'Body', material: 'Painted concept surface' }),
        tplFeat({
          type: 'loft', segments: 24,
          sections: [
            { x: -0.24 * L, points: superellipseLoop(W * 0.34, 0.2, 3, 22, { cy: 0.02, flatBottom: -0.12 }) },
            { x: -0.1 * L, points: superellipseLoop(W * 0.42, 0.27, 3, 22, { cy: 0.05, flatBottom: -0.12 }) },
            { x: 0.08 * L, points: superellipseLoop(W * 0.42, 0.27, 3, 22, { cy: 0.05, flatBottom: -0.12 }) },
            { x: 0.2 * L, points: superellipseLoop(W * 0.35, 0.2, 3, 22, { cy: 0.03, flatBottom: -0.12 }) },
          ],
        }, 'Cabin — lofted (concept)', '#7dd3fc', -L * 0.07, bodyBase + 0.42, 0, { layer: 'Body', material: 'Glass (visual)' }),
        ...([-1, 1].flatMap((sx) => [-1, 1].map((sz) =>
          tplFeat(tplWheelSpec(r, 0.3), 'Wheel — revolved (concept)', '#111827', sx * L * 0.32, 0.02, sz * (W / 2 - 0.06), { rot: [90, 0, 0], layer: 'Wheels', material: 'Tyre (visual)' })))),
      ];
    }
    case 'aerospace':
      return [
        tplSlab('Display plinth', '#475569', 9, 7, 0.08, 0, 0, 0, { layer: 'Site', material: 'Concrete (visual)' }),
        tplBox('Support pylon — extruded (concept)', '#64748b', 0.5, 0.8, 0.5, 0, 0.08, 0, { layer: 'Site', material: 'Concept steel' }),
        tplFeatC({
          type: 'loft', segments: 28,
          sections: [[-3.5, 0.5], [-2, 0.72], [0, 0.78], [2, 0.7], [3.2, 0.48], [3.9, 0.16]].map(([x, rr]) => ({ x, points: superellipseLoop(rr, rr, 2, 20) })),
        }, 'Fuselage — lofted (concept)', '#e2e8f0', [0, 1.6, 0], { layer: 'Airframe', material: 'Aluminium (concept)', role: 'primary-structure' }),
        tplFeatC({ type: 'extrude', profile: airfoilLoop(1.5, 0.12, 16), depth: 6.4, bevel: 0.01 }, 'Main wing — airfoil extrusion (concept)', '#93c5fd', [0.2, 1.45, 0], { layer: 'Airframe', material: 'Composite (concept)', role: 'wing' }),
        tplFeatC({ type: 'extrude', profile: airfoilLoop(0.9, 0.12, 14), depth: 2.6, bevel: 0.01 }, 'Tailplane — airfoil extrusion (concept)', '#93c5fd', [-3.3, 1.85, 0], { layer: 'Airframe', material: 'Composite (concept)', role: 'wing' }),
        tplFeatC({ type: 'extrude', profile: [[-0.5, 0], [0.45, 0], [0.15, 1.35], [-0.3, 1.35]], depth: 0.1, bevel: 0.015 }, 'Fin — profile extrusion (concept)', '#93c5fd', [-3.3, 2.5, 0], { layer: 'Airframe', material: 'Composite (concept)', role: 'wing' }),
      ];
    case 'electrical':
      return [
        tplSlab('Floor reference', '#475569', 7, 4, 0.05, 0, 0, 0, { layer: 'Site', material: 'Ground (visual)' }),
        tplBox('Panel board — extruded (concept)', '#facc15', 3.4, 2.4, 0.16, 0, 0.2, 0, { layer: 'Panel', material: 'Painted surface (visual)', role: 'electrical', notes: 'Concept placement — protection design by qualified electrician.' }),
        tplBox('Breaker row — extruded (concept)', '#1f2937', 1.4, 0.7, 0.12, -0.9, 1.35, 0.14, { layer: 'Panel', material: 'Plastic (visual)', role: 'electrical' }),
        tplBox('Controller module — extruded (concept)', '#38bdf8', 0.9, 1.1, 0.18, 0.95, 1.1, 0.2, { layer: 'Devices', material: 'Plastic (visual)', role: 'electrical' }),
        tplFeatC({ type: 'revolution', segments: 22, profile: [[0.03, -0.05], [0.11, -0.05], [0.1, 0.03], [0.05, 0.08], [0.03, 0.08]] }, 'Indicator lamp — revolved (concept)', '#ef4444', [0.95, 1.2, 0.32], { rot: [90, 0, 0], layer: 'Devices', material: 'Lamp (visual)' }),
      ];
    case 'industrial':
      return [
        tplSlab('Facility floor', '#57534e', 14, 10, 0.06, 0, 0, 0, { layer: 'Site', material: 'Ground (visual)' }),
        tplBox('Machine 1 — extruded (concept)', '#fb923c', 2.6, 1.8, 1.8, -3.4, 0, -2, { layer: 'Equipment', material: 'Painted surface (visual)', role: 'primary-structure' }),
        tplBox('Conveyor frame — extruded (concept)', '#94a3b8', 5.2, 0.5, 1.1, 1.6, 0.45, -2, { layer: 'Equipment', material: 'Concept steel', role: 'primary-structure' }),
        tplBox('Conveyor belt (visual)', '#1f2937', 5.2, 0.08, 0.9, 1.6, 0.95, -2, { layer: 'Equipment', material: 'Rubber (visual)', role: 'component' }),
        tplFeat({ type: 'revolution', segments: 30, profile: [[0.03, 0], [0.72, 0.06], [0.9, 0.45], [0.9, 1.75], [0.72, 2.14], [0.03, 2.2]] }, 'Tank — revolved vessel (concept)', '#e7e5e4', 4.2, 0, 2.4, { layer: 'Equipment', material: 'Aluminium (concept)', role: 'tank', notes: 'Pressure/contents unspecified — concept only.' }),
        tplBox('Rack upright L — extruded (concept)', '#3b82f6', 0.14, 2.4, 1.2, -5.7, 0, 2.4, { layer: 'Storage', material: 'Painted surface (visual)', role: 'primary-structure' }),
        tplBox('Rack upright R — extruded (concept)', '#3b82f6', 0.14, 2.4, 1.2, -2.7, 0, 2.4, { layer: 'Storage', material: 'Painted surface (visual)', role: 'primary-structure' }),
        ...[0.6, 1.4, 2.2].map((lvl, i) => tplSlab(`Rack shelf ${i + 1} — extruded (concept)`, '#a8a29e', 3.2, 1.3, 0.08, -4.2, 2.4, lvl, { layer: 'Storage', material: 'Concept steel', role: 'primary-structure' })),
      ];
  }
}

export function createProject(name: string, studio: StudioId, template: TemplateId, units: UnitSystem = 'metric', environment: EnvId = 'studio'): Ga1aProject {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: createId('prj'),
    name: name.trim() || 'Untitled project',
    studio,
    units,
    createdAt: now,
    updatedAt: now,
    objects: templateObjects(template),
    checkpoints: [],
    environment,
    customisation: { ...DEFAULT_CUSTOMISATION },
    sketches: [],
    comments: [],
    levels: [{ id: 'level-0', name: 'Level 0 · ground', elevation: 0 }],
    measurements: [],
    sharing: [],
  };
}

// ---------------------------------------------------------- validation (§8.2/19)

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));

export function validateProject(data: unknown): { ok: boolean; errors: string[]; project?: Ga1aProject } {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null) return { ok: false, errors: ['Project data is not an object.'] };
  const p = data as Record<string, unknown>;
  if (p.schemaVersion !== 1) errors.push(`Unsupported schemaVersion: ${String(p.schemaVersion)} (expected 1).`);
  if (typeof p.id !== 'string' || !p.id) errors.push('Missing project id.');
  if (typeof p.name !== 'string' || !p.name.trim()) errors.push('Missing project name.');
  if (!Array.isArray(p.objects)) errors.push('Project objects must be an array.');
  else if (p.objects.length > 5000) errors.push(`Object count ${p.objects.length} exceeds the 5000-object safety limit.`);
  else {
    p.objects.forEach((raw, i) => {
      const o = raw as Record<string, unknown>;
      const where = `objects[${i}]`;
      if (!PRIMITIVE_KINDS.includes(o.kind as PrimitiveKind) && o.kind !== 'feature') errors.push(`${where}: unknown kind "${String(o.kind)}".`);
      if (o.kind === 'feature') {
        const f = o.feature as { type?: unknown } | undefined;
        if (!f || typeof f !== 'object' || !['loft', 'revolution', 'sweep', 'extrude'].includes(String(f.type))) {
          errors.push(`${where}: feature object needs a feature spec (loft/revolution/sweep/extrude).`);
        }
      }
      if (typeof o.id !== 'string' || !o.id) errors.push(`${where}: missing id.`);
      if (!isVec3(o.position)) errors.push(`${where}: position must be [x,y,z] numbers.`);
      if (!isVec3(o.size)) errors.push(`${where}: size must be [x,y,z] numbers.`);
      if (o.rotationDeg !== undefined && !isVec3(o.rotationDeg)) errors.push(`${where}: rotationDeg must be [x,y,z].`);
      if (o.scale !== undefined && !isVec3(o.scale)) errors.push(`${where}: scale must be [x,y,z].`);
    });
  }
  if (errors.length) return { ok: false, errors };
  const project = p as unknown as Ga1aProject;
  project.objects = project.objects.map((o) => ({
    ...o,
    layer: o.layer ?? 'Layer 1',
    color: o.color ?? '#38bdf8',
    material: o.material ?? 'Concept material — unassigned',
    visible: o.visible !== false,
    locked: o.locked === true,
    rotationDeg: o.rotationDeg ?? [0, 0, 0],
    scale: o.scale ?? [1, 1, 1],
    size: normalizeSize(o.kind, o.size),
    ...(typeof o.groupId === 'string' && o.groupId ? { groupId: o.groupId } : {}),
    ...(typeof o.role === 'string' && o.role.trim() ? { role: o.role.trim().slice(0, 80) } : {}),
    ...(o.confidence && CONFIDENCE_LABELS[o.confidence as Confidence] ? { confidence: o.confidence as Confidence } : {}),
    ...(typeof o.materialProfile === 'string' && o.materialProfile ? { materialProfile: o.materialProfile } : {}),
    ...(typeof o.notes === 'string' && o.notes.trim() ? { notes: o.notes.trim().slice(0, 2000) } : {}),
  }));
  project.checkpoints = (Array.isArray(project.checkpoints) ? project.checkpoints : [])
    .filter((c) => c && typeof c.label === 'string' && Array.isArray(c.objects))
    .map((c) => ({ id: c.id || createId('chk'), label: c.label, at: c.at || new Date().toISOString(), objects: cloneObjects(c.objects as SceneObject[]), message: typeof c.message === 'string' ? c.message : undefined, author: typeof c.author === 'string' ? c.author : undefined }));
  project.sketches = normalizeSketches((p as Record<string, unknown>).sketches);
  project.comments = normalizeComments((p as Record<string, unknown>).comments);
  project.levels = normalizeLevels((p as Record<string, unknown>).levels);
  project.measurements = normalizeMeasurements((p as Record<string, unknown>).measurements);
  project.sharing = normalizeSharing((p as Record<string, unknown>).sharing);
  if (typeof p.ownerId === 'string' && p.ownerId) project.ownerId = p.ownerId;
  project.environment = environmentById(typeof p.environment === 'string' ? p.environment : undefined).id;
  project.customisation = getCustomisation({ customisation: (p.customisation as Partial<ProjectCustomisation> | undefined) ?? null });
  return { ok: true, errors: [], project };
}

const SKETCH_KINDS: SketchKind[] = ['point', 'line', 'rectangle', 'circle', 'symbol'];
export function normalizeSketches(raw: unknown): SketchEntity[] {
  if (!Array.isArray(raw)) return [];
  const out: SketchEntity[] = [];
  for (const r of raw.slice(0, 5000)) {
    const e = (r ?? {}) as Record<string, unknown>;
    const kind = SKETCH_KINDS.includes(e.kind as SketchKind) ? (e.kind as SketchKind) : null;
    const points = (Array.isArray(e.points) ? e.points : [])
      .filter((pt) => pt && Number.isFinite((pt as SketchPoint).x) && Number.isFinite((pt as SketchPoint).z))
      .map((pt) => ({ x: (pt as SketchPoint).x, z: (pt as SketchPoint).z }));
    if (!kind || !points.length) continue;
    out.push({
      id: typeof e.id === 'string' && e.id ? e.id : createId('sk'),
      kind,
      name: typeof e.name === 'string' && e.name.trim() ? e.name.trim().slice(0, 120) : `${kind} ${out.length + 1}`,
      layer: typeof e.layer === 'string' && e.layer.trim() ? e.layer.slice(0, 80) : 'Sketch',
      visible: e.visible !== false,
      locked: e.locked === true,
      color: typeof e.color === 'string' && HEX_RE.test(e.color) ? e.color : '#facc15',
      points,
      ...(typeof e.radius === 'number' && Number.isFinite(e.radius) && e.radius > 0 ? { radius: Math.min(500, e.radius) } : {}),
      ...(typeof e.symbol === 'string' && e.symbol ? { symbol: e.symbol.slice(0, 40) } : {}),
      ...(typeof e.net === 'string' && e.net.trim() ? { net: e.net.trim().slice(0, 60) } : {}),
      ...(typeof e.role === 'string' && e.role.trim() ? { role: e.role.trim().slice(0, 80) } : {}),
      constraints: (Array.isArray(e.constraints) ? e.constraints : [])
        .filter((c) => c && typeof (c as SketchConstraint).type === 'string')
        .map((c) => { const cc = c as SketchConstraint; return { id: cc.id || createId('cst'), type: cc.type, label: String(cc.label ?? cc.type).slice(0, 160), ...(cc.targetId ? { targetId: cc.targetId } : {}) }; }),
    });
  }
  return out;
}

export function normalizeComments(raw: unknown): ProjectComment[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 2000).filter((c) => c && typeof (c as ProjectComment).body === 'string' && (c as ProjectComment).body.trim()).map((c) => {
    const cm = c as ProjectComment;
    return { id: cm.id || createId('cm'), objectId: typeof cm.objectId === 'string' ? cm.objectId : null, author: String(cm.author || 'Unknown').slice(0, 120), body: cm.body.slice(0, 2000), resolved: cm.resolved === true, createdAt: cm.createdAt || new Date().toISOString() };
  });
}

export function normalizeLevels(raw: unknown): ProjectLevel[] {
  if (!Array.isArray(raw) || !raw.length) return [{ id: 'level-0', name: 'Level 0 · ground', elevation: 0 }];
  const out = raw.slice(0, 200).filter((l) => l && Number.isFinite((l as ProjectLevel).elevation)).map((l, i) => { const lv = l as ProjectLevel; return { id: lv.id || createId('lvl'), name: typeof lv.name === 'string' && lv.name.trim() ? lv.name.trim().slice(0, 120) : `Level ${i}`, elevation: lv.elevation }; });
  return out.length ? out : [{ id: 'level-0', name: 'Level 0 · ground', elevation: 0 }];
}

export function normalizeMeasurements(raw: unknown): ProjectMeasurement[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 500).filter((m) => m && isVec3((m as ProjectMeasurement).a) && isVec3((m as ProjectMeasurement).b)).map((m) => { const mm = m as ProjectMeasurement; return { id: mm.id || createId('msr'), label: String(mm.label || 'Measurement').slice(0, 120), a: mm.a, b: mm.b, createdAt: mm.createdAt || new Date().toISOString() }; });
}

const ACCESS_ROLES: AccessRole[] = ['owner', 'editor', 'reviewer', 'viewer'];
export function normalizeSharing(raw: unknown): ShareLink[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).filter((l) => l && (ACCESS_ROLES as string[]).includes(String((l as ShareLink).role)) && String((l as ShareLink).role) !== 'owner').map((l) => { const lk = l as ShareLink; return { id: lk.id || createId('shr'), role: lk.role, label: String(lk.label || lk.role).slice(0, 120), createdAt: lk.createdAt || new Date().toISOString() }; });
}

/** Short content revision id for drawings/exports traceability (§10.3): FNV-1a
 *  over identity + update time + object inventory. Same model → same revision. */
export function hashRevision(p: Pick<Ga1aProject, 'id' | 'updatedAt' | 'objects'>): string {
  let h = 2166136261;
  const mix = (s: string) => { for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } };
  mix(p.id); mix(p.updatedAt);
  for (const o of p.objects) mix(`${o.id}:${o.name}:${o.position.join(',')}:${o.size.join(',')}`);
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function serializeProject(p: Ga1aProject): string {
  return JSON.stringify(p, null, 2);
}

export function parseProjectFile(text: string): { ok: boolean; errors: string[]; project?: Ga1aProject } {
  try {
    return validateProject(JSON.parse(text));
  } catch (e) {
    return { ok: false, errors: [`Could not parse JSON: ${(e as Error).message}`] };
  }
}

export function cloneObjects(objects: SceneObject[]): SceneObject[] {
  return objects.map((o) => ({
    ...o,
    position: [...o.position] as Vec3,
    rotationDeg: [...o.rotationDeg] as Vec3,
    scale: [...o.scale] as Vec3,
    size: [...o.size] as Vec3,
  }));
}
