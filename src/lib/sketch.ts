import type { SketchEntity, SketchPoint, SceneObject, Vec3 } from './domain';
import { createId, halfHeight, makeObject } from './domain';
import { circleLoop2D, featureBounds, rectLoop, type FeatureSpec, type Pt2 } from './features';

/**
 * 2D sketch entities (spec §14.2 Geometry, §4.3 Mechanical, §4.7 Electrical):
 * point / line / rectangle / circle drafting entities plus electrical symbols
 * and wire nets, all in plan metres {x,z} on a shared sketch layer. Sketching
 * is drafting-grade: geometry is exact plan coordinates (no solver), so
 * constraints are recorded annotations — a real constraint solver arrives
 * with the geometry-service milestone (ADR-0002).
 */

export const SKETCH_KIND_LABELS: Record<SketchEntity['kind'], string> = {
  point: 'Point', line: 'Line', rectangle: 'Rectangle', circle: 'Circle', symbol: 'Symbol',
};

export const ELECTRICAL_SYMBOLS: { id: string; label: string }[] = [
  { id: 'battery', label: 'Battery / source' },
  { id: 'motor', label: 'Motor' },
  { id: 'resistor', label: 'Resistor' },
  { id: 'switch', label: 'Switch' },
  { id: 'lamp', label: 'Lamp' },
  { id: 'controller', label: 'Controller' },
  { id: 'sensor', label: 'Sensor' },
  { id: 'connector', label: 'Connector' },
  { id: 'junction', label: 'Junction' },
];

export function makeSketch(kind: SketchEntity['kind'], points: SketchPoint[], opts: Partial<SketchEntity> = {}): SketchEntity {
  return {
    id: createId('sk'),
    kind,
    name: opts.name ?? `${SKETCH_KIND_LABELS[kind]} ${Math.floor(Math.random() * 900 + 100)}`,
    layer: opts.layer ?? 'Sketch 1',
    visible: opts.visible ?? true,
    locked: opts.locked ?? false,
    color: opts.color ?? '#facc15',
    points: points.map((p) => ({ ...p })),
    ...(opts.radius !== undefined ? { radius: opts.radius } : {}),
    ...(opts.symbol ? { symbol: opts.symbol } : {}),
    ...(opts.net ? { net: opts.net } : {}),
    ...(opts.role ? { role: opts.role } : {}),
    constraints: opts.constraints ?? [],
  };
}

const dist = (a: SketchPoint, b: SketchPoint) => Math.hypot(b.x - a.x, b.z - a.z);

/** Plan length: line segment, rectangle perimeter, circle circumference. */
export function sketchLength(s: SketchEntity): number {
  if (s.kind === 'line' && s.points.length >= 2) return s.points.slice(1).reduce((n, p, i) => n + dist(s.points[i], p), 0);
  if (s.kind === 'rectangle' && s.points.length >= 2) {
    const w = Math.abs(s.points[1].x - s.points[0].x), d = Math.abs(s.points[1].z - s.points[0].z);
    return 2 * (w + d);
  }
  if (s.kind === 'circle') return 2 * Math.PI * (s.radius ?? 0);
  return 0;
}

