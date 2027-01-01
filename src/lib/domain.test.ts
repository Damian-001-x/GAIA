import { describe, expect, it } from 'vitest';
import {
  approxVolume, createProject, formatLength, makeObject, metresToFeetInches,
  normalizeSize, parseProjectFile, serializeProject, templateObjects,
} from './domain';
import { parseAssistantCommand } from './assistant';
import { validateFeature } from './features';

describe('units (§8.3)', () => {
  it('formats metres canonically', () => {
    expect(formatLength(1.256, 'metric')).toBe('1.26 m');
  });
  it('converts metres to feet/inches with fractions', () => {
    expect(metresToFeetInches(1.8288)).toBe('6′ 0″'); // exactly 6 ft
    expect(metresToFeetInches(0.3048)).toBe('1′ 0″');
    expect(metresToFeetInches(0.5)).toMatch(/1′\s*7/);
  });
});

describe('primitive coercion', () => {
  it('keeps spheres spherical and cylinders coherent', () => {
    expect(normalizeSize('sphere', [2, 9, 9])).toEqual([2, 2, 2]);
    expect(normalizeSize('cylinder', [3, 4, 1])).toEqual([3, 4, 3]);
  });
  it('clamps degenerate dimensions', () => {
    expect(normalizeSize('box', [0, -1, 0.001])[0]).toBeGreaterThanOrEqual(0.02);
  });
  it('computes approximate volumes per kind', () => {
    const box = makeObject('box', { size: [2, 3, 4] });
    expect(approxVolume(box)).toBeCloseTo(24);
    const cyl = makeObject('cylinder', { size: [2, 2, 2] });
    expect(approxVolume(cyl)).toBeCloseTo(Math.PI * 2);
  });
});

describe('templates & serialisation (§8.4/§14)', () => {
  it('every studio template yields named objects on Layer defaults', () => {
    for (const t of ['architecture', 'mechanical', 'product', 'automotive', 'aerospace', 'electrical', 'industrial'] as const) {
      const objs = templateObjects(t);
      expect(objs.length).toBeGreaterThan(3);
      expect(objs.every((o) => o.name.length > 0 && o.layer.length > 0)).toBe(true);
    }
  });
  it('templates are feature-based watertight solids (no primitive stacks)', () => {
    for (const t of ['blank', 'core', 'architecture', 'mechanical', 'product', 'automotive', 'aerospace', 'electrical', 'industrial'] as const) {
      for (const o of templateObjects(t)) {
        expect(o.kind, `${t} → ${o.name}`).toBe('feature');
        expect(o.feature && validateFeature(o.feature).ok, `${t} → ${o.name}`).toBe(true);
      }
    }
    const arch = templateObjects('architecture');
    expect(arch.some((o) => /annular/i.test(o.name) && o.feature?.type === 'extrude')).toBe(true);
    expect(arch.some((o) => o.kind === 'cone' || o.kind === 'box')).toBe(false);
    const auto = templateObjects('automotive');
    expect(auto.some((o) => /lofted/i.test(o.name) && o.feature?.type === 'loft')).toBe(true);
    expect(auto.some((o) => o.kind === 'cylinder' || o.kind === 'box')).toBe(false);
  });
  it('round-trips a project through .ga1a JSON', () => {
    const p = createProject('Round trip', 'automotive', 'automotive', 'imperial');
    const parsed = parseProjectFile(serializeProject(p));
    expect(parsed.ok).toBe(true);
    expect(parsed.project?.name).toBe('Round trip');
    expect(parsed.project?.objects.length).toBe(p.objects.length);
    expect(parsed.project?.units).toBe('imperial');
  });
  it('rejects invalid project data with reasons', () => {
    const bad = parseProjectFile(JSON.stringify({ schemaVersion: 99, id: 'x', name: 'y', objects: [{ id: 'o', kind: 'pyramid', position: [0, 0], size: [1, 1, 1] }] }));
    expect(bad.ok).toBe(false);
    expect(bad.errors.length).toBeGreaterThanOrEqual(2);
  });
});

describe('assistant proposals (§4.12 preview-before-apply)', () => {
  it('turns "add a red box" into one inspectable object', () => {
    const p = parseAssistantCommand('add a red box', { selected: null, objectCount: 0 });
    expect(p.unsupported).toBeUndefined();
    expect(p.addObjects).toHaveLength(1);
    expect(p.addObjects[0].kind).toBe('box');
    expect(p.addObjects[0].color).toBe('#ef4444');
  });
  it('spreads "add 3 spheres in a row" along X', () => {
    const p = parseAssistantCommand('add 3 spheres in a row', { selected: null, objectCount: 0 });
    expect(p.addObjects).toHaveLength(3);
    const xs = p.addObjects.map((o) => o.position[0]);
    expect(new Set(xs).size).toBe(3);
  });
  it('proposes a concept template for "add a house"', () => {
    const p = parseAssistantCommand('add a house', { selected: null, objectCount: 0 });
    expect(p.addObjects.length).toBeGreaterThan(4);
    expect(p.summary).toMatch(/house concept/i);
  });
  it('edits the selection instead of adding ("make it blue", "move it 2m left")', () => {
    const sel = makeObject('box', { position: [5, 1, 5] });
    const colour = parseAssistantCommand('make it blue', { selected: sel, objectCount: 1 });
    expect(colour.patchSelected?.color).toBe('#3b82f6');
    const move = parseAssistantCommand('move it 2m left', { selected: sel, objectCount: 1 });
    expect(move.patchSelected?.position?.[0]).toBe(3);
  });
  it('asks for a selection rather than guessing', () => {
    const p = parseAssistantCommand('make it blue', { selected: null, objectCount: 0 });
    expect(p.unsupported).toBe(true);
    expect(p.addObjects).toHaveLength(0);
  });
  it('never invents operations for unrecognised requests', () => {
    const p = parseAssistantCommand('asdf qwer', { selected: null, objectCount: 0 });
    expect(p.unsupported).toBe(true);
    expect(p.addObjects).toHaveLength(0);
  });
});
