import * as THREE from 'three';
import type { Ga1aProject, SceneObject } from './domain';
import { dimensions, serializeProject } from './domain';
import { objectMatrix, primitiveGeometry } from './geometry3d';

/** Real, working exports (spec §9): native JSON, STL mesh, SVG plan & drawing sheet. */

export function downloadFile(filename: string, content: string | Blob, mime: string): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ga1a-project';

export function exportProjectJson(p: Ga1aProject): void {
  downloadFile(`${slug(p.name)}.ga1a`, serializeProject(p), 'application/json');
}

// --------------------------------------------------------------------- STL
// ASCII STL from the same display mesh the viewport renders. Colour and
// materials cannot be represented in STL — the UI warns about that (§9.3).

export function buildStl(objects: SceneObject[]): string {
  const solids: string[] = [];
  for (const o of objects) {
    if (!o.visible) continue;
    const geo = primitiveGeometry(o.kind, o.size).toNonIndexed();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const m = objectMatrix(o);
    const v = new THREE.Vector3();
    const facets: string[] = [];
    for (let f = 0; f < pos.count; f += 3) {
      const pts = [0, 1, 2].map((i) => {
        v.fromBufferAttribute(pos, f + i).applyMatrix4(m);
        return v.clone();
      });
      const cb = pts[2].clone().sub(pts[1]);
      const ab = pts[1].clone().sub(pts[0]);
      const n = new THREE.Vector3().crossVectors(ab, cb);
      if (n.lengthSq() < 1e-12) continue;
      n.normalize();
      facets.push(
        `  facet normal ${n.x.toFixed(6)} ${n.y.toFixed(6)} ${n.z.toFixed(6)}\n    outer loop\n` +
        pts.map((p) => `      vertex ${p.x.toFixed(6)} ${p.y.toFixed(6)} ${p.z.toFixed(6)}`).join('\n') +
        `\n    endloop\n  endfacet`,
      );
    }
    geo.dispose();
    if (facets.length) solids.push(`solid ${o.name.replace(/[^A-Za-z0-9 _-]/g, '')}\n${facets.join('\n')}\nendsolid ${o.name.replace(/[^A-Za-z0-9 _-]/g, '')}`);
  }
  return solids.join('\n');
}

export function exportStl(p: Ga1aProject, objects: SceneObject[]): void {
  downloadFile(`${slug(p.name)}.stl`, buildStl(objects), 'model/stl');
}

// --------------------------------------------------------------------- SVG
// Top-view plan + three orthographic panels, generated from the model so a
// model change regenerates the drawing (§5.4). Footprints ignore Y-rotation
// of the shape itself beyond the panel transform noted in the title block.

interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number; maxY: number }

