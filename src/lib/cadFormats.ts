import * as THREE from 'three';
import type { Ga1aProject, SceneObject, SketchEntity, SketchPoint } from './domain';
import { dimensions, hashRevision } from './domain';
import { makeSketch, sketchLength } from './sketch';
import { objectMatrix, primitiveGeometry } from './geometry3d';
import { profileForObject } from './materials';

/**
 * CAD interchange formats beyond JSON/STL/OBJ/SVG (spec §9.1):
 *  · DXF (R2010 ASCII) — plan entities on named layers, metres. Parser reads
 *    LINE / LWPOLYLINE / CIRCLE / POINT back into GA1A sketches.
 *  · STEP AP214 — faceted B-rep from the same tessellation the viewport
 *    renders (planar ADVANCED_FACEs). This is a mesh-carrying STEP, NOT a
 *    precise kernel B-rep: see docs/decisions/0002-occt-and-step.md.
 *  · 3MF — stored-ZIP package with a triangle mesh (3D printing).
 *  · IFC4 — concept building-element export (bounding geometry, mapped
 *    element classes by role). Not a coordinated BIM model.
 *  · PDF — direct vector drawing-sheet PDF (no print dialog needed).
 * All builders are pure (string/bytes in) so they unit-test in Node.
 */

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ga1a-project';
const escXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const layerName = (s: string) => (s.replace(/[^A-Za-z0-9 _-]/g, '_').trim().slice(0, 64) || 'Layer 1');

// --------------------------------------------------------------------- DXF

function dxfPair(code: number, value: string | number): string {
  return `${String(code).padStart(3, ' ')}\n${value}\n`;
}

function yawCorners(o: SceneObject): [number, number][] {
  const d = dimensions(o);
  const th = (o.rotationDeg[1] * Math.PI) / 180;
  const cos = Math.cos(th), sin = Math.sin(th);
  const local: [number, number][] = [[-d[0] / 2, -d[2] / 2], [d[0] / 2, -d[2] / 2], [d[0] / 2, d[2] / 2], [-d[0] / 2, d[2] / 2]];
  // Three.js rotation about +Y: x' = x·cosθ + z·sinθ · z' = −x·sinθ + z·cosθ.
  // DXF plan Y carries GA1A Z.
  return local.map(([lx, lz]) => [o.position[0] + lx * cos + lz * sin, o.position[2] + (-lx * sin + lz * cos)]);
}

