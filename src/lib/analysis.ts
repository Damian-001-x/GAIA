import type { SceneObject, Vec3 } from './domain';
import { dimensions } from './domain';
import { profileForObject } from './materials';
import { inferRole } from './realism';

/**
 * Pure model analysis: measurements, align/distribute, revision diffs and
 * schedules (BOM / area / walls / equipment). Everything here respects the
 * Realism Guide: derived values are labelled Calculated/Estimated and their
 * assumptions (unrotated footprints, overlap double-counting) are documented
 * on each function rather than hidden.
 */

// ------------------------------------------------------------- measurements

export interface MeasureResult {
  centreDistanceM: number;
  delta: Vec3;
  /** Shortest surface-to-surface gap (0 when boxes overlap/touch). */
  gapM: number;
  overlaps: boolean;
}

export function measurePair(a: SceneObject, b: SceneObject): MeasureResult {
  const delta: Vec3 = [b.position[0] - a.position[0], b.position[1] - a.position[1], b.position[2] - a.position[2]];
  const centreDistanceM = Math.hypot(...delta);
  const da = dimensions(a), db = dimensions(b);
  const gapAxis = (i: number) => Math.abs(delta[i]) - (da[i] + db[i]) / 2;
  const gaps = [gapAxis(0), gapAxis(1), gapAxis(2)];
  const overlaps = gaps.every((g) => g < 0);
  const gapM = overlaps ? 0 : Math.max(0, Math.min(...gaps.filter((g) => g > 0).length ? gaps.filter((g) => g > 0) : [0]));
  return { centreDistanceM, delta, gapM, overlaps };
}

export function distanceBetweenPoints(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}

// ---------------------------------------------------------- align/distribute

export type AlignMode = 'left' | 'centreX' | 'right' | 'back' | 'centreZ' | 'front' | 'bottom' | 'centreY' | 'top';

/** New positions aligning the set along one axis (anchor = first object). */
export function alignPositions(objects: SceneObject[], mode: AlignMode): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  if (!objects.length) return out;
  const anchor = objects[0];
  const ad = dimensions(anchor);
  const mins = objects.map((o) => { const d = dimensions(o); return { o, d }; });
  const targetFor = (d: Vec3) => {
    switch (mode) {
      case 'left': return { axis: 0, v: anchor.position[0] - ad[0] / 2 + d[0] / 2 };
      case 'right': return { axis: 0, v: anchor.position[0] + ad[0] / 2 - d[0] / 2 };
      case 'centreX': return { axis: 0, v: anchor.position[0] };
      case 'back': return { axis: 2, v: anchor.position[2] - ad[2] / 2 + d[2] / 2 };
      case 'front': return { axis: 2, v: anchor.position[2] + ad[2] / 2 - d[2] / 2 };
      case 'centreZ': return { axis: 2, v: anchor.position[2] };
      case 'bottom': return { axis: 1, v: anchor.position[1] - ad[1] / 2 + d[1] / 2 };
      case 'top': return { axis: 1, v: anchor.position[1] + ad[1] / 2 - d[1] / 2 };
      case 'centreY': return { axis: 1, v: anchor.position[1] };
    }
  };
  for (const { o, d } of mins) {
    const pos: Vec3 = [...o.position] as Vec3;
    const t = targetFor(d);
    pos[t.axis] = t.v;
    out.set(o.id, pos);
  }
  return out;
}

/** Evenly distribute centres between the extreme objects along an axis. */
export function distributePositions(objects: SceneObject[], axis: 0 | 1 | 2): Map<string, Vec3> {
  const out = new Map<string, Vec3>();
  if (objects.length < 3) { objects.forEach((o) => out.set(o.id, [...o.position] as Vec3)); return out; }
  const sorted = [...objects].sort((a, b) => a.position[axis] - b.position[axis]);
  const lo = sorted[0].position[axis], hi = sorted[sorted.length - 1].position[axis];
  sorted.forEach((o, i) => {
    const pos: Vec3 = [...o.position] as Vec3;
    pos[axis] = lo + ((hi - lo) * i) / (sorted.length - 1);
    out.set(o.id, pos);
  });
  return out;
}

