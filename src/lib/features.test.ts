import { describe, expect, it } from 'vitest';
import {
  airfoilLoop, buildFeatureMesh, chaikinClosed, featureBounds, meshVolumeM3, rectLoop,
  resampleClosed2D, roundedRectLoop, superellipseLoop, validateFeature, validateMesh,
  type FeatureSpec, type Pt3,
} from './features';

describe('feature engine: lofted bodies', () => {
  it('lofts superellipse sections into a watertight fuselage-like solid', () => {
    const spec: FeatureSpec = {
      type: 'loft',
      sections: [
        { x: -3, points: superellipseLoop(0.35, 0.35, 2.2, 16) },
        { x: -1.2, points: superellipseLoop(0.75, 0.72, 2.6, 16) },
        { x: 1.4, points: superellipseLoop(0.72, 0.7, 2.6, 16) },
        { x: 3, points: superellipseLoop(0.3, 0.38, 2.2, 16, { cy: 0.12 }) },
      ],
    };
    const v = validateFeature(spec);
    expect(v.issues).toEqual([]);
    expect(v.ok).toBe(true);
    expect(v.volumeM3).toBeGreaterThan(3);
    const b = featureBounds(spec);
    expect(b.size[0]).toBeCloseTo(6, 5);
  });

  it('rejects a single-section loft', () => {
    expect(() => buildFeatureMesh({ type: 'loft', sections: [{ x: 0, points: rectLoop(1, 1) }] })).toThrow();
  });
});

describe('feature engine: revolutions', () => {
  it('revolves an ogive rocket profile into a watertight solid of revolution', () => {
    const profile: [number, number][] = [];
    const R = 0.8, bodyH = 4, noseH = 2;
    for (let i = 0; i <= 4; i += 1) profile.push([R, (i / 4) * bodyH]);
    for (let i = 1; i <= 10; i += 1) {
      const t = i / 10;
      profile.push([R * Math.sqrt(Math.max(0.0004, 1 - (t * t) * 0.99)), bodyH + t * noseH]);
    }
    const v = validateFeature({ type: 'revolution', profile });
    expect(v.ok).toBe(true);
    // Cylinder part alone: π·0.8²·4 ≈ 8.04. Ogive nose adds ∫πr²dy ≈ 2.69.
    expect(v.volumeM3).toBeGreaterThan(9.5);
    expect(v.volumeM3).toBeLessThan(11.5);
  });

  it('revolves a stepped wheel profile (tyre + rim in one feature)', () => {
    const spec: FeatureSpec = {
      type: 'revolution',
      profile: [[0.05, -0.11], [0.3, -0.11], [0.34, -0.07], [0.34, 0.07], [0.3, 0.11], [0.05, 0.11]],
      smooth: false,
    };
    const v = validateFeature(spec);
    expect(v.ok).toBe(true);
    expect(v.volumeM3).toBeGreaterThan(0.05);
  });
});

describe('feature engine: sweeps and extrusions', () => {
  it('sweeps airfoil sections along a span into a wing-like solid', () => {
    const station = (z: number, chord: number, twist: number): { at: Pt3; points: Pt3[] } => {
      const loop2d = airfoilLoop(chord, 0.12, 12);
      const a = (twist * Math.PI) / 180;
      const points = loop2d.map(([cx, cy]) => {
        const x = cx * Math.cos(a) - cy * Math.sin(a);
        const y = cx * Math.sin(a) + cy * Math.cos(a);
        return [x, y, z] as Pt3;
      });
      return { at: [0, 0, z], points };
    };
    const spec: FeatureSpec = {
      type: 'sweep',
      stations: [station(-3, 1.5, 4), station(0, 1.7, 0), station(3, 1.1, -3)],
      segments: 24,
    };
    const v = validateFeature(spec);
    expect(v.ok).toBe(true);
    expect(v.volumeM3).toBeGreaterThan(0.2);
  });

  it('extrudes a chamfered profile (bevel rings stay watertight)', () => {
    const spec: FeatureSpec = { type: 'extrude', profile: rectLoop(1, 0.6), depth: 2.4, bevel: 0.08 };
    const v = validateFeature(spec);
    expect(v.ok).toBe(true);
    // Sharp box volume would be 2·1.2·2.4 = 5.76; chamfer removes a little.
    expect(v.volumeM3).toBeGreaterThan(5.2);
    expect(v.volumeM3).toBeLessThan(5.76);
  });

  it('extrudes an annular wall ring (outer minus inner)', () => {
    const spec: FeatureSpec = {
      type: 'extrude',
      profile: roundedRectLoop(4, 3.25, 0.06, 3),
      inner: roundedRectLoop(3.75, 3.0, 0.06, 3),
      depth: 2.9,
      segments: 40,
    };
    const v = validateFeature(spec);
    expect(v.ok).toBe(true);
    // Ring area ≈ (8·6.5 − 7.5·6) = 7 m² × 2.9 ≈ 20.3 m³.
    expect(v.volumeM3).toBeGreaterThan(18);
    expect(v.volumeM3).toBeLessThan(22);
  });
});

describe('mesh validation detects broken topology', () => {
  it('flags a mesh with a flipped triangle as not watertight', () => {
    const mesh = buildFeatureMesh({ type: 'extrude', profile: rectLoop(1, 1), depth: 1 });
    const indices = mesh.indices.slice();
    // Flip the first triangle's winding.
    const tmp = indices[1]; indices[1] = indices[2]; indices[2] = tmp;
    const v = validateMesh(mesh.positions, indices);
    expect(v.watertight).toBe(false);
    expect(v.ok).toBe(false);
  });

  it('volume is independent of tessellation density (sanity)', () => {
    const v1 = meshVolumeM3(...(() => { const m = buildFeatureMesh({ type: 'revolution', profile: [[0.5, -1], [0.5, 1]], segments: 16 }); return [m.positions, m.indices] as const; })());
    const v2 = meshVolumeM3(...(() => { const m = buildFeatureMesh({ type: 'revolution', profile: [[0.5, -1], [0.5, 1]], segments: 64 }); return [m.positions, m.indices] as const; })());
    expect(v1).toBeCloseTo(Math.PI * 0.25 * 2, 1);
    expect(v2).toBeCloseTo(v1, 1); // polygon approximation converges with segments
  });
});

describe('2D profile utilities', () => {
  it('resamples a loop to the requested count and Chaikin smooths it', () => {
    const rs = resampleClosed2D(rectLoop(2, 1), 16);
    expect(rs).toHaveLength(16);
    const sm = chaikinClosed(rectLoop(2, 1), 1);
    expect(sm).toHaveLength(8);
  });

  it('superellipse approaches rect corners at high exponent', () => {
    const pts = superellipseLoop(1, 1, 8, 32);
    const maxAbs = Math.max(...pts.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y))));
    expect(maxAbs).toBeCloseTo(1, 5);
  });
});

describe('extrude cap fan robustness', () => {
  it('validates a symmetric staircase profile (vertex exactly at fan centre)', () => {
    const prof: [number, number][] = [[0, 0]];
    for (let i = 0; i < 10; i += 1) {
      prof.push([i * 0.28, (i + 1) * 0.175]);
      prof.push([(i + 1) * 0.28, (i + 1) * 0.175]);
    }
    prof.push([2.8, 0]);
    prof.reverse();
    const v = validateFeature({ type: 'extrude', profile: prof, depth: 1.2, bevel: 0.012 });
    expect(v.ok).toBe(true);
    expect(v.degenerateTriangles).toBe(0);
  });
});