export function buildDxf(p: Ga1aProject, objects: SceneObject[]): string {
  const vis = objects.filter((o) => o.visible);
  const sketches = (p.sketches ?? []).filter((s) => s.visible);
  const layers = [...new Set([...vis.map((o) => layerName(o.layer)), ...sketches.map((s) => layerName(s.layer)), '0'])];
  let out = '';
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER');
  out += dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1024'); // R2010
  out += dxfPair(9, '$INSUNITS') + dxfPair(70, 6); // metres
  out += dxfPair(9, '$MEASUREMENT') + dxfPair(70, 1);
  out += dxfPair(0, 'ENDSEC');
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES');
  out += dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, layers.length);
  for (const l of layers) out += dxfPair(0, 'LAYER') + dxfPair(2, l) + dxfPair(70, 0) + dxfPair(62, 7) + dxfPair(6, 'CONTINUOUS');
  out += dxfPair(0, 'ENDTAB') + dxfPair(0, 'ENDSEC');
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'BLOCKS');
  out += dxfPair(0, 'BLOCK') + dxfPair(8, '0') + dxfPair(2, '*MODEL_SPACE');
  out += dxfPair(0, 'ENDBLK') + dxfPair(0, 'ENDSEC');
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES');
  const circleKinds = new Set(['sphere', 'cylinder', 'cone', 'torus']);
  for (const o of vis) {
    const layer = layerName(o.layer);
    if (circleKinds.has(o.kind)) {
      const d = dimensions(o);
      out += dxfPair(0, 'CIRCLE') + dxfPair(8, layer) + dxfPair(10, o.position[0].toFixed(6)) + dxfPair(20, o.position[2].toFixed(6)) + dxfPair(30, 0) + dxfPair(40, (Math.max(d[0], d[2]) / 2).toFixed(6));
    } else {
      const pts = yawCorners(o);
      out += dxfPair(0, 'LWPOLYLINE') + dxfPair(8, layer) + dxfPair(90, 4) + dxfPair(70, 1);
      for (const [x, y] of pts) out += dxfPair(10, x.toFixed(6)) + dxfPair(20, y.toFixed(6));
    }
  }
  for (const s of sketches) {
    const layer = layerName(s.layer);
    if (s.kind === 'line') {
      for (let i = 1; i < s.points.length; i += 1) {
        const a = s.points[i - 1], b = s.points[i];
        out += dxfPair(0, 'LINE') + dxfPair(8, layer) + dxfPair(10, a.x.toFixed(6)) + dxfPair(20, a.z.toFixed(6)) + dxfPair(30, 0) + dxfPair(11, b.x.toFixed(6)) + dxfPair(21, b.z.toFixed(6)) + dxfPair(31, 0);
      }
    } else if (s.kind === 'rectangle' && s.points.length >= 2) {
      const [a, b] = s.points;
      const pts: [number, number][] = [[Math.min(a.x, b.x), Math.min(a.z, b.z)], [Math.max(a.x, b.x), Math.min(a.z, b.z)], [Math.max(a.x, b.x), Math.max(a.z, b.z)], [Math.min(a.x, b.x), Math.max(a.z, b.z)]];
      out += dxfPair(0, 'LWPOLYLINE') + dxfPair(8, layer) + dxfPair(90, 4) + dxfPair(70, 1);
      for (const [x, y] of pts) out += dxfPair(10, x.toFixed(6)) + dxfPair(20, y.toFixed(6));
    } else if (s.kind === 'circle' && s.points.length) {
      out += dxfPair(0, 'CIRCLE') + dxfPair(8, layer) + dxfPair(10, s.points[0].x.toFixed(6)) + dxfPair(20, s.points[0].z.toFixed(6)) + dxfPair(30, 0) + dxfPair(40, (s.radius ?? 0).toFixed(6));
    } else {
      for (const pt of s.points) out += dxfPair(0, 'POINT') + dxfPair(8, layer) + dxfPair(10, pt.x.toFixed(6)) + dxfPair(20, pt.z.toFixed(6)) + dxfPair(30, 0);
    }
  }
  out += dxfPair(0, 'ENDSEC') + dxfPair(0, 'EOF');
  return out;
}

export interface DxfImport { sketches: SketchEntity[]; summary: string[]; unsupported: Record<string, number> }

interface DxfEntity { type: string; groups: [number, string][] }
function dxfEntities(text: string): DxfEntity[] {
  const lines = text.split(/\r?\n/);
  const pairs: [number, string][] = [];
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = Number.parseInt(lines[i].trim(), 10);
    if (Number.isFinite(code)) pairs.push([code, lines[i + 1]]);
  }
  const entities: DxfEntity[] = [];
  let inEntities = false;
  let current: DxfEntity | null = null;
  const flush = () => { if (current) entities.push(current); current = null; };
  for (const [code, value] of pairs) {
    const v = value.trim();
    if (code === 2 && v === 'ENTITIES') { inEntities = true; continue; }
    if (code === 0 && v === 'ENDSEC') { flush(); inEntities = false; continue; }
    if (!inEntities) continue;
    if (code === 0) { flush(); current = { type: v, groups: [] }; }
    else if (current) current.groups.push([code, value]);
  }
  flush();
  return entities;
}

/** Parse a DXF into GA1A sketches (plan Y → GA1A Z). Unsupported entities are
 *  counted in the conversion summary, never silently dropped (§9.2). */