// --------------------------------------------------------------------- diff

export interface ObjectDiff { added: string[]; removed: string[]; changed: string[] }

const signature = (o: SceneObject) =>
  JSON.stringify([o.name, o.kind, o.position, o.rotationDeg, o.scale, o.size, o.color, o.material, o.layer, o.visible, o.locked, o.groupId ?? '', o.role ?? '']);

/** Compare two object snapshots by id (checkpoint compare, §10.3). */
export function diffObjects(before: SceneObject[], after: SceneObject[]): ObjectDiff {
  const a = new Map(before.map((o) => [o.id, o]));
  const b = new Map(after.map((o) => [o.id, o]));
  const added: string[] = [], removed: string[] = [], changed: string[] = [];
  for (const [id, o] of b) { if (!a.has(id)) added.push(o.name); else if (signature(o) !== signature(a.get(id)!)) changed.push(o.name); }
  for (const [id, o] of a) if (!b.has(id)) removed.push(o.name);
  return { added, removed, changed };
}

// ---------------------------------------------------------------- schedules

export interface BomRow { item: string; count: number; material: string; role: string; example: string }

export function bomSchedule(objects: SceneObject[]): BomRow[] {
  const map = new Map<string, BomRow>();
  for (const o of objects.filter((x) => x.visible)) {
    const key = `${o.kind}|${o.material}|${inferRole(o)}`;
    const row = map.get(key) ?? { item: `${o.kind} — ${inferRole(o)}`, count: 0, material: o.material, role: inferRole(o), example: o.name };
    row.count += 1;
    map.set(key, row);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.item.localeCompare(b.item));
}

export interface AreaRow { label: string; valueM2: number; detail: string }

/** Area schedule (architecture): slab/floor footprints, glazing frontage,
 *  wall lengths. Overlaps double-count — stated in the UI. */
export function areaSchedule(objects: SceneObject[]): AreaRow[] {
  const vis = objects.filter((o) => o.visible);
  let floorM2 = 0, glazingM2 = 0, wallLengthM = 0;
  for (const o of vis) {
    const d = dimensions(o);
    const role = inferRole(o);
    if (role === 'slab' || o.kind === 'plane') floorM2 += d[0] * d[2];
    if (role === 'opening-window' || profileForObject(o).id === 'glass') glazingM2 += Math.max(d[0] * d[1], d[1] * d[2], d[0] * d[2]);
    if (role === 'wall') wallLengthM += Math.max(d[0], d[2]);
  }
  const rows: AreaRow[] = [];
  if (floorM2 > 0) rows.push({ label: 'Floor / slab area (summed footprints)', valueM2: floorM2, detail: 'Overlaps double-count; gross internal area needs room polygons.' });
  if (glazingM2 > 0) rows.push({ label: 'Glazing area (largest face each)', valueM2: glazingM2, detail: 'Approximation for daylight ratios only.' });
  if (wallLengthM > 0) rows.push({ label: 'Wall length (longest horizontal dim)', valueM2: wallLengthM, detail: 'Reported in metres on the sheet; value column holds length.' });
  return rows;
}

export function equipmentSchedule(objects: SceneObject[]): BomRow[] {
  return bomSchedule(objects.filter((o) => ['electrical', 'mechanical-part', 'propulsion', 'energy-storage', 'routing', 'primary-structure'].includes(inferRole(o)) || /machine|equipment|device|module|panel|motor|tank|rack|conveyor/i.test(o.name)));
}

/** RFC-4180-ish CSV writer for schedules/exports. */
export function buildCsv(headers: string[], rows: (string | number)[][]): string {
  const esc = (v: string | number) => { const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n') + '\n';
}
