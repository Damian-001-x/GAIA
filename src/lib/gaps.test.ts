import { describe, expect, it } from 'vitest';
import { dimensions, makeObject, type SceneObject, type Vec3, type Ga1aProject } from './domain';
import { validateFeature } from './features';
import { annotateObjects, buildRealismReport, findFloating, findIntersections, inferRole } from './realism';
import { profileForObject, MATERIAL_PROFILE_LIST } from './materials';
import { diffObjects, measurePair, alignPositions, distributePositions, bomSchedule, equipmentSchedule, areaSchedule, buildCsv } from './analysis';
import { ELECTRICAL_SYMBOLS, extrudeSketch, makeSketch } from './sketch';
import { canPerform, describePeer, mergePresence, ROLE_PERMISSIONS } from './collab';
import { t, LOCALES, translationCoverage } from './i18n';
import { appendError, formatDiagnostics, loadCapturedErrors, normalizeError, saveCapturedErrors } from './reporting';
import { STUDIO_TOOLS, offsetBatch, toolsForStudio } from './studioTools';
import { build3mf, buildDxf, buildIfc, parseDxf, buildStep, crc32, zipStored } from './cadFormats';

function project(objects: SceneObject[] = [], sketches: Ga1aProject['sketches'] = []): Ga1aProject {
  return {
    id: 'p1', name: 'Test', studio: 'core', template: 'blank', units: 'metric', environment: 'studio',
    schemaVersion: 1, createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z',
    objects, sketches, checkpoints: [],
  } as unknown as Ga1aProject;
}
const box = (name: string, pos: Vec3, size: Vec3 = [1, 1, 1], extra: Partial<SceneObject> = {}): SceneObject =>
  makeObject('box', { name, position: pos, size, ...extra });

describe('materials profiles', () => {
  it('ships a verified set of PBR profiles', () => {
    expect(MATERIAL_PROFILE_LIST.length).toBeGreaterThanOrEqual(12);
    const ids = new Set<string>(MATERIAL_PROFILE_LIST.map((p) => p.id));
    for (const id of ['painted', 'steel', 'glass', 'timber', 'concrete', 'composite', 'chrome-metal']) expect(ids.has(id)).toBe(true);
    for (const p of MATERIAL_PROFILE_LIST) {
      expect(p.roughness).toBeGreaterThanOrEqual(0); expect(p.roughness).toBeLessThanOrEqual(1);
      expect(p.metalness).toBeGreaterThanOrEqual(0); expect(p.metalness).toBeLessThanOrEqual(1);
    }
  });
  it('infers profiles from explicit id, material label, then name', () => {
    expect(profileForObject(box('Steel frame', [0, 1, 0])).id).toBe('steel');
    expect(profileForObject(box('Oak table', [0, 1, 0])).id).toBe('timber');
    expect(profileForObject(box('Thing', [0, 1, 0], [1, 1, 1], { material: 'Glass panel' })).id).toBe('glass');
    expect(profileForObject(box('Thing', [0, 1, 0], [1, 1, 1], { materialProfile: 'chrome-metal' as SceneObject['materialProfile'] })).id).toBe('chrome-metal');
  });
});

describe('realism review', () => {
  it('tags generated objects with inferred roles and evidence labels', () => {
    const [o] = annotateObjects([box('House wall', [0, 1, 0])]);
    expect(o.role).toBe('wall');
    expect(o.confidence).toBeTruthy();
    expect(o.materialProfile).toBeTruthy();
  });
  it('finds intersections but ignores decorative-role layering', () => {
    const a = box('A', [0, 0.5, 0]); const b = box('B', [0.5, 0.5, 0]);
    const deco = box('Deco trim', [0.25, 0.5, 0], [1, 1, 1], { role: 'decorative' });
    const hits = findIntersections([a, b, deco]);
    expect(hits.length).toBe(1);
    expect(hits[0].aName).toBe('A');
    expect(hits[0].volumeM3).toBeGreaterThan(0);
  });
  it('finds floating objects above the ground plane', () => {
    const f = box('Hover panel', [0, 3, 0]);
    const grounded = box('Base', [3, 0.5, 0]);
    const floats = findFloating([f, grounded, box('Roof', [0, 0.5, 0], [1, 1, 1], { role: 'roof' })]);
    expect(floats.map((x) => x.name)).toContain('Hover panel');
    expect(floats.map((x) => x.name)).not.toContain('Base');
  });
  it('builds the 9-level realism hierarchy report', () => {
    const r = buildRealismReport(project([box('Wall', [0, 1.5, 0], [3, 3, 0.2])]));
    expect(r.hierarchy).toHaveLength(9);
    expect(r.hierarchy[0].key).toBe('visual');
    expect(r.assumptions.join(' ')).toMatch(/yaw/i);
    expect(r.objectCount).toBe(1);
  });
  it('infers discipline roles from names', () => {
    expect(inferRole(box('Landing gear', [0, 1, 0]))).toBe('landing-gear');
    expect(inferRole(box('Solar panel', [0, 1, 0]))).toBe('power-source');
    expect(inferRole(box('Random thing', [0, 1, 0]))).toBe('component');
    expect(inferRole(box('Wheel', [0, 1, 0], [1, 1, 1], { role: 'custom' }))).toBe('custom');
  });
});