export function parseDxf(text: string): DxfImport {
  const sketches: SketchEntity[] = [];
  const unsupported: Record<string, number> = {};
  const num = (e: DxfEntity, code: number, fallback = 0) => { const g = e.groups.find(([c]) => c === code); const n = g ? Number.parseFloat(g[1]) : NaN; return Number.isFinite(n) ? n : fallback; };
  const layerOf = (e: DxfEntity) => e.groups.find(([c]) => c === 8)?.[1]?.trim() || 'Sketch 1';
  const addLine = (a: SketchPoint, b: SketchPoint, layer: string) => { sketches.push(makeSketch('line', [a, b], { layer, name: `DXF line ${sketches.length + 1}` })); };
  for (const e of dxfEntities(text)) {
    if (e.type === 'LINE') {
      addLine({ x: num(e, 10), z: num(e, 20) }, { x: num(e, 11), z: num(e, 21) }, layerOf(e));
    } else if (e.type === 'CIRCLE') {
      sketches.push(makeSketch('circle', [{ x: num(e, 10), z: num(e, 20) }], { layer: layerOf(e), radius: Math.max(0.001, num(e, 40)), name: `DXF circle ${sketches.length + 1}` }));
    } else if (e.type === 'POINT') {
      sketches.push(makeSketch('point', [{ x: num(e, 10), z: num(e, 20) }], { layer: layerOf(e), name: `DXF point ${sketches.length + 1}` }));
    } else if (e.type === 'LWPOLYLINE') {
      const verts: SketchPoint[] = [];
      let pendingX: number | null = null;
      for (const [c, val] of e.groups) {
        if (c === 10) pendingX = Number.parseFloat(val);
        else if (c === 20 && pendingX !== null) { verts.push({ x: pendingX, z: Number.parseFloat(val) }); pendingX = null; }
      }
      const closed = e.groups.some(([c, val]) => c === 70 && (Number.parseInt(val, 10) & 1) === 1);
      if (closed && verts.length === 4) {
        const minX = Math.min(...verts.map((v) => v.x)), maxX = Math.max(...verts.map((v) => v.x));
        const minZ = Math.min(...verts.map((v) => v.z)), maxZ = Math.max(...verts.map((v) => v.z));
        sketches.push(makeSketch('rectangle', [{ x: minX, z: minZ }, { x: maxX, z: maxZ }], { layer: layerOf(e), name: `DXF rectangle ${sketches.length + 1}` }));
      } else {
        const segs = closed ? [...verts.map((v, i) => [v, verts[(i + 1) % verts.length]] as const)] : verts.slice(1).map((v, i) => [verts[i], v] as const);
        for (const [a, b] of segs) addLine(a, b, layerOf(e));
      }
    } else if (e.type !== 'ENDSEC' && e.type !== 'SEQEND') {
      unsupported[e.type] = (unsupported[e.type] ?? 0) + 1;
    }
    void num;
  }
  const uns = Object.entries(unsupported).map(([k, n]) => `${k} ×${n}`).join(', ');
  return {
    sketches,
    summary: [
      `DXF import: ${sketches.length} sketch entit${sketches.length === 1 ? 'y' : 'ies'} created (lines/rectangles/circles/points, metres).`,
      ...(uns ? [`Unsupported entities skipped: ${uns}.`] : ['No unsupported entities encountered.']),
      `Total sketch length ${sketches.reduce((n, s) => n + sketchLength(s), 0).toFixed(2)} m.`,
    ],
    unsupported,
  };
}

// --------------------------------------------------------------------- STEP

class StepWriter {
  lines: string[] = [];
  private n = 0;
  add(body: string): number { this.n += 1; this.lines.push(`#${this.n}=${body};`); return this.n; }
  ref(id: number): string { return `#${id}`; }
}

/**
 * Faceted STEP AP214 from the display tessellation (planar triangle faces,
 * MANIFOLD_SOLID_BREP per object). Honest scope: mesh-carrying interchange,
 * NOT precise B-rep — curved surfaces are faceted like STL. Precise STEP via
 * an OCCT-class kernel is ADR-0002's geometry-service milestone.
 */
