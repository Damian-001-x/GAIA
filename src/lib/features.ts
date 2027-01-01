import type { Vec3 } from './domain';

/**
 * Parametric feature engine — the design-intent geometry layer.
 *
 * GA1A no longer builds concepts by stacking primitives. Complex objects are
 * generated as *features*: lofted bodies through cross-sections, revolved
 * shells, swept profiles along paths, and extruded profiles (with chamfer
 * bevels and annular/wall-ring profiles). Each feature tessellates to a
 * single watertight mesh whose topology is validated at generation time
 * (directed-edge pairing, degenerate-triangle and signed-volume checks).
 *
 * Honest scope: this is a tessellated feature modeller with B-rep-style
 * topology checks, NOT a boundary-representation kernel. Precise analytic
 * faces/edges inside the solid (OCCT-class) remain the OMN-122 geometry-
 * service spike; STEP export stays faceted and is labelled as such.
 * Primitives remain available only in the kernel (palette parts, simple
 * manufactured components like spherical tanks and safety rings).
 *
 * Coordinate conventions (all feature meshes are recentred on their bounds
 * centre before use, so an object's position is its centre):
 *  - loft: stations along local X; section points are [z, y] closed loops.
 *  - revolution: profile points are [radius, y]; axis is local Y.
 *  - sweep: stations carry explicit 3D closed loops (e.g. airfoil sections
 *    placed along a span/path by the generator).
 *  - extrude: profile points are [x, y]; extrusion runs along local Z.
 *    `inner` (same resampled count) makes an annular/wall-ring extrusion.
 */

export type Pt2 = [number, number];
export type Pt3 = [number, number, number];

export interface LoftSection { x: number; points: Pt2[] }
export interface SweepStation { at: Pt3; points: Pt3[] }

export type FeatureSpec =
  | { type: 'loft'; sections: LoftSection[]; segments?: number; smooth?: boolean; capStart?: boolean; capEnd?: boolean }
  | { type: 'revolution'; profile: Pt2[]; segments?: number; smooth?: boolean; capStart?: boolean; capEnd?: boolean }
  | { type: 'sweep'; stations: SweepStation[]; segments?: number; smooth?: boolean; capStart?: boolean; capEnd?: boolean }
  | { type: 'extrude'; profile: Pt2[]; inner?: Pt2[]; depth: number; bevel?: number; segments?: number };

export interface FeatureMesh {
  positions: number[]; // flat xyz
  normals: number[]; // flat xyz, area-weighted smooth
  indices: number[];
}

export interface MeshValidation {
  ok: boolean;
  watertight: boolean;
  degenerateTriangles: number;
  triangleCount: number;
  volumeM3: number; // signed; builders normalise winding so valid solids are > 0
  issues: string[];
}

// ------------------------------------------------------------------ helpers

const sub = (a: Pt3, b: Pt3): Pt3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Pt3, b: Pt3): Pt3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Pt3): number => Math.hypot(a[0], a[1], a[2]);

/** Remove a duplicated closing point (last == first) from a loop. */
function openLoop(pts: Pt2[]): Pt2[] {
  if (pts.length > 1) {
    const f = pts[0], l = pts[pts.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1]) < 1e-9) return pts.slice(0, -1);
  }
  return pts.slice();
}

