import { describe, expect, it } from 'vitest';
import { profileForObject } from './materials';
import { primitiveGeometry } from './geometry3d';

/** Universal-realism visible-rendering pass: generated parts mostly carry the
 *  generic "unassigned" material label, so profile inference from the part
 *  NAME is what separates a tyre from a wall from a window on screen. */
describe('profileForObject part-name fallbacks', () => {
  const unassigned = 'Concept material — unassigned';

  it('maps wheels to tyre, glazing to glass, slabs to concrete', () => {
    expect(profileForObject({ material: unassigned, name: 'Front wheel (concept)' }).id).toBe('tyre');
    expect(profileForObject({ material: unassigned, name: 'Window glazing' }).id).toBe('glass');
    expect(profileForObject({ material: unassigned, name: 'Ground slab' }).id).toBe('concrete');
    expect(profileForObject({ material: unassigned, name: 'Foundation plinth' }).id).toBe('concrete');
  });

  it('maps structure and shell parts to steel/painted/aluminium/composite', () => {
    expect(profileForObject({ material: unassigned, name: 'Wing spar' }).id).toBe('composite');
    expect(profileForObject({ material: unassigned, name: 'Fuselage (concept)' }).id).toBe('aluminium');
    expect(profileForObject({ material: unassigned, name: 'Roof panel' }).id).toBe('painted');
    expect(profileForObject({ material: unassigned, name: 'Main column' }).id).toBe('steel');
    expect(profileForObject({ material: unassigned, name: 'Propulsion nacelle' }).id).toBe('steel');
  });

  it('explicit profile and explicit material label still win over name inference', () => {
    expect(profileForObject({ material: unassigned, materialProfile: 'fabric', name: 'Seat cushion' }).id).toBe('fabric');
    expect(profileForObject({ material: 'Oak timber', name: 'Roof panel' }).id).toBe('timber');
    expect(profileForObject({ material: 'Brushed steel', name: 'Gearbox housing' }).id).toBe('steel');
  });

  it('unknown parts stay generic (honest unassigned)', () => {
    expect(profileForObject({ material: unassigned, name: 'Greeble 12' }).id).toBe('generic');
  });
});

describe('rounded box display geometry', () => {
  it('softens box edges while keeping overall dimensions', () => {
    const g = primitiveGeometry('box', [2, 1, 0.5]);
    g.computeBoundingBox();
    const bb = g.boundingBox!;
    expect(bb.max.x - bb.min.x).toBeCloseTo(2, 3);
    expect(bb.max.y - bb.min.y).toBeCloseTo(1, 3);
    expect(bb.max.z - bb.min.z).toBeCloseTo(0.5, 3);
    // A plain BoxGeometry has 24 vertices; the rounded variant tessellates
    // the bevel, so it must have strictly more.
    expect(g.attributes.position.count).toBeGreaterThan(24);
  });

  it('stays valid for very thin parts', () => {
    const g = primitiveGeometry('box', [1, 0.02, 1]);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.y - g.boundingBox!.min.y).toBeGreaterThan(0);
    expect(g.attributes.position.count).toBeGreaterThan(0);
  });
});