export function buildStep(p: Ga1aProject, objects: SceneObject[]): string {
  const w = new StepWriter();
  const fmt = (n: number) => {
    const v = Math.abs(n) < 1e-9 ? 0 : n;
    return Number.isInteger(v) ? `${v}.` : String(v);
  };
  // Common context boilerplate (units: metre).
  const appCtx = w.add(`APPLICATION_CONTEXT('AP214IS')`);
  w.add(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotiv_design',2011,${w.ref(appCtx)})`);
  const pt = (x: number, y: number, z: number) => `CARTESIAN_POINT('',(${fmt(x)},${fmt(y)},${fmt(z)}))`;
  const originPt = w.add(pt(0, 0, 0));
  const zDir = w.add(`DIRECTION('',(0.,0.,1.))`);
  const xDir = w.add(`DIRECTION('',(1.,0.,0.))`);
  const axis = w.add(`AXIS2_PLACEMENT_3D('',${w.ref(originPt)},${w.ref(zDir)},${w.ref(xDir)})`);
  const lenUnit = w.add(`(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.METRE.))`);
  const angUnit = w.add(`(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT(.RADIAN.))`);
  const solUnit = w.add(`(NAMED_UNIT(*)SI_UNIT(.STERADIAN.)SOLID_ANGLE_UNIT())`);
  const unc = w.add(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${w.ref(lenUnit)},'distance_accuracy_value','Maximum Tolerance')`);
  const ctx = w.add(`(GLOBAL_UNCERTAINTY_MEASURE_WITH_UNIT(${w.ref(unc)})GLOBAL_UNIT_ASSIGNED_CONTEXT((${w.ref(lenUnit)},${w.ref(angUnit)},${w.ref(solUnit)}))REPRESENTATION_CONTEXT('Context #1','3D Context with UNIT and UNCERTAINTY'))`);

  const visible = objects.filter((o) => o.visible);
  for (const o of visible) {
    const geo = primitiveGeometry(o.kind, o.size).toNonIndexed();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const m = objectMatrix(o);
    const v = new THREE.Vector3();
    const pointIds = new Map<string, number>();
    const vertexIds = new Map<string, number>();
        const keyOf = (x: number, y: number, z: number) => `${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}`;
    const vertexFor = (p: THREE.Vector3): number => {
      const k = keyOf(p.x, p.y, p.z);
      let vid = vertexIds.get(k);
      if (!vid) {
        const pid = w.add(pt(p.x, p.y, p.z));
        vid = w.add(`VERTEX_POINT('',${w.ref(pid)})`);
        vertexIds.set(k, vid);
        void pointIds;
      }
      return vid;
    };
    const edgeStore = new Map<string, { id: number; from: number; to: number }>();
    const edgeFor = (a: number, b: number, pa: THREE.Vector3, pb: THREE.Vector3): { id: number; forward: boolean } => {
      const k = a < b ? `${a}-${b}` : `${b}-${a}`;
      const existing = edgeStore.get(k);
      if (existing) return { id: existing.id, forward: existing.from === a && existing.to === b };
      const d = pb.clone().sub(pa);
      const len = d.length() || 1;
      const dirId = w.add(`DIRECTION('',(${fmt(d.x / len)},${fmt(d.y / len)},${fmt(d.z / len)}))`);
      const pid = w.add(pt(pa.x, pa.y, pa.z));
      const vecId = w.add(`VECTOR('',${w.ref(dirId)},${fmt(len)})`);
      const lineId = w.add(`LINE('',${w.ref(pid)},${w.ref(vecId)})`);
      const eid = w.add(`EDGE_CURVE('',${w.ref(a)},${w.ref(b)},${w.ref(lineId)},.T.)`);
      edgeStore.set(k, { id: eid, from: a, to: b });
      return { id: eid, forward: true };
    };
    const faceIds: number[] = [];
    for (let f = 0; f < pos.count; f += 3) {
      const pts = [0, 1, 2].map((i) => { v.fromBufferAttribute(pos, f + i).applyMatrix4(m); return v.clone(); });
      const n = pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0]));
      if (n.lengthSq() < 1e-14) continue;
      n.normalize();
      const vids = pts.map(vertexFor);
      const oriented: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        const j = (i + 1) % 3;
        const e = edgeFor(vids[i], vids[j], pts[i], pts[j]);
        oriented.push(w.ref(w.add(`ORIENTED_EDGE('',*,*,${w.ref(e.id)},${e.forward ? '.T.' : '.F.'})`)));
      }
      const loopId = w.add(`EDGE_LOOP('',(${oriented.join(',')}))`);
      const boundId = w.add(`FACE_BOUND('',${w.ref(loopId)},.T.)`);
      // Reference direction: any vector perpendicular to the normal.
      const helper = Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
      const refDir = new THREE.Vector3().crossVectors(n, helper).normalize();
      const nId = w.add(`DIRECTION('',(${fmt(n.x)},${fmt(n.y)},${fmt(n.z)}))`);
      const rId = w.add(`DIRECTION('',(${fmt(refDir.x)},${fmt(refDir.y)},${fmt(refDir.z)}))`);
      const oPt = w.add(pt(pts[0].x, pts[0].y, pts[0].z));
      const plId = w.add(`AXIS2_PLACEMENT_3D('',${w.ref(oPt)},${w.ref(nId)},${w.ref(rId)})`);
      const planeId = w.add(`PLANE('',${w.ref(plId)})`);
      faceIds.push(w.add(`ADVANCED_FACE('',(${w.ref(boundId)}),${w.ref(planeId)},.T.)`));
    }
    geo.dispose();
    if (!faceIds.length) continue;
    const shellId = w.add(`CLOSED_SHELL('',(${faceIds.map((i) => w.ref(i)).join(',')}))`);
    const brepId = w.add(`MANIFOLD_SOLID_BREP('',${w.ref(shellId)})`);
    const repId = w.add(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${w.ref(brepId)},${w.ref(axis)}),${w.ref(ctx)})`);
    const prodId = w.add(`PRODUCT('${o.id}','${o.name.replace(/'/g, '')}','',())`);
    const formId = w.add(`PRODUCT_FORMATION('','',${w.ref(prodId)},.F.)`);
    const propDefId = w.add(`PROPERTY_DEFINITION('design','',${w.ref(formId)})`);
    w.add(`SHAPE_DEFINITION_REPRESENTATION(${w.ref(propDefId)},${w.ref(repId)})`);
  }

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('GA1A faceted STEP AP214 export — display tessellation, not precise B-rep'),'2;1');`,
    `FILE_NAME('${slug(p.name)}.stp','${new Date().toISOString()}',('GA1A'),(''),'GA1A','GA1A','');`,
    `FILE_SCHEMA(('AUTOMOTIVE_DESIGN {1 0 10303 214 4 0 1}'));`,
    'ENDSEC;',
    'DATA;',
  ].join('\n');
  return `${header}\n${w.lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

// --------------------------------------------------------------------- 3MF

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i += 1) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Stored (uncompressed) ZIP — valid for 3MF, no external dependencies. */
export function zipStored(entries: { name: string; data: Uint8Array }[]): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const u16 = (v: number) => new Uint8Array([v & 0xff, (v >> 8) & 0xff]);
  const u32 = (v: number) => new Uint8Array([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff, (v >>> 24) & 0xff]);
  const concat = (parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of parts) { out.set(x, p); p += x.length; } return out; };
  // Fixed DOS date: 2027-01-01 00:00:00 → time 0, date ((2027-1980)<<9)|(1<<5)|1
  const dosDate = (((2027 - 1980) << 9) | (1 << 5) | 1);
  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const crc = crc32(e.data);
    const local = concat([
      u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(dosDate),
      u32(crc), u32(e.data.length), u32(e.data.length), u16(nameBytes.length), u16(0),
      nameBytes, e.data,
    ]);
    chunks.push(local);
    central.push(concat([
      u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(dosDate),
      u32(crc), u32(e.data.length), u32(e.data.length), u16(nameBytes.length),
      u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBytes,
    ]));
    offset += local.length;
  }
  const centralBlob = concat(central);
  const end = concat([
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(centralBlob.length), u32(offset), u16(0),
  ]);
  return concat([...chunks, centralBlob, end]);
}