/** Chaikin corner-cutting (subdivision) on a closed 2D loop. */
export function chaikinClosed(pts: Pt2[], iterations = 1): Pt2[] {
  let cur = openLoop(pts);
  for (let k = 0; k < iterations; k += 1) {
    const next: Pt2[] = [];
    for (let i = 0; i < cur.length; i += 1) {
      const p = cur[i], q = cur[(i + 1) % cur.length];
      next.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      next.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    cur = next;
  }
  return cur;
}

/** Chaikin on an open profile (endpoints preserved). */
function chaikinOpen(pts: Pt2[], iterations = 1): Pt2[] {
  let cur = pts.slice();
  for (let k = 0; k < iterations; k += 1) {
    if (cur.length < 3) break;
    const next: Pt2[] = [cur[0]];
    for (let i = 0; i < cur.length - 1; i += 1) {
      const p = cur[i], q = cur[i + 1];
      if (i > 0) next.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25]);
      next.push([p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

/** Arc-length resample of a closed 2D loop to exactly n points. */
export function resampleClosed2D(raw: Pt2[], n: number): Pt2[] {
  const pts = openLoop(raw);
  if (pts.length < 3) throw new Error('resampleClosed2D: loop needs at least 3 points.');
  const segLen: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    segLen.push(d); total += d;
  }
  if (total <= 0) throw new Error('resampleClosed2D: zero-perimeter loop.');
  const out: Pt2[] = [];
  let seg = 0, acc = 0;
  for (let i = 0; i < n; i += 1) {
    const target = (total * i) / n;
    while (seg < segLen.length && acc + segLen[seg] < target) { acc += segLen[seg]; seg += 1; }
    const s = seg % segLen.length;
    const a = pts[s], b = pts[(s + 1) % pts.length];
    const t = segLen[s] > 0 ? (target - acc) / segLen[s] : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Arc-length resample of a closed 3D loop to exactly n points. */
function resampleClosed3D(raw: Pt3[], n: number): Pt3[] {
  const pts = raw.slice();
  if (pts.length > 1) {
    const f = pts[0], l = pts[pts.length - 1];
    if (Math.hypot(f[0] - l[0], f[1] - l[1], f[2] - l[2]) < 1e-9) pts.pop();
  }
  if (pts.length < 3) pts.push(...raw.slice(0, 3 - pts.length));
  if (pts.length < 3) throw new Error('resampleClosed3D: loop needs at least 3 points.');
  const segLen: number[] = [];
  let total = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    segLen.push(d); total += d;
  }
  if (total <= 0) throw new Error('resampleClosed3D: zero-perimeter loop.');
  const out: Pt3[] = [];
  let seg = 0, acc = 0;
  for (let i = 0; i < n; i += 1) {
    const target = (total * i) / n;
    while (seg < segLen.length && acc + segLen[seg] < target) { acc += segLen[seg]; seg += 1; }
    const s = seg % segLen.length;
    const a = pts[s], b = pts[(s + 1) % pts.length];
    const t = segLen[s] > 0 ? (target - acc) / segLen[s] : 0;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
  }
  return out;
}

// ------------------------------------------------------- profile generators

/** Superellipse loop in [z, y] (or any plane): exponent 2 = ellipse,
 *  higher = fuller/flatter sides (car bodies, fuselages, nacelles). */
export function superellipseLoop(halfW: number, halfH: number, exponent = 2.6, n = 24, opts: { cy?: number; flatTop?: number; flatBottom?: number } = {}): Pt2[] {
  const e = Math.max(1.2, exponent);
  const pts: Pt2[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t), s = Math.sin(t);
    let z = halfW * Math.sign(c) * Math.abs(c) ** (2 / e);
    let y = halfH * Math.sign(s) * Math.abs(s) ** (2 / e) + (opts.cy ?? 0);
    if (opts.flatTop !== undefined) y = Math.min(y, (opts.cy ?? 0) + opts.flatTop);
    if (opts.flatBottom !== undefined) y = Math.max(y, (opts.cy ?? 0) + opts.flatBottom);
    pts.push([z, y]);
  }
  return pts;
}

/** Rounded-rectangle loop (plan profiles for extrusions). */
export function roundedRectLoop(halfW: number, halfH: number, radius: number, perCorner = 3): Pt2[] {
  const r = Math.min(radius, halfW, halfH);
  const corners: [number, number, number][] = [ // [cx, cy, startAngle]
    [halfW - r, halfH - r, 0], [-halfW + r, halfH - r, Math.PI / 2],
    [-halfW + r, -halfH + r, Math.PI], [halfW - r, -halfH + r, (3 * Math.PI) / 2],
  ];
  const pts: Pt2[] = [];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= perCorner; i += 1) {
      const a = a0 + (i / perCorner) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

export function rectLoop(halfW: number, halfH: number): Pt2[] {
  return [[halfW, halfH], [-halfW, halfH], [-halfW, -halfH], [halfW, -halfH]];
}

/** Triangle profile (apex up), base half-width w, height h. */
export function triangleLoop(halfW: number, h: number): Pt2[] {
  return [[-halfW, 0], [halfW, 0], [0, h]];
}

/** Symmetric airfoil-ish lens loop: chord along +x (Pt2[0]), thickness in
 *  Pt2[1]. Cosine thickness distribution gives a rounded leading edge and
 *  tapered trailing edge — a wing section, not airmail-validated. */
export function airfoilLoop(chord: number, thicknessRatio = 0.12, n = 14): Pt2[] {
  const upper: Pt2[] = [], lower: Pt2[] = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; // 0 TE? use LE at 0 → TE at 1
    const yt = 5 * thicknessRatio * (0.2969 * Math.sqrt(x) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1015 * x * x * x * x);
    upper.push([(x - 0.35) * chord, Math.max(0, yt) * chord]);
    lower.push([(x - 0.35) * chord, -Math.max(0, yt) * chord]);
  }
  // Loop: leading edge → upper surface → TE → lower surface back to LE.
  return [...upper, ...lower.reverse().slice(1, -1)];
}

export function circleLoop2D(r: number, n = 20): Pt2[] {
  const pts: Pt2[] = [];
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * Math.PI * 2;
    pts.push([r * Math.cos(t), r * Math.sin(t)]);
  }
  return pts;
}

// ------------------------------------------------------------ mesh builder

function finishMesh(positions: number[], indices: number[]): FeatureMesh {
  // Signed volume decides global winding: valid solids come out positive.
  const vol = signedVolume(positions, indices);
  let idx = indices;
  if (vol < 0) {
    idx = [];
    for (let i = 0; i < indices.length; i += 3) idx.push(indices[i], indices[i + 2], indices[i + 1]);
  }
  // Recentre on bounds centre so object position == centre of the solid.
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= c[0]; positions[i + 1] -= c[1]; positions[i + 2] -= c[2];
  }
  // Area-weighted smooth normals.
  const normals = new Array<number>(positions.length).fill(0);
  const p = (vi: number): Pt3 => [positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]];
  for (let f = 0; f < idx.length; f += 3) {
    const a = p(idx[f]), b = p(idx[f + 1]), d = p(idx[f + 2]);
    const n = cross(sub(b, a), sub(d, a));
    for (const vi of [idx[f], idx[f + 1], idx[f + 2]]) {
      normals[vi * 3] += n[0]; normals[vi * 3 + 1] += n[1]; normals[vi * 3 + 2] += n[2];
    }
  }
  for (let vi = 0; vi < normals.length; vi += 3) {
    const l = Math.hypot(normals[vi], normals[vi + 1], normals[vi + 2]);
    if (l < 1e-12) { normals[vi] = 0; normals[vi + 1] = 1; normals[vi + 2] = 0; }
    else { normals[vi] /= l; normals[vi + 1] /= l; normals[vi + 2] /= l; }
  }
  return { positions, normals, indices: idx };
}

