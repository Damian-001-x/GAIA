import { describe, expect, it } from 'vitest';
import { createProject, getCustomisation, halfHeight, makeObject } from './domain';
import {
  GENERATORS, completeSelectedAs, createRng, generateModel, hashSeed, planSceneCompletion,
} from './generator';

describe('seeded generation is deterministic', () => {
  it('same seed + params → same model (names, positions, sizes)', () => {
    const a = generateModel('house', { seed: 'ga1a-001', param: 2 });
    const b = generateModel('house', { seed: 'ga1a-001', param: 2 });
    expect(a.objects.map((o) => o.name)).toEqual(b.objects.map((o) => o.name));
    expect(a.objects.map((o) => o.position)).toEqual(b.objects.map((o) => o.position));
    expect(a.objects.length).toBeGreaterThan(15);
  });
  it('different seeds vary the model', () => {
    const a = generateModel('tower', { seed: 'seed-1', param: 8 });
    const b = generateModel('tower', { seed: 'seed-2', param: 8 });
    expect(a.objects.length).not.toBe(b.objects.length);
  });
  it('rng is seeded and in range', () => {
    const r1 = createRng('abc');
    const r2 = createRng('abc');
    const seq = [r1(), r1(), r1()];
    expect(seq).toEqual([r2(), r2(), r2()]);
    expect(seq.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(hashSeed('ga1a')).toBe(hashSeed('ga1a'));
  });
});

describe('every generator produces a grounded, editable model', () => {
  it.each(GENERATORS.map((g) => g.id))('%s builds parts resting on/above the ground plane', (id) => {
    const gen = GENERATORS.find((g) => g.id === id)!;
    const { objects, summary } = generateModel(id, { seed: 'test', param: gen.param.def });
    expect(objects.length).toBeGreaterThanOrEqual(6);
    expect(summary).toContain(gen.label);
    for (const o of objects) {
      expect(o.position.every((n) => Number.isFinite(n))).toBe(true);
      expect(o.size.every((n) => n > 0)).toBe(true);
      expect(o.name.length).toBeGreaterThan(0);
    }
    const minY = Math.min(...objects.map((o) => o.position[1] - halfHeight(o)));
    expect(minY).toBeGreaterThanOrEqual(-0.6);
  });
  it('scale multiplies the model', () => {
    const a = generateModel('car', { seed: 's', scale: 1 });
    const b = generateModel('car', { seed: 's', scale: 2 });
    const sizeA = Math.max(...a.objects.map((o) => o.size[0]));
    const sizeB = Math.max(...b.objects.map((o) => o.size[0]));
    expect(sizeB).toBeCloseTo(sizeA * 2, 5);
  });
  it('placement offset moves the whole model', () => {
    const a = generateModel('drone', { seed: 's', at: [0, 0] });
    const b = generateModel('drone', { seed: 's', at: [10, -4] });
    expect(b.objects[0].position[0]).toBeCloseTo(a.objects[0].position[0] + 10);
    expect(b.objects[0].position[2]).toBeCloseTo(a.objects[0].position[2] - 4);
  });
});

describe('auto-completion', () => {
  it('completes a bare box as a vehicle with wheels reaching the ground', () => {
    const body = makeObject('box', { name: 'Body shell', position: [0, 1, 0], size: [4.4, 1, 1.9], color: '#38bdf8' });
    const { objects, reasons } = completeSelectedAs(body, 'vehicle');
    expect(objects.length).toBeGreaterThanOrEqual(8);
    expect(reasons.join(' ')).toMatch(/vehicle/i);
    const wheels = objects.filter((o) => o.kind === 'cylinder');
    expect(wheels.length).toBeGreaterThanOrEqual(4);
    expect(Math.min(...wheels.map((o) => o.position[1] - o.size[1] / 2))).toBeGreaterThanOrEqual(-0.01);
  });
  it('completes a box as a building with foundation below and roof above', () => {
    const block = makeObject('box', { name: 'Block', position: [0, 2, 0], size: [5, 3, 4] });
    const { objects } = completeSelectedAs(block, 'building');
    const foundation = objects.find((o) => o.name.includes('foundation'));
    const roof = objects.find((o) => o.kind === 'cone');
    expect(foundation).toBeDefined();
    expect(roof).toBeDefined();
    expect(roof!.position[1]).toBeGreaterThan(block.position[1]);
  });
  it('scene completion adds a ground slab to a bare floating object', () => {
    const floater = makeObject('sphere', { name: 'Orb', position: [0, 3, 0], size: [1.5, 1.5, 1.5] });
    const { objects, reasons } = planSceneCompletion([floater]);
    expect(objects.some((o) => o.kind === 'plane')).toBe(true);
    expect(reasons.join(' ')).toMatch(/ground/i);
  });
  it('scene completion does not duplicate a roof on a generated house', () => {
    const house = generateModel('house', { seed: 'h', param: 1 });
    const { reasons } = planSceneCompletion(house.objects);
    expect(reasons.join(' ')).not.toMatch(/added a pitched cone roof/i);
  });
  it('project customisation defaults survive a save/load round trip', () => {
    const p = createProject('Env test', 'core', 'blank', 'metric', 'city');
    expect(p.environment).toBe('city');
    expect(p.customisation?.theme).toBe('dark');
    // simulate older save without the new fields
    const legacy = { ...p };
    delete legacy.environment;
    delete legacy.customisation;
    expect(getCustomisation(legacy).accent).toBe('#22d3ee');
    expect(getCustomisation(legacy).snapStep).toBe(0.25);
    // corrupt customisation is sanitised, not trusted
    const corrupt = getCustomisation({ customisation: { accent: 'red;}', snapStep: 7, envIntensity: 42 } });
    expect(corrupt.accent).toBe('#22d3ee');
    expect(corrupt.snapStep).toBe(0.25);
    expect(corrupt.envIntensity).toBe(1);
  });
});

