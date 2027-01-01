/**
 * GA1A domain core — framework-free, UI-free, renderer-free.
 *
 * The project model is the source of truth (spec §8). The Three.js viewport
 * is only a tessellation/display layer over these objects; it never owns
 * data. Canonical units are metres; display-unit conversion is explicit (§8.3).
 * Native project format: schemaVersion 1 JSON (`.ga1a`), documented in
 * docs/ARCHITECTURE.md.
 */

export type Vec3 = [number, number, number];
export type PrimitiveKind = 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' | 'torus';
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
}

export const ENVIRONMENTS: EnvironmentMeta[] = [
  { id: 'studio', name: 'Studio', description: 'Neutral production-studio backdrop', skyTop: '#0d1626', skyBottom: '#070b12', ground: '#111827', fog: '#0b0f16', sunColor: '#ffffff', sunIntensity: 2.4, hemiIntensity: 1.1 },
  { id: 'outdoor', name: 'Outdoor · day', description: 'Grass, trees and open sky', skyTop: '#5ea9e6', skyBottom: '#cfe8f7', ground: '#3f7a3a', fog: '#bcd9ea', sunColor: '#fff3d6', sunIntensity: 2.6, hemiIntensity: 1.25 },
  { id: 'city', name: 'City', description: 'Asphalt ground with surrounding blocks', skyTop: '#7d93ad', skyBottom: '#d7dee6', ground: '#3a3f47', fog: '#aeb9c4', sunColor: '#ffffff', sunIntensity: 2.1, hemiIntensity: 1.05 },
  { id: 'desert', name: 'Desert', description: 'Sand, dunes and warm haze', skyTop: '#e8a558', skyBottom: '#f7ddae', ground: '#d9b77c', fog: '#eec98f', sunColor: '#ffd9a0', sunIntensity: 2.8, hemiIntensity: 0.95 },
  { id: 'snow', name: 'Snowfield', description: 'Snow ground and pines', skyTop: '#9db8d2', skyBottom: '#eef3f8', ground: '#e8eef4', fog: '#dde7f0', sunColor: '#ffffff', sunIntensity: 2.2, hemiIntensity: 1.35 },
  { id: 'night', name: 'Night', description: 'Dark sky, stars and city silhouettes', skyTop: '#05081a', skyBottom: '#16204a', ground: '#1a2233', fog: '#0d1430', sunColor: '#9db8ff', sunIntensity: 0.85, hemiIntensity: 0.45 },
];

export function environmentById(id?: string): EnvironmentMeta {
  return ENVIRONMENTS.find((e) => e.id === id) ?? ENVIRONMENTS[0];
}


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
   */
  size: Vec3;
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
  checkpoints: { id: string; label: string; at: string; objects: SceneObject[] }[];
  /** Visualisation environment; additive optional field (schema stays v1). */
  environment?: EnvId;
  /** Full-system customisation; additive optional field (schema stays v1). */
  customisation?: ProjectCustomisation;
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
};

export const KIND_LABELS: Record<PrimitiveKind, string> = {
  box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', plane: 'Plane / slab', torus: 'Torus',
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
    visible: true,
    locked: false,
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
  const [a, b, c] = o.size;
  let hx = a / 2, hy = b / 2, hz = c / 2;
  if (o.kind === 'sphere') { hx = hy = hz = a / 2; }
  if (o.kind === 'torus') { hy = b / 2; hx = hz = a / 2; }
  hx *= Math.abs(o.scale[0]); hy *= Math.abs(o.scale[1]); hz *= Math.abs(o.scale[2]);
  const rad = (d: number) => (d * Math.PI) / 180;
  const [rx, ry, rz] = o.rotationDeg.map(rad);
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz);
  // R = Rx * Ry * Rz, second row:
  const r10 = cx * sz + sx * sy * cz;
  const r11 = cx * cz - sx * sy * sz;
  const r12 = -sx * cy;
  return Math.abs(r10) * hx + Math.abs(r11) * hy + Math.abs(r12) * hz;
}

/** Approximate solid volume in m³ (display meshes, labelled approximate). */
export function approxVolume(o: SceneObject): number {
  const s = o.scale[0] * o.scale[1] * o.scale[2];
  const [a, b, c] = o.size;
  switch (o.kind) {
    case 'box': case 'plane': return a * b * c * s;
    case 'sphere': { const r = a / 2; return (4 / 3) * Math.PI * r ** 3 * s; }
    case 'cylinder': return Math.PI * (a / 2) ** 2 * b * s;
    case 'cone': return (Math.PI * (a / 2) ** 2 * b) / 3 * s;
    case 'torus': { const R = Math.max(0.01, a / 2 - b / 2); const r = b / 2; return 2 * Math.PI * Math.PI * R * r * r * s; }
  }
}