function signedVolume(positions: number[], indices: number[]): number {
  let v = 0;
  for (let f = 0; f < indices.length; f += 3) {
    const a = [positions[indices[f] * 3], positions[indices[f] * 3 + 1], positions[indices[f] * 3 + 2]] as Pt3;
    const b = [positions[indices[f + 1] * 3], positions[indices[f + 1] * 3 + 1], positions[indices[f + 1] * 3 + 2]] as Pt3;
    const d = [positions[indices[f + 2] * 3], positions[indices[f + 2] * 3 + 1], positions[indices[f + 2] * 3 + 2]] as Pt3;
    v += a[0] * (b[1] * d[2] - b[2] * d[1]) - a[1] * (b[0] * d[2] - b[2] * d[0]) + a[2] * (b[0] * d[1] - b[1] * d[0]);
  }
  return v / 6;
}

export function meshVolumeM3(positions: number[], indices: number[]): number {
  return Math.abs(signedVolume(positions, indices));
}

export function meshBounds(positions: number[]): { min: Vec3; max: Vec3; size: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}

/** Skin a sequence of closed 3D loops (equal counts) into a tube solid. */
function skinLoops(loops: Pt3[][], capStart: boolean, capEnd: boolean): FeatureMesh {
  const positions: number[] = [];
  const indices: number[] = [];
  const n = loops[0].length;
  loops.forEach((loop) => loop.forEach((p) => positions.push(p[0], p[1], p[2])));
  const ringStart = (r: number) => r * n;
  for (let r = 0; r < loops.length - 1; r += 1) {
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      const a = ringStart(r) + i, b = ringStart(r) + j, c2 = ringStart(r + 1) + j, d = ringStart(r + 1) + i;
      indices.push(a, b, c2, a, c2, d);
    }
  }
  const cap = (ring: number, flip: boolean) => {
    const loop = loops[ring];
    const centre: Pt3 = [0, 0, 0];
    loop.forEach((p) => { centre[0] += p[0]; centre[1] += p[1]; centre[2] += p[2]; });
    const ci = positions.length / 3;
    positions.push(centre[0] / n, centre[1] / n, centre[2] / n);
    for (let i = 0; i < n; i += 1) {
      const j = (i + 1) % n;
      if (flip) indices.push(ci, ringStart(ring) + j, ringStart(ring) + i);
      else indices.push(ci, ringStart(ring) + i, ringStart(ring) + j);
    }
  };
  if (capStart) cap(0, true);
  if (capEnd) cap(loops.length - 1, false);
  return finishMesh(positions, indices);
}