describe('analysis', () => {
  it('measures gap and overlap between pairs', () => {
    const a = box('A', [0, 0.5, 0]); const b = box('B', [3, 0.5, 0]);
    const m = measurePair(a, b);
    expect(m.centreDistanceM).toBeCloseTo(3, 6);
    expect(m.gapM).toBeCloseTo(2, 6);
    expect(m.overlaps).toBe(false);
    expect(measurePair(a, box('C', [0.5, 0.5, 0])).overlaps).toBe(true);
  });
  it('aligns to the first object and distributes evenly (Map results)', () => {
    const anchor = box('Anchor', [10, 2, -4]);
    const b = box('B', [0, 0, 0]); const c = box('C', [5, 5, 5]);
    const aligned = alignPositions([anchor, b, c], 'left');
    expect(aligned.get(b.id)![0]).toBeCloseTo(10, 6);
    expect(aligned.get(c.id)![0]).toBeCloseTo(10, 6);
    const row = [box('A', [0, 0, 0]), box('B', [8, 0, 0]), box('C', [20, 0, 0])];
    const dist = distributePositions(row, 0);
    expect(dist.get(row[1].id)![0]).toBeCloseTo(10, 6);
  });
  it('diffs revisions by id with named additions/removals/changes', () => {
    const a = box('A', [0, 0, 0]); const b = box('B', [2, 0, 0]);
    const a2 = { ...a, color: '#ff0000' }; const c = box('C', [4, 0, 0]);
    const d = diffObjects([a, b], [a2, c]);
    expect(d.added).toEqual(['C']);
    expect(d.removed).toEqual(['B']);
    expect(d.changed).toEqual(['A']);
  });
  it('builds BOM + equipment schedules with CSV', () => {
    const objs = [box('Steel column', [0, 1, 0]), box('Steel column', [2, 1, 0]), box('Glass panel', [0, 1, 2])];
    const bom = bomSchedule(objs);
    expect(bom[0].count).toBe(2);
    const eq = equipmentSchedule(objs);
    expect(eq.reduce((n, r) => n + r.count, 0)).toBeGreaterThanOrEqual(1);
    const csv = buildCsv(['Item', 'Count', 'Material', 'Role', 'Example'], eq.map((r) => [r.item, r.count, r.material, r.role, r.example]));
    expect(csv).toMatch(/Glass panel|panel/);
    expect(buildCsv(['A', 'B'], [[1, 'x,y']])).toContain('"x,y"');
  });
  it('area schedule totals wall lengths and slabs', () => {
    const rows = areaSchedule([box('Wall A', [0, 1, 0], [4, 3, 0.2]), box('Wall B', [2, 1, 0], [2, 3, 0.2]), box('Slab', [0, 0.1, 0], [5, 0.2, 4])]);
    const wall = rows.find((r) => /Wall/.test(r.label));
    expect(wall?.valueM2).toBeCloseTo(6, 6);
    const floor = rows.find((r) => /Floor/.test(r.label));
    expect(floor?.valueM2).toBeCloseTo(20, 6);
  });
});

describe('sketch', () => {
  it('extrudes rectangles & circles as profile features with stated sizes', () => {
    const rect = makeSketch('rectangle', [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 0, z: 1 }]);
    const solid = extrudeSketch(rect, 3);
    expect(solid).toBeTruthy();
    expect(solid!.kind).toBe('feature');
    expect(solid!.feature?.type).toBe('extrude');
    const dims = dimensions(solid!);
    expect(dims[0]).toBeCloseTo(2, 6);
    expect(dims[1]).toBeCloseTo(3, 6);
    expect(solid!.feature && validateFeature(solid!.feature).ok).toBe(true);
    const circ = makeSketch('circle', [{ x: 1, z: 1 }], { radius: 0.5 });
    const cyl = extrudeSketch(circ, 2);
    expect(cyl!.kind).toBe('feature');
    expect(cyl!.feature?.type).toBe('extrude');
    expect(ELECTRICAL_SYMBOLS.length).toBeGreaterThanOrEqual(8);
  });
});