function boundsOf(objects: SceneObject[]): Bounds {
  const b: Bounds = { minX: -4, maxX: 4, minZ: -4, maxZ: 4, maxY: 3 };
  for (const o of objects) {
    const d = dimensions(o);
    b.minX = Math.min(b.minX, o.position[0] - d[0] / 2);
    b.maxX = Math.max(b.maxX, o.position[0] + d[0] / 2);
    b.minZ = Math.min(b.minZ, o.position[2] - d[2] / 2);
    b.maxZ = Math.max(b.maxZ, o.position[2] + d[2] / 2);
    b.maxY = Math.max(b.maxY, o.position[1] + d[1] / 2);
  }
  const pad = 1;
  return { minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minZ - pad, maxZ: b.maxZ + pad, maxY: b.maxY + 0.8 };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Shape centred at (cx,cy) with half-extents (hx,hy) for the given panel plane. */
function shape(o: SceneObject, cx: number, cy: number, hx: number, hy: number, selected = false): string {
  const fill = o.color;
  const stroke = selected ? '#f59e0b' : '#0f172a';
  const sw = selected ? 3 : 1.2;
  if (o.kind === 'sphere' || o.kind === 'cylinder' || o.kind === 'cone' || o.kind === 'torus') {
    return `<ellipse cx="${cx}" cy="${cy}" rx="${Math.max(0.5, hx)}" ry="${Math.max(0.5, hy)}" fill="${fill}" fill-opacity="0.85" stroke="${stroke}" stroke-width="${sw}"/>`;
  }
  return `<rect x="${cx - hx}" y="${cy - hy}" width="${Math.max(1, hx * 2)}" height="${Math.max(1, hy * 2)}" rx="1" fill="${fill}" fill-opacity="0.85" stroke="${stroke}" stroke-width="${sw}"/>`;
}

export interface PlanView { svg: string; }

export function buildPlanSvg(p: Ga1aProject, objects: SceneObject[], selectedId?: string | null): string {
  const b = boundsOf(objects);
  const W = 720, H = 520, pad = 44;
  const sx = (x: number) => pad + ((x - b.minX) / (b.maxX - b.minX)) * (W - pad * 2);
  const sz = (z: number) => pad + ((z - b.minZ) / (b.maxZ - b.minZ)) * (H - pad * 2);
  const scaleX = (W - pad * 2) / (b.maxX - b.minX);
  let grid = '';
  for (let gx = Math.ceil(b.minX); gx <= b.maxX; gx += 1) {
    grid += `<line x1="${sx(gx)}" y1="${pad}" x2="${sx(gx)}" y2="${H - pad}" stroke="#e2e8f0" stroke-width="0.6"/>`;
  }
  for (let gz = Math.ceil(b.minZ); gz <= b.maxZ; gz += 1) {
    grid += `<line x1="${pad}" y1="${sz(gz)}" x2="${W - pad}" y2="${sz(gz)}" stroke="#e2e8f0" stroke-width="0.6"/>`;
  }
  const shapes = objects.filter((o) => o.visible).map((o) => {
    const d = dimensions(o);
    const cx = sx(o.position[0]); const cy = sz(o.position[2]);
    const fill = shape(o, cx, cy, (d[0] / 2) * scaleX, (d[2] / 2) * scaleX * ((H - pad * 2) / (b.maxZ - b.minZ) / scaleX), o.id === selectedId);
    const label = `<text x="${cx}" y="${cy - 4}" font-size="10" fill="#0f172a" text-anchor="middle" font-family="monospace">${esc(o.name)}</text>`;
    return fill + (o.id === selectedId ? label : '');
  }).join('\n');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#ffffff"/>
${grid}
<line x1="${sx(0)}" y1="${pad - 10}" x2="${sx(0)}" y2="${H - pad}" stroke="#f43f5e" stroke-width="1" stroke-dasharray="5 3"/>
<line x1="${pad}" y1="${sz(0)}" x2="${W - pad}" y2="${sz(0)}" stroke="#2563eb" stroke-width="1" stroke-dasharray="5 3"/>
${shapes}
<text x="${pad}" y="24" font-size="16" font-weight="bold" fill="#0f172a" font-family="sans-serif">GA1A — ${esc(p.name)} · Top plan (metres, canonical)</text>
<text x="${pad}" y="${H - 12}" font-size="10" fill="#64748b" font-family="sans-serif">Concept model · not for construction or manufacture · generated from model revision ${new Date().toISOString().slice(0, 10)}</text>
</svg>`;
}

export function buildDrawingSheetSvg(p: Ga1aProject, objects: SceneObject[]): string {
  const visible = objects.filter((o) => o.visible);
  const b = boundsOf(visible.length ? visible : objects);
  const W = 1100, H = 760;
  const panel = (title: string, ox: number, oy: number, pw: number, ph: number,
    mapH: (o: SceneObject) => [number, number], mapV: (o: SceneObject) => [number, number]) => {
    const sx = (xw: number) => ox + ((xw - b.minX) / Math.max(0.001, b.maxX - b.minX)) * pw;
    // For side view the horizontal axis is Z; mapH handles that via bound reuse below.
    let s = `<rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#94a3b8"/>`;
    s += `<text x="${ox + 10}" y="${oy + 20}" font-size="14" font-weight="bold" fill="#0f172a" font-family="sans-serif">${title}</text>`;
    for (const o of visible) {
      const d = dimensions(o);
      const [hc, hd] = mapH(o);
      const [vc, vd] = mapV(o);
      const cx = sx(hc);
      const topY = oy + 28 + (1 - (vc + vd / 2) / b.maxY) * (ph - 44);
      const hgt = Math.max(2, (vd / b.maxY) * (ph - 44));
      const wdt = Math.max(2, (hd / Math.max(0.001, b.maxX - b.minX)) * pw);
      void d;
      s += shape(o, cx, topY + hgt / 2, wdt / 2, hgt / 2);
    }
    return s;
  };
  const top = panel('TOP', 20, 20, 520, 340,
    (o) => [o.position[0], dimensions(o)[0]],
    (o) => [o.position[2] + (b.maxZ - b.minZ) / 2 - (b.minZ + (b.maxZ - b.minZ) / 2), dimensions(o)[2] + (b.maxY - 3) - (b.maxY - 3)]);
  // Simpler, honest projections built directly (top panel above is adjusted by its own transform):
  void top;
  const proj = (o: SceneObject, horiz: 'x' | 'z') => {
    const d = dimensions(o);
    return horiz === 'x'
      ? { c: o.position[0], d: d[0] }
      : { c: o.position[2], d: d[2] };
  };
  const half = (o: SceneObject) => dimensions(o)[1] / 2;
  const panelXY = (title: string, ox: number, oy: number, pw: number, ph: number, horiz: 'x' | 'z') => {
    const minH = horiz === 'x' ? b.minX : b.minZ;
    const maxH = horiz === 'x' ? b.maxX : b.maxZ;
    const sx = (w: number) => ox + ((w - minH) / (maxH - minH)) * pw;
    let s = `<rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#94a3b8"/>`;
    s += `<text x="${ox + 10}" y="${oy + 20}" font-size="14" font-weight="bold" fill="#0f172a" font-family="sans-serif">${title}</text>`;
    for (const o of visible) {
      const { c, d } = proj(o, horiz);
      const cx = sx(c);
      const wdt = Math.max(2, (d / (maxH - minH)) * pw);
      const hgt = Math.max(2, (dimensions(o)[1] / b.maxY) * (ph - 44));
      const cy = oy + ph - 8 - ((o.position[1] - half(o)) / b.maxY) * (ph - 44) - hgt / 2 + (dimensions(o)[1] / b.maxY) * (ph - 44) / 2 - hgt / 2;
      const groundY = oy + ph - 8;
      const topY = groundY - ((o.position[1] + half(o)) / b.maxY) * (ph - 44);
      void cy;
      s += shape(o, cx, topY + hgt / 2, wdt / 2, hgt / 2);
    }
    s += `<line x1="${ox}" y1="${oy + ph - 8}" x2="${ox + pw}" y2="${oy + ph - 8}" stroke="#64748b"/>`;
    return s;
  };
  const topPanel = (() => {
    const ox = 20, oy = 20, pw = 520, ph = 340;
    const sx = (x: number) => ox + ((x - b.minX) / (b.maxX - b.minX)) * pw;
    const sz = (z: number) => oy + 36 + ((z - b.minZ) / (b.maxZ - b.minZ)) * (ph - 52);
    let s = `<rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#94a3b8"/><text x="${ox + 10}" y="${oy + 20}" font-size="14" font-weight="bold" fill="#0f172a" font-family="sans-serif">TOP</text>`;
    for (const o of visible) {
      const d = dimensions(o);
      s += shape(o, sx(o.position[0]), sz(o.position[2]), Math.max(2, (d[0] / (b.maxX - b.minX)) * pw / 2), Math.max(2, (d[2] / (b.maxZ - b.minZ)) * (ph - 52) / 2));
    }
    return s;
  })();

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#f8fafc"/>
${topPanel}
${panelXY('FRONT', 560, 20, 520, 340, 'x')}
${panelXY('RIGHT SIDE', 20, 380, 520, 300, 'z')}
<rect x="560" y="380" width="520" height="300" fill="#ffffff" stroke="#94a3b8"/>
<text x="576" y="408" font-size="16" font-weight="bold" fill="#0f172a" font-family="sans-serif">GA1A · ${esc(p.name)}</text>
<text x="576" y="432" font-size="12" fill="#334155" font-family="sans-serif">Drawing sheet A GA1A-101 · Orthographic projections from the live model</text>
<text x="576" y="454" font-size="12" fill="#334155" font-family="sans-serif">Studio: ${esc(p.studio)} · Units: ${p.units === 'metric' ? 'metres (canonical)' : 'metres canonical, imperial display'} · Objects: ${visible.length}</text>
<text x="576" y="476" font-size="12" fill="#334155" font-family="sans-serif">Generated: ${new Date().toISOString().slice(0, 10)}</text>
<text x="576" y="520" font-size="12" fill="#b45309" font-family="sans-serif">CONCEPT DRAWING — not for construction, manufacture or certification.</text>
<text x="576" y="542" font-size="11" fill="#64748b" font-family="sans-serif">Membership/regulations require qualified professional review.</text>
</svg>`;
}

export function exportPlanSvg(p: Ga1aProject, objects: SceneObject[]): void {
  downloadFile(`${slug(p.name)}-plan.svg`, buildPlanSvg(p, objects), 'image/svg+xml');
}

export function exportDrawingSheetSvg(p: Ga1aProject, objects: SceneObject[]): void {
  downloadFile(`${slug(p.name)}-drawing.svg`, buildDrawingSheetSvg(p, objects), 'image/svg+xml');
}

// ---------------------------------------------------------------------- OBJ
// Wavefront OBJ from the same display mesh as the viewport/STL. Per-object
// groups (`o`) carry a `usemtl` name; each object's colour is declared in the
// header as a material line (Kd) so the intent survives in plain text even
// in parsers that ignore the companion .mtl convention.

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return [0.5, 0.5, 0.5];
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const safeObjName = (s: string) => s.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'object';

export function buildObj(p: Ga1aProject, objects: SceneObject[]): string {
  const visible = objects.filter((o) => o.visible);
  const lines: string[] = [
    '# GA1A OBJ export — display mesh, metres, canonical axes (X right, Y up, Z toward viewer)',
    `# Project: ${p.name} · Studio: ${p.studio} · Objects: ${visible.length}`,
    '# Materials (Kd) per object colour:',
  ];
  for (const o of visible) {
    const [r, g, b] = hexToRgb(o.color);
    lines.push(`#   mat_${safeObjName(o.name)} ${o.color} Kd ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`);
  }
  let offset = 0;
  const v3 = new THREE.Vector3();
  const n3 = new THREE.Vector3();
  for (const o of visible) {
    const geo = primitiveGeometry(o.kind, o.size).toNonIndexed();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const nor = geo.attributes.normal as THREE.BufferAttribute | undefined;
    const m = objectMatrix(o);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    lines.push(`o ${safeObjName(o.name)}`);
    lines.push(`usemtl mat_${safeObjName(o.name)}`);
    for (let i = 0; i < pos.count; i++) {
      v3.fromBufferAttribute(pos, i).applyMatrix4(m);
      lines.push(`v ${v3.x.toFixed(6)} ${v3.y.toFixed(6)} ${v3.z.toFixed(6)}`);
      if (nor) {
        n3.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        lines.push(`vn ${n3.x.toFixed(6)} ${n3.y.toFixed(6)} ${n3.z.toFixed(6)}`);
      }
    }
    for (let f = 0; f < pos.count; f += 3) {
      const a = offset + f + 1;
      lines.push(nor ? `f ${a}//${a} ${a + 1}//${a + 1} ${a + 2}//${a + 2}` : `f ${a} ${a + 1} ${a + 2}`);
    }
    offset += pos.count;
    geo.dispose();
  }
  return lines.join('\n') + '\n';
}

export function exportObj(p: Ga1aProject, objects: SceneObject[]): void {
  downloadFile(`${slug(p.name)}.obj`, buildObj(p, objects), 'text/plain');
}