export function sketchBounds(sketches: SketchEntity[]): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = -5, maxX = 5, minZ = -5, maxZ = 5;
  for (const s of sketches) {
    for (const p of s.points) {
      const r = s.kind === 'circle' ? (s.radius ?? 0) : 0;
      minX = Math.min(minX, p.x - r); maxX = Math.max(maxX, p.x + r);
      minZ = Math.min(minZ, p.z - r); maxZ = Math.max(maxZ, p.z + r);
    }
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Extrude a closed sketch as a parametric profile feature (ADR-0004): the
 * sketch polygon itself is the extrusion profile — rectangle sketches keep
 * their exact corners, circle sketches extrude a true circular profile.
 * Lines/points/symbols cannot extrude — returns null (reason logged at call
 * sites). Height is a stated assumption.
 */
export function extrudeSketch(s: SketchEntity, heightM = 0.6): SceneObject | null {
  const h = Math.min(100, Math.max(0.02, heightM));
  const notes = `Extruded from sketch "${s.name}"; height ${h} m assumed.`;
  const base = { name: `${s.name} extruded`, color: s.color, layer: 'Extruded', material: 'Extruded sketch (assumption: prismatic)', role: 'extrusion', confidence: 'estimated', notes } as const;
  const build = (spec: FeatureSpec, cx: number, cz: number): SceneObject => {
    const b = featureBounds(spec).size;
    const size: Vec3 = [Math.max(0.02, b[0]), Math.max(0.02, b[1]), Math.max(0.02, b[2])];
    const o = makeObject('feature', { ...base, position: [cx, 0, cz], size, rotationDeg: [90, 0, 0], feature: spec });
    o.position[1] = halfHeight(o);
    return o;
  };
  if (s.kind === 'rectangle' && s.points.length >= 2) {
    if (s.points.length >= 3) {
      const cx = s.points.reduce((sum, q) => sum + q.x, 0) / s.points.length;
      const cz = s.points.reduce((sum, q) => sum + q.z, 0) / s.points.length;
      let profile: Pt2[] = s.points.map((q) => [q.x - cx, q.z - cz] as Pt2);
      // extrusion caps assume a consistent (CCW) loop winding
      let area = 0;
      for (let i = 0; i < profile.length; i += 1) {
        const [x1, y1] = profile[i];
        const [x2, y2] = profile[(i + 1) % profile.length];
        area += x1 * y2 - x2 * y1;
      }
      if (area < 0) profile = [...profile].reverse();
      return build({ type: 'extrude', profile, depth: h, bevel: Math.min(0.02, h * 0.25) }, cx, cz);
    }
    const w = Math.abs(s.points[1].x - s.points[0].x) || 0.1;
    const d = Math.abs(s.points[1].z - s.points[0].z) || 0.1;
    const cx = (s.points[0].x + s.points[1].x) / 2, cz = (s.points[0].z + s.points[1].z) / 2;
    return build({ type: 'extrude', profile: rectLoop(w / 2, d / 2), depth: h, bevel: Math.min(0.02, h * 0.25) }, cx, cz);
  }
  if (s.kind === 'circle' && s.points.length >= 1 && s.radius) {
    return build({ type: 'extrude', profile: circleLoop2D(s.radius, 28), depth: h, bevel: Math.min(0.02, h * 0.25) }, s.points[0].x, s.points[0].z);
  }
  return null;
}

/** Auto-constraints worth recording for a 2D entity (annotations, not a solver). */
export function suggestConstraints(s: SketchEntity): SketchEntity['constraints'] {
  const out: SketchEntity['constraints'] = [];
  const push = (type: SketchEntity['constraints'][number]['type'], label: string) => out.push({ id: createId('cst'), type, label });
  if (s.kind === 'line' && s.points.length >= 2) {
    const [a, b] = s.points;
    if (Math.abs(a.z - b.z) < 1e-9) push('horizontal', 'Horizontal (Δz = 0)');
    if (Math.abs(a.x - b.x) < 1e-9) push('vertical', 'Vertical (Δx = 0)');
    push('dimension', `Length ${dist(a, b).toFixed(3)} m`);
  }
  if (s.kind === 'rectangle' && s.points.length >= 2) {
    const w = Math.abs(s.points[1].x - s.points[0].x), d = Math.abs(s.points[1].z - s.points[0].z);
    push('horizontal', 'Edges parallel to X/Z axes');
    push('dimension', `Size ${w.toFixed(3)} × ${d.toFixed(3)} m`);
  }
  if (s.kind === 'circle') push('dimension', `Radius ${(s.radius ?? 0).toFixed(3)} m`);
  return out;
}