describe('collab', () => {
  it('enforces role permissions', () => {
    expect(canPerform('owner', 'manage')).toBe(true);
    expect(canPerform('editor', 'edit')).toBe(true);
    expect(canPerform('editor', 'share')).toBe(false);
    expect(canPerform('reviewer', 'edit')).toBe(false);
    expect(canPerform('reviewer', 'comment')).toBe(true);
    expect(canPerform('viewer', 'comment')).toBe(false);
    expect(ROLE_PERMISSIONS.viewer).toContain('view');
  });
  it('merges presence with TTL pruning, self-exclusion and peer labels', () => {
    const now = Date.now();
    const priya = { id: 'priya', name: 'Priya', role: 'editor' as const, selectedId: null, at: now };
    const self = { id: 'me', name: 'Me', role: 'owner' as const, selectedId: null, at: now };
    const stale = { id: 'old', name: 'Old', role: 'viewer' as const, selectedId: null, at: now - 60_000 };
    const merged = mergePresence([self, stale, priya], 'me', now);
    expect(merged.map((p) => p.id)).toEqual(['priya']);
    expect(describePeer(priya)).toBe('Priya · editor');
    expect(describePeer(priya, 'Wall — north')).toBe('Priya · viewing Wall — north');
  });
});

describe('i18n + reporting', () => {
  it('falls back to English for missing keys', () => {
    expect(LOCALES.map((l) => l.id)).toEqual(['en', 'es', 'sw']);
    expect(t('plan2d', 'es')).toBeTruthy();
    expect(t('save', 'sw')).toBeTruthy();
    expect(translationCoverage('sw')).toBeLessThanOrEqual(1);
  });
  it('captures errors locally newest-first with cap and diagnostics', () => {
    let first = appendError([], normalizeError(new Error('boom'), 'test'));
    expect(first[0].message).toBe('boom');
    expect(first[0].stack).toBeTruthy();
    for (let i = 0; i < 30; i += 1) first = appendError(first, normalizeError(new Error(`e${i}`), 't'));
    expect(first.length).toBeLessThanOrEqual(20);
    expect(first[0].message).toBe('e29');
    const diag = formatDiagnostics({ userAgent: 'UA', locale: 'en', cloudStatus: 'idle', projectCount: 1, log: [], errors: first });
    expect(diag).toMatch(/e29/);
    const fake = { getItem: () => null, setItem: () => undefined } as unknown as Storage;
    expect(() => saveCapturedErrors(fake, first)).not.toThrow();
    expect(loadCapturedErrors(fake)).toEqual([]);
  });
});

describe('studio tool palettes', () => {
  it('covers every specialist studio with buildable parts', () => {
    for (const id of ['architecture', 'mechanical', 'product', 'automotive', 'aerospace', 'electrical', 'industrial'] as const) {
      const tools = toolsForStudio(id);
      expect(tools.length).toBeGreaterThanOrEqual(3);
      for (const tool of tools) {
        const objs = tool.build(0);
        expect(objs.length).toBeGreaterThanOrEqual(1);
        expect(objs.every((o) => o.name && o.kind)).toBe(true);
        // Feature-first tools (ADR-0004): every placed part is a validated
        // parametric feature solid — no primitive stacks.
        for (const o of objs) {
          expect(o.kind, `${tool.id} → ${o.name}`).toBe('feature');
          if (o.feature) expect(validateFeature(o.feature).ok, `${tool.id} → ${o.name}`).toBe(true);
        }
      }
    }
    expect(toolsForStudio('core')).toHaveLength(0);
    expect(STUDIO_TOOLS.length).toBeGreaterThanOrEqual(20);
    const moved = offsetBatch([box('A', [0, 0, 0])], 2, -1);
    expect(moved[0].position[0]).toBe(2);
  });
});

describe('cad formats', () => {
  it('builds DXF with layers and round-trips rectangles', () => {
    const p = project([box('Wall', [0, 1.5, 0], [4, 3, 0.2], { layer: 'A-WALL' })]);
    const dxf = buildDxf(p, p.objects);
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('A-WALL');
    const back = parseDxf(dxf);
    expect(back.sketches.length).toBeGreaterThan(0);
    expect(back.summary.join(' ')).toMatch(/import/i);
  });
  it('builds STEP/IFC/3MF with honest labels', () => {
    const p = project([box('Beam', [0, 1, 0], [2, 0.2, 0.2], { role: 'beam' })]);
    expect(buildStep(p, p.objects)).toContain('AP214');
    expect(buildStep(p, p.objects)).toMatch(/faceted/i);
    expect(buildIfc(p, p.objects)).toContain('IFC4');
    const z = build3mf(p, p.objects);
    expect(z).toBeInstanceOf(Uint8Array);
    expect(z.length).toBeGreaterThan(100);
    expect(crc32(new TextEncoder().encode('hello'))).toBeGreaterThan(0);
    expect(zipStored([{ name: 'a.txt', data: new TextEncoder().encode('x') }]).length).toBeGreaterThan(50);
  });
});