export function build3mf(p: Ga1aProject, objects: SceneObject[]): Uint8Array {
  const enc = new TextEncoder();
  const items: string[] = [];
  const meshes: string[] = [];
  let objectId = 1;
  for (const o of objects.filter((x) => x.visible)) {
    const geo = primitiveGeometry(o.kind, o.size).toNonIndexed();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const m = objectMatrix(o);
    const v = new THREE.Vector3();
    const verts: string[] = [];
    const tris: string[] = [];
    const indexByKey = new Map<string, number>();
    const idxFor = (pt: THREE.Vector3) => {
      const k = `${pt.x.toFixed(6)},${pt.y.toFixed(6)},${pt.z.toFixed(6)}`;
      let idx = indexByKey.get(k);
      if (idx === undefined) { idx = verts.length; indexByKey.set(k, idx); verts.push(`<vertex x="${pt.x.toFixed(6)}" y="${pt.y.toFixed(6)}" z="${pt.z.toFixed(6)}"/>`); }
      return idx;
    };
    for (let f = 0; f < pos.count; f += 3) {
      const ids = [0, 1, 2].map((i) => { v.fromBufferAttribute(pos, f + i).applyMatrix4(m); return idxFor(v); });
      tris.push(`<triangle v1="${ids[0]}" v2="${ids[1]}" v3="${ids[2]}"/>`);
    }
    geo.dispose();
    meshes.push(`<object id="${objectId}" name="${escXml(o.name)}" type="model"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>`);
    items.push(`<item objectid="${objectId}"/>`);
    objectId += 1;
  }
  const modelXml = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="meter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">GA1A — ${escXml(p.name)} (revision ${hashRevision(p)})</metadata><metadata name="Designer">GA1A</metadata><resources>${meshes.join('')}</resources><build>${items.join('')}</build></model>`;
  const typesXml = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`;
  const relsXml = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.xml" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
  return zipStored([
    { name: '[Content_Types].xml', data: enc.encode(typesXml) },
    { name: '_rels/.rels', data: enc.encode(relsXml) },
    { name: '3D/3dmodel.xml', data: enc.encode(modelXml) },
  ]);
}