/** Overall dimensions (unrotated local size × scale), metres. */
export function dimensions(o: SceneObject): Vec3 {
  return [o.size[0] * o.scale[0], o.size[1] * o.scale[1], o.size[2] * o.scale[2]];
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

export type TemplateId = 'blank' | StudioId;

export function templateObjects(template: TemplateId): SceneObject[] {
  const at = (o: SceneObject, pos: Vec3) => ({ ...o, position: pos });
  switch (template) {
    case 'blank':
    case 'core':
      return [makeObject('plane', { name: 'Ground slab', color: '#64748b', position: [0, 0.03, 0], layer: 'Site' })];
    case 'architecture':
      return [
        makeObject('plane', { name: 'Site slab', color: '#78716c', position: [0, 0.03, 0], size: [12, 0.06, 9], layer: 'Site' }),
        makeObject('box', { name: 'Wall — north', color: '#e7e5e4', position: [0, 1.5, -2.5], size: [7, 3, 0.25], layer: 'Architecture' }),
        makeObject('box', { name: 'Wall — south (with opening gap)', color: '#e7e5e4', position: [-2.1, 1.5, 2.5], size: [2.8, 3, 0.25], layer: 'Architecture' }),
        makeObject('box', { name: 'Wall — south R', color: '#e7e5e4', position: [2.6, 1.5, 2.5], size: [1.8, 3, 0.25], layer: 'Architecture' }),
        makeObject('box', { name: 'Wall — header over opening', color: '#e7e5e4', position: [-0.4, 2.55, 2.5], size: [1.4, 0.9, 0.25], layer: 'Architecture' }),
        makeObject('box', { name: 'Wall — east', color: '#e7e5e4', position: [3.5, 1.5, 0], size: [0.25, 3, 5], layer: 'Architecture' }),
        makeObject('box', { name: 'Wall — west', color: '#e7e5e4', position: [-3.5, 1.5, 0], size: [0.25, 3, 5], layer: 'Architecture' }),
        at(makeObject('cone', { name: 'Pyramid roof (concept)', color: '#b45309', size: [8.4, 2.2, 6.2], layer: 'Architecture' }), [0, 4.1, 0]),
        makeObject('box', { name: 'Interior floor', color: '#a8a29e', position: [0, 0.09, 0], size: [6.8, 0.06, 4.8], layer: 'Architecture' }),
        makeObject('box', { name: 'Window glazing (concept)', color: '#7dd3fc', position: [1.6, 1.7, -2.5], size: [1.6, 1.2, 0.06], layer: 'Openings' }),
      ];
    case 'mechanical':
      return [
        makeObject('box', { name: 'Base plate', color: '#94a3b8', position: [0, 0.18, 0], size: [4.4, 0.36, 3.0], layer: 'Part 1' }),
        makeObject('cylinder', { name: 'Boss', color: '#818cf8', position: [-1.2, 0.86, 0], size: [1.5, 1.0, 1.5], layer: 'Part 1' }),
        makeObject('cylinder', { name: 'Bore (visual)', color: '#1e293b', position: [-1.2, 1.37, 0], size: [0.7, 0.04, 0.7], layer: 'Part 1' }),
        makeObject('box', { name: 'Key block', color: '#38bdf8', position: [1.2, 0.66, 0], size: [1.4, 0.6, 1.0], layer: 'Part 1' }),
        ...([-1.9, 1.9].flatMap((x) => [-1.2, 1.2].map((z) =>
          makeObject('cylinder', { name: 'Bolt', color: '#cbd5e1', position: [x, 0.5, z], size: [0.32, 0.3, 0.32], layer: 'Fasteners' })))),
      ];
    case 'product':
      return [
        makeObject('box', { name: 'Enclosure body', color: '#34d399', position: [0, 0.75, 0], size: [2.6, 1.5, 1.8], layer: 'Product' }),
        makeObject('box', { name: 'Lid', color: '#065f46', position: [0, 1.58, 0], size: [2.75, 0.16, 1.95], layer: 'Product' }),
        makeObject('plane', { name: 'Display (concept)', color: '#0ea5e9', position: [-0.55, 1.67, 0], size: [1.2, 0.03, 0.85], layer: 'Product' }),
        makeObject('cylinder', { name: 'Control dial', color: '#fbbf24', position: [0.8, 1.72, 0], size: [0.55, 0.12, 0.55], layer: 'Product' }),
        makeObject('cylinder', { name: 'Feet ×4 (1 of 4)', color: '#334155', position: [0, 0.05, 0], size: [0.3, 0.1, 0.3], layer: 'Product' }),
      ];
    case 'automotive':
      return [
        makeObject('box', { name: 'Body shell (concept)', color: '#f472b6', position: [0, 0.85, 0], size: [4.6, 1.1, 1.9], layer: 'Body' }),
        makeObject('box', { name: 'Cabin / greenhouse', color: '#7dd3fc', position: [-0.3, 1.65, 0], size: [2.2, 0.7, 1.7], layer: 'Body' }),
        makeObject('box', { name: 'Nose taper block', color: '#f472b6', position: [2.5, 0.7, 0], size: [0.7, 0.8, 1.8], rotationDeg: [0, 0, -12], layer: 'Body' }),
        ...([-1.55, 1.55].flatMap((x) => [-0.98, 0.98].map((z) =>
          makeObject('cylinder', { name: 'Wheel (concept)', color: '#111827', position: [x, 0.42, z], size: [0.84, 0.3, 0.84], rotationDeg: [90, 0, 0], layer: 'Wheels' })))),
        makeObject('plane', { name: 'Ground reference', color: '#475569', position: [0, 0.02, 0], size: [8, 0.04, 4], layer: 'Site' }),
      ];
    case 'aerospace':
      return [
        makeObject('cylinder', { name: 'Fuselage (concept)', color: '#e2e8f0', position: [0, 1.6, 0], size: [1.5, 7, 1.5], rotationDeg: [0, 0, 90], layer: 'Airframe' }),
        makeObject('cone', { name: 'Nose cone (concept)', color: '#60a5fa', position: [4.3, 1.6, 0], size: [1.5, 1.8, 1.5], rotationDeg: [0, 0, -90], layer: 'Airframe' }),
        makeObject('box', { name: 'Main wing', color: '#93c5fd', position: [0.2, 1.45, 0], size: [1.5, 0.12, 6.4], layer: 'Airframe' }),
        makeObject('box', { name: 'Tailplane', color: '#93c5fd', position: [-3.3, 1.8, 0], size: [0.9, 0.1, 2.6], layer: 'Airframe' }),
        makeObject('box', { name: 'Fin', color: '#93c5fd', position: [-3.3, 2.5, 0], size: [0.9, 1.3, 0.1], layer: 'Airframe' }),
        makeObject('plane', { name: 'Display plinth', color: '#475569', position: [0, 0.4, 0], size: [9, 0.08, 7], layer: 'Site' }),
        makeObject('box', { name: 'Support pylon', color: '#64748b', position: [0, 0.85, 0], size: [0.5, 0.8, 0.5], layer: 'Site' }),
      ];
    case 'electrical':
      return [
        makeObject('box', { name: 'Panel board (concept)', color: '#facc15', position: [0, 1.4, 0], size: [3.4, 2.4, 0.16], layer: 'Panel' }),
        makeObject('box', { name: 'Breaker row (concept)', color: '#1f2937', position: [-0.9, 1.7, 0.14], size: [1.4, 0.7, 0.12], layer: 'Panel' }),
        makeObject('box', { name: 'Controller module', color: '#38bdf8', position: [0.95, 1.65, 0.16], size: [0.9, 1.1, 0.18], layer: 'Devices' }),
        makeObject('cylinder', { name: 'Indicator lamp', color: '#ef4444', position: [0.95, 1.15, 0.2], size: [0.22, 0.1, 0.22], rotationDeg: [90, 0, 0], layer: 'Devices' }),
        makeObject('plane', { name: 'Floor reference', color: '#475569', position: [0, 0.02, 0], size: [7, 0.04, 4], layer: 'Site' }),
      ];
    case 'industrial':
      return [
        makeObject('plane', { name: 'Facility floor', color: '#57534e', position: [0, 0.03, 0], size: [14, 0.06, 10], layer: 'Site' }),
        makeObject('box', { name: 'Machine 1 (concept)', color: '#fb923c', position: [-3.4, 0.9, -2], size: [2.6, 1.8, 1.8], layer: 'Equipment' }),
        makeObject('box', { name: 'Conveyor concept', color: '#94a3b8', position: [1.6, 0.7, -2], size: [5.2, 0.5, 1.1], layer: 'Equipment' }),
        makeObject('cylinder', { name: 'Tank (concept)', color: '#e7e5e4', position: [4.2, 1.1, 2.4], size: [1.8, 2.2, 1.8], layer: 'Equipment' }),
        makeObject('box', { name: 'Storage rack', color: '#78716c', position: [-4.2, 1.2, 2.6], size: [3.2, 2.4, 1.2], layer: 'Equipment' }),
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
  else {
    p.objects.forEach((raw, i) => {
      const o = raw as Record<string, unknown>;
      const where = `objects[${i}]`;
      if (!PRIMITIVE_KINDS.includes(o.kind as PrimitiveKind)) errors.push(`${where}: unknown kind "${String(o.kind)}".`);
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
  }));
  project.checkpoints = Array.isArray(project.checkpoints) ? project.checkpoints : [];
  project.environment = environmentById(typeof p.environment === 'string' ? p.environment : undefined).id;
  project.customisation = getCustomisation({ customisation: (p.customisation as Partial<ProjectCustomisation> | undefined) ?? null });
  return { ok: true, errors: [], project };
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
