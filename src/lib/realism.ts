import type { Ga1aProject, SceneObject, Vec3 } from './domain';
import { dimensions, halfHeight } from './domain';
import { isUnassignedMaterial, profileForObject } from './materials';
import { validateFeature } from './features';

/**
 * Realism system (Universal Realism & Technical Fidelity Prompting Guide).
 * Turns the guide's hierarchy, confidence labels (§16.3), anti-artifact rules
 * (§17) and QA checklist (§21) into deterministic, testable code over the
 * project model: functional-role inference, AABB clash/floating checks,
 * evidence-labelled reports. Checks IGNORE yaw rotation (bounding boxes use
 * unrotated dimensions) — that limitation is stated in every report.
 */

export function aabb(o: SceneObject): { min: Vec3; max: Vec3 } {
  const d = dimensions(o);
  return {
    min: [o.position[0] - d[0] / 2, o.position[1] - d[1] / 2, o.position[2] - d[2] / 2],
    max: [o.position[0] + d[0] / 2, o.position[1] + d[1] / 2, o.position[2] + d[2] / 2],
  };
}

export interface Intersection { aId: string; aName: string; bId: string; bName: string; overlap: Vec3; volumeM3: number }
export interface Floating { id: string; name: string; clearanceM: number }

const ROLE_RULES: [RegExp, string][] = [
  [/\blanding gear\b/i, 'landing-gear'],
  [/\b(solar (panel|array)|pv panel)\b/i, 'power-source'],
  [/\bwheel|tyre|tire\b/i, 'wheel'],
  [/\bwall\b/i, 'wall'],
  [/\b(door|gate)\b/i, 'opening-door'],
  [/\b(window|glazing|glass)\b/i, 'opening-window'],
  [/\broof\b/i, 'roof'],
  [/\bcolumn|pillar|pier\b/i, 'column'],
  [/\bbeam|joist|rafter\b/i, 'beam'],
  [/\b(slab|floor deck|foundation|plinth|footing)\b/i, 'slab'],
  [/\bstair|step\b/i, 'stair'],
  [/\bwing\b/i, 'wing'],
  [/\bfuselage\b/i, 'fuselage'],
  [/\btailplane|tail\b|\bfin\b/i, 'tail'],
  [/\bengine|motor|propulsor|nacelle\b/i, 'propulsion'],
  [/\bbattery\b/i, 'energy-storage'],
  [/\bsuspension\b/i, 'suspension'],
  [/\bchassis|frame|rail\b/i, 'chassis'],
  [/\b(tank|reservoir|vessel)\b/i, 'tank'],
  [/\b(pipe|conduit|duct|cable tray)\b/i, 'routing'],
  [/\b(breaker|panel|switchboard|controller|module)\b/i, 'electrical'],
  [/\b(gear|bearing|shaft|coupling|boss|bore|bolt|fastener|screw)\b/i, 'mechanical-part'],
  [/\b(mast|tower crane|antenna)\b/i, 'mast'],
  [/\b(seat|cabin|cockpit|interior)\b/i, 'occupant-space'],
  [/\bblade|sail\b/i, 'surface'],
  [/\b(lamp|light|beacon)\b/i, 'lighting'],
  [/\b(ground|site|terrain|pad|water|plaza|path|deck)\b/i, 'context'],
  [/\b(body|shell|enclosure|housing|hull)\b/i, 'primary-structure'],
];

/** Infer a functional role from the object's name (guide §5: every visible
 *  component must have a plausible purpose). Explicit roles always win. */
export function inferRole(o: Pick<SceneObject, 'name' | 'role'>): string {
  if (o.role?.trim()) return o.role.trim();
  for (const [re, role] of ROLE_RULES) if (re.test(o.name)) return role;
  return 'component';
}

/** Attach inferred role + confidence + material profile without overwriting
 *  anything the user set. Generated/template objects pass through here. */
export function annotateObject<T extends SceneObject>(o: T): T {
  const next: SceneObject = { ...o };
  if (!next.role) next.role = inferRole(o);
  if (!next.confidence) next.confidence = /concept|visual/i.test(o.material) || /concept|visual/i.test(o.name) ? 'conceptual' : 'estimated';
  if (!next.materialProfile) next.materialProfile = profileForObject(o).id;
  return next as T;
}

export function annotateObjects<T extends SceneObject>(objects: T[]): T[] {
  return objects.map(annotateObject);
}

/** Pairwise AABB intersections between visible objects (clash review, §17). */
export function findIntersections(objects: SceneObject[]): Intersection[] {
  const vis = objects.filter((o) => o.visible);
  const boxes = vis.map((o) => ({ o, ...aabb(o) }));
  const out: Intersection[] = [];
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const A = boxes[i], B = boxes[j];
      const overlap: Vec3 = [
        Math.min(A.max[0], B.max[0]) - Math.max(A.min[0], B.min[0]),
        Math.min(A.max[1], B.max[1]) - Math.max(A.min[1], B.min[1]),
        Math.min(A.max[2], B.max[2]) - Math.max(A.min[2], B.min[2]),
      ];
      // Decorative-role parts are intentional layering (guide §17: overlaps
      // with no purpose are the problem) — excluded from clash counts.
      if (A.o.role === 'decorative' || B.o.role === 'decorative') continue;
      if (overlap[0] > 0.001 && overlap[1] > 0.001 && overlap[2] > 0.001) {
        out.push({ aId: A.o.id, aName: A.o.name, bId: B.o.id, bName: B.o.name, overlap, volumeM3: overlap[0] * overlap[1] * overlap[2] });
      }
    }
  }
  return out.sort((x, y) => y.volumeM3 - x.volumeM3);
}

