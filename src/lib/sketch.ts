import type { SketchEntity, SketchPoint, SceneObject } from './domain';
import { createId, makeObject } from './domain';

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
 * Extrude a closed sketch into an editable 3D primitive (rectangle → slab/box,
 * circle → cylinder). Lines/points/symbols cannot extrude — returns null with
 * the reason in the log at call sites. Height is a stated assumption.
 */
export function extrudeSketch(s: SketchEntity, heightM = 0.6): SceneObject | null {
  const h = Math.min(100, Math.max(0.02, heightM));
  if (s.kind === 'rectangle' && s.points.length >= 2) {
    const w = Math.abs(s.points[1].x - s.points[0].x) || 0.1;
    const d = Math.abs(s.points[1].z - s.points[0].z) || 0.1;
    const cx = (s.points[0].x + s.points[1].x) / 2, cz = (s.points[0].z + s.points[1].z) / 2;
    return makeObject('box', { name: `${s.name} extruded`, color: s.color, layer: 'Extruded', material: 'Extruded sketch (assumption: prismatic)', position: [cx, h / 2, cz], size: [w, h, d], role: 'extrusion', confidence: 'estimated', notes: `Extruded from sketch "${s.name}"; height ${h} m assumed.` });
  }
  if (s.kind === 'circle' && s.points.length >= 1 && s.radius) {
    return makeObject('cylinder', { name: `${s.name} extruded`, color: s.color, layer: 'Extruded', material: 'Extruded sketch (assumption: prismatic)', position: [s.points[0].x, h / 2, s.points[0].z], size: [s.radius * 2, h, s.radius * 2], role: 'extrusion', confidence: 'estimated', notes: `Extruded from sketch "${s.name}"; height ${h} m assumed.` });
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