// --------------------------------------------------------------------- IFC

/** Deterministic 22-char IFC compressed GUID from a seed string. */
export function ifcGuid(seed: string): string {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
  let h = 2166136261;
  const next = () => { h = Math.imul(h ^ (h >>> 13), 16777619) >>> 0; h ^= h >>> 7; h = Math.imul(h, 16777619) >>> 0; return h; };
  let out = '';
  let xh = 0;
  for (let i = 0; i < seed.length; i += 1) xh = (xh * 31 + seed.charCodeAt(i)) >>> 0;
  h = (h ^ xh) >>> 0;
  for (let i = 0; i < 22; i += 1) out += alphabet[next() % 64];
  return out;
}

const IFC_TYPE_BY_ROLE: [RegExp, string][] = [
  [/\bwall\b/i, 'IFCWALL'], [/\bslab|floor\b/i, 'IFCSLAB'], [/\bbeam\b/i, 'IFCBEAM'],
  [/\bcolumn\b/i, 'IFCCOLUMN'], [/\broof\b/i, 'IFCROOF'], [/\bdoor\b/i, 'IFCDOOR'],
  [/\bwindow|glazing\b/i, 'IFCWINDOW'],
];

export function ifcTypeFor(o: SceneObject): string {
  const hay = `${o.role ?? ''} ${o.name}`;
  for (const [re, t] of IFC_TYPE_BY_ROLE) if (re.test(hay)) return t;
  return 'IFCBUILDINGELEMENTPROXY';
}

/** IFC4 concept export: building-element proxies/walls/slabs with bounding
 *  geometry under Project→Site→Building→Storey. Honest scope label: this is
 *  not coordinated BIM (no joints, spaces or MEP systems). Lengths in mm
 *  (IFC SI mili-metre units); placements at storey origin, geometry centred
 *  via the bounding-box centre offset. */