/** Objects floating above nothing: base above ground with no support under
 *  their footprint (guide §17: no floating components). */
export function findFloating(objects: SceneObject[]): Floating[] {
  const vis = objects.filter((o) => o.visible);
  const boxes = vis.map((o) => ({ o, ...aabb(o) }));
  const out: Floating[] = [];
  for (const item of boxes) {
    const base = item.o.position[1] - halfHeight(item.o);
    if (base <= 0.05) continue;
    const supported = boxes.some((other) => {
      if (other.o.id === item.o.id) return false;
      const top = other.max[1];
      if (top < base - 0.06 || top > base + 0.35) return false;
      const ox = Math.min(item.max[0], other.max[0]) - Math.max(item.min[0], other.min[0]);
      const oz = Math.min(item.max[2], other.max[2]) - Math.max(item.min[2], other.min[2]);
      return ox > 0.02 && oz > 0.02;
    });
    if (!supported) out.push({ id: item.o.id, name: item.o.name, clearanceM: base });
  }
  return out;
}

export interface RealismReport {
  intersections: Intersection[];
  floating: Floating[];
  unassignedMaterial: string[];
  roleCoverage: number; // 0..1 share of objects with inferred/explicit role beyond 'component'
  objectCount: number;
  hierarchy: { key: string; label: string; status: string; detail: string }[];
  assumptions: string[];
}

export function buildRealismReport(project: Ga1aProject): RealismReport {
  const objects = project.objects;
  const vis = objects.filter((o) => o.visible);
  const intersections = findIntersections(objects);
  const floating = findFloating(objects);
  const unassignedMaterial = vis.filter(isUnassignedMaterial).map((o) => o.name);
  const withRole = vis.filter((o) => inferRole(o) !== 'component').length;
  const roleCoverage = vis.length ? withRole / vis.length : 0;
  const glazings = vis.filter((o) => inferRole(o) === 'opening-window').length;
  const featureObjects = vis.filter((o) => o.feature);
  let featureValid = 0;
  for (const o of featureObjects) {
    try { if (o.feature && validateFeature(o.feature).ok) featureValid += 1; } catch { /* counted below as invalid */ }
  }
  const featureNote = featureObjects.length ? ` ${featureValid}/${featureObjects.length} parametric feature solid(s) watertight-validated (Admin console rescans on demand).` : '';

  // Guide §1 hierarchy — honest statuses, never "validated" without evidence.
  const hierarchy = [
    { key: 'visual', label: 'Visual realism', status: 'Available', detail: 'Real-time PBR viewport + PNG render; texel textures are procedural estimates.' },
    { key: 'geometric', label: 'Geometric realism', status: intersections.length ? `${intersections.length} clash(es) to review` : 'No AABB clashes found', detail: `Checks use unrotated bounding boxes — yaw-ignored, review visually.${featureNote}` },
    { key: 'physical', label: 'Physical realism', status: floating.length ? `${floating.length} floating item(s)` : 'All grounded/supported', detail: 'Gravity/contact sanity only — not a dynamics solver.' },
    { key: 'functional', label: 'Functional realism', status: `${Math.round(roleCoverage * 100)}% components have a recognised purpose`, detail: 'Roles inferred from names; assign explicit roles in Properties for the rest.' },
    { key: 'engineering', label: 'Engineering realism', status: 'Requires review', detail: 'No validated solver ships in GA1A. Estimators are labelled Calculated/Estimated with stated assumptions.' },
    { key: 'manufacturing', label: 'Manufacturing realism', status: 'Requires review', detail: 'Processes/tolerances are not modelled; precise B-rep (STEP kernel) is a later geometry-service milestone.' },
    { key: 'operational', label: 'Operational realism', status: roleCoverage > 0.5 ? 'Service intent inferable' : 'Limited', detail: 'Access/maintenance depend on roles + notes; add intent notes to key parts.' },
    { key: 'environmental', label: 'Environmental realism', status: project.environment && project.environment !== 'studio' ? 'Context environment set' : 'Studio context', detail: 'Environments are visualisation context only and never exported as geometry.' },
    { key: 'documentation', label: 'Documentation realism', status: 'Dimensioned sheet available', detail: `Drawing includes overall dimensions, title block, parts list and revision hash; ${glazings} window/glazing item(s) detected.` },
  ];

  return {
    intersections,
    floating,
    unassignedMaterial,
    roleCoverage,
    objectCount: vis.length,
    hierarchy,
    assumptions: [
      'Bounding-box checks ignore object yaw rotation.',
      'Mass/beam figures use typical-range material assumptions (see Materials) — Estimated, not sourced values.',
      'Generated and template geometry is Conceptual until a qualified review says otherwise.',
      'No compliance, certification, airworthiness or manufacturability claim is made anywhere in GA1A.',
    ],
  };
}