function buildLoft(spec: Extract<FeatureSpec, { type: 'loft' }>): FeatureMesh {
  if (spec.sections.length < 2) throw new Error('loft needs at least 2 sections.');
  const seg = Math.max(8, Math.round(spec.segments ?? 24));
  const loops: Pt3[][] = spec.sections.map((s) => {
    let pts = openLoop(s.points);
    if (spec.smooth !== false) pts = chaikinClosed(pts, 1);
    const rs = resampleClosed2D(pts, seg);
    return rs.map(([z, y]) => [s.x, y, z] as Pt3);
  });
  return skinLoops(loops, spec.capStart !== false, spec.capEnd !== false);
}

function buildRevolution(spec: Extract<FeatureSpec, { type: 'revolution' }>): FeatureMesh {
  if (spec.profile.length < 2) throw new Error('revolution needs a profile of at least 2 points.');
  const seg = Math.max(10, Math.round(spec.segments ?? 28));
  const profile = (spec.smooth !== false ? chaikinOpen(spec.profile, 1) : spec.profile)
    .map(([r, y]) => [Math.max(0.0005, r), y] as Pt2);
  const loops: Pt3[][] = profile.map(([r, y]) => {
    const loop: Pt3[] = [];
    for (let i = 0; i < seg; i += 1) {
      const t = (i / seg) * Math.PI * 2;
      loop.push([r * Math.cos(t), y, r * Math.sin(t)]);
    }
    return loop;
  });
  // Cap whenever the profile ends off-axis (even near it) so the solid is
  // closed; explicit capStart/capEnd=false deliberately leaves it open.
  return skinLoops(loops, spec.capStart !== false, spec.capEnd !== false);
}

function buildSweep(spec: Extract<FeatureSpec, { type: 'sweep' }>): FeatureMesh {
  if (spec.stations.length < 2) throw new Error('sweep needs at least 2 stations.');
  const seg = Math.max(8, Math.round(spec.segments ?? 20));
  const loops = spec.stations.map((s) => resampleClosed3D(s.points, seg));
  return skinLoops(loops, spec.capStart !== false, spec.capEnd !== false);
}