export function buildIfc(p: Ga1aProject, objects: SceneObject[]): string {
  let n = 0;
  const lines: string[] = [];
  const e = (body: string) => { n += 1; lines.push(`#${n}=${body};`); return n; };
  const ref = (id: number) => `#${id}`;
  const str = (v: string) => `'${v.replace(/'/g, "")}'`;
  const pt = (x: number, y: number, z: number) => e(`IFCCARTESIANPOINT((${x.toFixed(6)},${y.toFixed(6)},${z.toFixed(6)}))`);
  const axis = (x: number, y: number, z: number) => {
    const pp = pt(x, y, z);
    const zAxis = e(`IFCDIRECTION((0.,0.,1.))`);
    const xAxis = e(`IFCDIRECTION((1.,0.,0.))`);
    return e(`IFCAXIS2PLACEMENT3D(${ref(pp)},${ref(zAxis)},${ref(xAxis)})`);
  };

  const person = e(`IFCPERSON($,'GA1A','','','','','',$)`);
  const org = e(`IFCORGANIZATION($,'GA1A','GA1A',$,$,$)`);
  const app = e(`IFCAPPLICATION($,'1.0',${str('GA1A')},'GA1A')`);
  const user = e(`IFCPERSONANDORGANIZATION(${ref(person)},${ref(org)},$)`);
  const epoch = Math.floor(Date.now() / 1000);
  const owner = e(`IFCOWNERHISTORY(${ref(user)},${ref(app)},$,.ADDED.,${epoch},${ref(user)},${ref(app)},${epoch})`);

  // Representation context (complex entity, the common IFC4 file pattern).
  const worldPt = pt(0, 0, 0);
  const wz = e(`IFCDIRECTION((0.,0.,1.))`);
  const wx = e(`IFCDIRECTION((1.,0.,0.))`);
  const worldAxis = e(`IFCAXIS2PLACEMENT3D(${ref(worldPt)},${ref(wz)},${ref(wx)})`);
  const ctx3d = e(`(IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(worldAxis)},$)IFCREPRESENTATIONCONTEXT('ID3','Model'))`);

  const lenU = e(`IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)`);
  const areaU = e(`IFCSIUNIT(*,.AREAUNIT.,.MAG.,.METRE.)`);
  const volU = e(`IFCSIUNIT(*,.VOLUMEUNIT.,.MAG.,.METRE.)`);
  const timeU = e(`IFCSIUNIT(*,.TIMEUNIT.,.KILO.,.SECOND.)`);
  const units = e(`IFCUNITASSIGNMENT((${ref(lenU)},${ref(areaU)},${ref(volU)},${ref(timeU)}))`);
  const rootPlacement = axis(0, 0, 0);

  const projectId = e(`IFCPROJECT('${ifcGuid(p.id)}',${ref(owner)},${str(p.name)},'','',$,$,${ref(units)},${ref(ctx3d)})`);
  const sitePlace = e(`IFCLOCALPLACEMENT(${ref(rootPlacement)},${ref(axis(0, 0, 0))})`);
  const siteId = e(`IFCSITE('${ifcGuid(p.id + ':site')}',${ref(owner)},'Site','',$,${ref(sitePlace)},$,$,.ELEMENT.,$, $,0.,$, $)`.replace(', $, $', ',$,$'));
  const bldPlace = e(`IFCLOCALPLACEMENT(${ref(sitePlace)},${ref(axis(0, 0, 0))})`);
  const bldId = e(`IFCBUILDING('${ifcGuid(p.id + ':bld')}',${ref(owner)},${str(p.name)},'','',${ref(bldPlace)},$,$,.ELEMENT.)`);
  const storeyPlace = e(`IFCLOCALPLACEMENT(${ref(bldPlace)},${ref(axis(0, 0, 0))})`);
  const storeyId = e(`IFCSTOREY('${ifcGuid(p.id + ':storey')}',${ref(owner)},'Level 0 ground','','',${ref(storeyPlace)},$,$,.ELEMENT.,0.)`);
  e(`IFCRELAGGREGATES('${ifcGuid(p.id + ':agg0')}',${ref(owner)},'ProjectAggregate','',${ref(projectId)},(${ref(siteId)}))`);
  e(`IFCRELAGGREGATES('${ifcGuid(p.id + ':agg1')}',${ref(owner)},'SiteAggregate','',${ref(siteId)},(${ref(bldId)}))`);
  e(`IFCRELAGGREGATES('${ifcGuid(p.id + ':agg2')}',${ref(owner)},'BuildingAggregate','',${ref(bldId)},(${ref(storeyId)}))`);

  const elementIds: number[] = [];
  for (const o of objects.filter((x) => x.visible)) {
    const d = dimensions(o);
    // Millimetres (file units). Centre offset places the box in world coords
    // because every placement above sits at the origin.
    const bbox = e(`IFCBOUNDINGBOX(${(d[0] * 1000).toFixed(3)},${(d[1] * 1000).toFixed(3)},${(d[2] * 1000).toFixed(3)},${(o.position[0] * 1000).toFixed(3)},${(o.position[1] * 1000).toFixed(3)},${(o.position[2] * 1000).toFixed(3)})`);
    const shape = e(`IFCSHAPEREPRESENTATION(${ref(ctx3d)},'Body','BoundingBox',(${ref(bbox)}))`);
    const prodShape = e(`IFCPRODUCTDEFINITIONSHAPE('','',(${ref(shape)}))`);
    const place = e(`IFCLOCALPLACEMENT(${ref(storeyPlace)},${ref(axis(0, 0, 0))})`);
    const type = ifcTypeFor(o);
    const gid = ifcGuid(o.id);
    const desc = `${o.kind} / ${o.material} / role ${o.role ?? 'component'}`;
    const eid = type === 'IFCBUILDINGELEMENTPROXY'
      ? e(`${type}('${gid}',${ref(owner)},${str(o.name)},${str(desc)},$,${ref(place)},${ref(prodShape)},'')`)
      : e(`${type}('${gid}',${ref(owner)},${str(o.name)},${str(desc)},$,${ref(place)},${ref(prodShape)})`);
    elementIds.push(eid);
    const mat = e(`IFCMATERIAL(${str(o.material)})`);
    e(`IFCRELASSOCIATESMATERIAL('${ifcGuid(o.id + ':mat')}',${ref(owner)},$,$,(${ref(eid)}),${ref(mat)})`);
    void profileForObject(o);
  }
  if (elementIds.length) e(`IFCRELAGGREGATES('${ifcGuid(p.id + ':aggE')}',${ref(owner)},'StoreyElements','',${ref(storeyId)},(${elementIds.map(ref).join(',')}))`);

  const header = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition','GA1A concept IFC export - bounding geometry, not coordinated BIM'),'2;1');`,
    `FILE_NAME('${slug(p.name)}.ifc','${new Date().toISOString()}',('GA1A'),(''),'GA1A','GA1A','');`,
    `FILE_SCHEMA(('IFC4'));`,
    'ENDSEC;',
    'DATA;',
  ].join('\n');
  return `${header}\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

// --------------------------------------------------------------------- PDF

const pdfEsc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Direct single-page vector PDF of the top plan (landscape A4 point space).
 *  Text is real PDF text (searchable), shapes are vector operators with the
 *  model colours. Origin: bottom-left; GA1A +X→right, +Z→down-page. */
export function buildPdf(p: Ga1aProject, objects: SceneObject[]): string {
  const vis = objects.filter((o) => o.visible);
  let minX = -4, maxX = 4, minZ = -4, maxZ = 4;
  for (const o of vis) { const d = dimensions(o); minX = Math.min(minX, o.position[0] - d[0] / 2); maxX = Math.max(maxX, o.position[0] + d[0] / 2); minZ = Math.min(minZ, o.position[2] - d[2] / 2); maxZ = Math.max(maxZ, o.position[2] + d[2] / 2); }
  const pad = 1; minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
  const W = 841.89, H = 595.28, margin = 48;
  const sx = (x: number) => margin + ((x - minX) / (maxX - minX)) * (W - margin * 2);
  const sy = (z: number) => H - margin - ((z - minZ) / (maxZ - minZ)) * (H - margin * 2 - 40);
  const scX = (W - margin * 2) / (maxX - minX), scZ = (H - margin * 2 - 40) / (maxZ - minZ);
  const rgb = (hex: string) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex); if (!m) return '0.5 g'; const n = parseInt(m[1], 16); return `${(((n >> 16) & 255) / 255).toFixed(3)} ${(((n >> 8) & 255) / 255).toFixed(3)} ${(n & 255) / 255} rg`; };
  let c = '1 1 1 rg\n0 0 841.89 595.28 re f\n';
  c += '0.9 0.92 0.95 RG\n0.5 w\n';
  for (let gx = Math.ceil(minX); gx <= maxX; gx += 1) c += `${sx(gx).toFixed(1)} ${margin + 40} m ${sx(gx).toFixed(1)} ${H - margin} l S\n`;
  for (let gz = Math.ceil(minZ); gz <= maxZ; gz += 1) c += `${margin} ${sy(gz).toFixed(1)} m ${W - margin} ${sy(gz).toFixed(1)} l S\n`;
  for (const o of vis) {
    const d = dimensions(o);
    const x = sx(o.position[0] - d[0] / 2), yTop = sy(o.position[2] - d[2] / 2);
    const wdt = d[0] * scX, hgt = d[2] * scZ;
    c += `${rgb(o.color)}\n${x.toFixed(1)} ${(yTop - hgt).toFixed(1)} ${Math.max(1, wdt).toFixed(1)} ${Math.max(1, hgt).toFixed(1)} re B\n`;
    c += `0 g\nBT /F1 8 Tf ${sx(o.position[0]).toFixed(1)} ${(yTop - hgt / 2 - 3).toFixed(1)} Td (${pdfEsc(o.name.slice(0, 40))}) Tj ET\n`;
  }
  c += `0 g\nBT /F1 16 Tf ${margin} ${H - 28} Td (GA1A - ${pdfEsc(p.name)} - Top plan) Tj ET\n`;
  c += `BT /F1 9 Tf ${margin} 26 Td (Concept PDF - not for construction or manufacture - revision ${hashRevision(p)} - ${new Date().toISOString().slice(0, 10)}) Tj ET\n`;

  const objs: string[] = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = '<< /Type /Pages /Kids [3 0 R] /Count 1 >>';
  objs[3] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`;
  objs[4] = `<< /Length ${c.length} >>\nstream\n${c}endstream`;
  objs[5] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i <= 5; i += 1) { offsets[i] = pdf.length; pdf += `${i} 0 obj\n${objs[i]}\nendobj\n`; }
  const xrefAt = pdf.length;
  pdf += `xref\n0 6\n0000000000 65535 f \n`;
  for (let i = 1; i <= 5; i += 1) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return pdf;
}