function buildExtrude(spec: Extract<FeatureSpec, { type: 'extrude' }>): FeatureMesh {
  const depth = Math.max(0.005, spec.depth);
  const positions: number[] = [];
  const indices: number[] = [];
  const push = (p: Pt3): number => { positions.push(p[0], p[1], p[2]); return positions.length / 3 - 1; };

  const ring = (pts: Pt2[], z: number): number[] => pts.map(([x, y]) => push([x, y, z]));

  if (spec.inner) {
    // Annular (wall-ring) extrusion: outer + inner walls, caps are strips
    // between correspondingly resampled loops.
    const n = Math.max(12, Math.round(spec.segments ?? 32));
    const outer = resampleClosed2D(spec.profile, n);
    const inner = resampleClosed2D(spec.inner, n);
    const z0 = -depth / 2, z1 = depth / 2;
    const buildSide = (loop: Pt2[], flip: boolean) => {
      const a = ring(loop, z0), b = ring(loop, z1);
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        if (flip) indices.push(a[j], b[j], b[i], a[j], b[i], a[i]);
        else indices.push(a[i], b[i], b[j], a[i], b[j], a[j]);
      }
      return { a, b };
    };
    const o = buildSide(outer, false);
    const inn = buildSide(inner, true);
    const capStrip = (or: number[], ir: number[], flip: boolean) => {
      for (let i = 0; i < n; i += 1) {
        const j = (i + 1) % n;
        if (flip) indices.push(or[j], ir[j], ir[i], or[j], ir[i], or[i]);
        else indices.push(or[i], ir[i], ir[j], or[i], ir[j], or[j]);
      }
    };
    capStrip(o.a, inn.a, true);
    capStrip(o.b, inn.b, false);
    return finishMesh(positions, indices);
  }

  // Solid extrusion with optional chamfer rings (bevel scaled toward centroid).
  const pts = openLoop(spec.profile);
  if (pts.length < 3) throw new Error('extrude profile needs at least 3 points.');
  const bevel = Math.min(Math.max(0, spec.bevel ?? 0), depth / 2.01);
  const centroid: Pt2 = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const inset = (f: number): Pt2[] => pts.map(([x, y]) => [centroid[0] + (x - centroid[0]) * f, centroid[1] + (y - centroid[1]) * f]);
  // Scale factor so the chamfer moves edges inward by ~bevel (approx via mean radius).
  const meanR = pts.reduce((s, p) => s + Math.hypot(p[0] - centroid[0], p[1] - centroid[1]), 0) / pts.length;
  const fInset = meanR > bevel ? 1 - bevel / meanR : 0.5;

  const levels: { z: number; loop: Pt2[] }[] = bevel > 0
    ? [
        { z: -depth / 2, loop: inset(fInset) },
        { z: -depth / 2 + bevel, loop: pts },
        { z: depth / 2 - bevel, loop: pts },
        { z: depth / 2, loop: inset(fInset) },
      ]
    : [
        { z: -depth / 2, loop: pts },
        { z: depth / 2, loop: pts },
      ];
  const rings = levels.map((l) => ring(l.loop, l.z));
  const m = pts.length;
  for (let r = 0; r < rings.length - 1; r += 1) {
    for (let i = 0; i < m; i += 1) {
      const j = (i + 1) % m;
      // Outward winding for a CCW profile extruded toward +Z (profile-dir × +Z
      // points away from the centroid); caps below use the matching sense.
      indices.push(rings[r][i], rings[r][j], rings[r + 1][j], rings[r][i], rings[r + 1][j], rings[r + 1][i]);
    }
  }
  const capFan = (ringIdx: number[], z: number, flip: boolean) => {
    // Fan centre at the profile centroid — unless a profile vertex lands
    // exactly on it (symmetric profiles such as staircases), which would
    // produce zero-area fan triangles. Nudge deterministically off any
    // coincident vertex; watertight index pairing is unaffected.
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    const diag = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
    const step = diag * 0.001 + 1e-5;
    let fc: Pt2 = [centroid[0], centroid[1]];
    for (let k = 0; k < 8; k += 1) {
      if (!pts.some(([x, y]) => Math.hypot(x - fc[0], y - fc[1]) < 1e-7)) break;
      const a = (k * Math.PI) / 4 + 0.37;
      fc = [centroid[0] + Math.cos(a) * step * (k + 1), centroid[1] + Math.sin(a) * step * (k + 1)];
    }
    const ci = push([fc[0], fc[1], z]);
    for (let i = 0; i < m; i += 1) {
      const j = (i + 1) % m;
      if (flip) indices.push(ci, ringIdx[j], ringIdx[i]);
      else indices.push(ci, ringIdx[i], ringIdx[j]);
    }
  };
  capFan(rings[0], -depth / 2, true);
  capFan(rings[rings.length - 1], depth / 2, false);
  return finishMesh(positions, indices);
}

/** Tessellate a feature spec into a validated-shape mesh (recentred). */
export function buildFeatureMesh(spec: FeatureSpec): FeatureMesh {
  if (!spec || typeof spec !== 'object') throw new Error('Invalid feature spec.');
  switch (spec.type) {
    case 'loft': return buildLoft(spec);
    case 'revolution': return buildRevolution(spec);
    case 'sweep': return buildSweep(spec);
    case 'extrude': return buildExtrude(spec);
    default: throw new Error(`Unknown feature type: ${String((spec as { type?: unknown }).type)}`);
  }
}

/** Bounding size of a feature solid (its local geometry, recentred). */
export function featureBounds(spec: FeatureSpec): { min: Vec3; max: Vec3; size: Vec3 } {
  return meshBounds(buildFeatureMesh(spec).positions);
}

/**
 * Topology validation: every directed edge must have exactly one reverse
 * counterpart (closed, manifold, consistently oriented surface), no
 * degenerate triangles, and positive enclosed volume.
 */
export function validateMesh(positions: number[], indices: number[]): MeshValidation {
  const issues: string[] = [];
  const p = (vi: number): Pt3 => [positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]];
  const directed = new Map<string, number>();
  let degenerate = 0;
  const triCount = Math.floor(indices.length / 3);
  for (let f = 0; f < triCount; f += 1) {
    const a = indices[f * 3], b = indices[f * 3 + 1], c2 = indices[f * 3 + 2];
    for (const [u, v] of [[a, b], [b, c2], [c2, a]] as const) {
      const key = `${u}>${v}`;
      directed.set(key, (directed.get(key) ?? 0) + 1);
    }
    const area2 = len(cross(sub(p(b), p(a)), sub(p(c2), p(a))));
    if (area2 < 1e-12) degenerate += 1;
  }
  let openEdges = 0;
  for (const [key, count] of directed) {
    const [u, v] = key.split('>').map(Number);
    const rev = directed.get(`${v}>${u}`) ?? 0;
    if (count !== 1 || rev !== 1) openEdges += 1;
  }
  const volume = signedVolume(positions, indices);
  const watertight = openEdges === 0;
  if (!watertight) issues.push(`Not watertight: ${openEdges} directed edge(s) lack a unique reverse counterpart.`);
  if (degenerate > 0) issues.push(`${degenerate} degenerate triangle(s).`);
  if (!(volume > 1e-9)) issues.push(`Non-positive enclosed volume (${volume.toExponential(2)} m³).`);
  return {
    ok: watertight && degenerate === 0 && volume > 1e-9,
    watertight,
    degenerateTriangles: degenerate,
    triangleCount: triCount,
    volumeM3: volume,
    issues,
  };
}

export function validateFeature(spec: FeatureSpec): MeshValidation {
  const mesh = buildFeatureMesh(spec);
  return validateMesh(mesh.positions, mesh.indices);
}

/** Rotate 2D points (in their plane) by degrees — sweep station twist. */
export function rotate2D(pts: Pt2[], deg: number, centre: Pt2 = [0, 0]): Pt2[] {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return pts.map(([x, y]) => {
    const dx = x - centre[0], dy = y - centre[1];
    return [centre[0] + dx * c - dy * s, centre[1] + dx * s + dy * c];
  });
}
