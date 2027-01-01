import type { Ga1aProject, SceneObject } from './domain';
import { dimensions, formatLength, hashRevision } from './domain';
import { bomSchedule } from './analysis';
import { distanceBetweenPoints } from './analysis';

/**
 * Orthographic drawing generation (spec §4.10 Blueprint Studio, Realism
 * Guide §15): TOP / FRONT / RIGHT projections generated from the live model
 * with overall dimension chains, a title block, revision table, parts list
 * and general notes. Everything is derived from model geometry — no
 * fabricated dimensions. Footprints use unrotated width/depth (stated on the
 * sheet); dimension values are the model's own extents.
 */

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

function shape(o: SceneObject, cx: number, cy: number, hx: number, hy: number, selected = false): string {
  const stroke = selected ? '#d97706' : '#0f172a';
  const sw = selected ? 3 : 1.2;
  if (o.kind === 'sphere' || o.kind === 'cylinder' || o.kind === 'cone' || o.kind === 'torus') {
    return `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${Math.max(0.5, hx).toFixed(1)}" ry="${Math.max(0.5, hy).toFixed(1)}" fill="${esc(o.color)}" fill-opacity="0.85" stroke="${stroke}" stroke-width="${sw}"/>`;
  }
  return `<rect x="${(cx - hx).toFixed(1)}" y="${(cy - hy).toFixed(1)}" width="${Math.max(1, hx * 2).toFixed(1)}" height="${Math.max(1, hy * 2).toFixed(1)}" rx="1" fill="${esc(o.color)}" fill-opacity="0.85" stroke="${stroke}" stroke-width="${sw}"/>`;
}

/** Dimension line with end ticks and centred label. */
function hDim(x1: number, x2: number, y: number, label: string): string {
  return `<g stroke="#2563eb" stroke-width="1.1"><line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}"/>` +
    `<line x1="${x1}" y1="${y - 4}" x2="${x1}" y2="${y + 4}"/><line x1="${x2}" y1="${y - 4}" x2="${x2}" y2="${y + 4}"/></g>` +
    `<text x="${(x1 + x2) / 2}" y="${y - 5}" font-size="11" fill="#1d4ed8" text-anchor="middle" font-family="monospace">${esc(label)}</text>`;
}
function vDim(y1: number, y2: number, x: number, label: string): string {
  const cy = (y1 + y2) / 2;
  return `<g stroke="#2563eb" stroke-width="1.1"><line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}"/>` +
    `<line x1="${x - 4}" y1="${y1}" x2="${x + 4}" y1="${y1}"/><line x1="${x - 4}" y1="${y2}" x2="${x + 4}" y2="${y2}"/></g>` +
    `<text x="${x - 5}" y="${cy}" font-size="11" fill="#1d4ed8" text-anchor="middle" font-family="monospace" transform="rotate(-90 ${x - 5} ${cy})">${esc(label)}</text>`;
}

export function sketchesOverlay(p: Ga1aProject, sx: (x: number) => number, sz: (z: number) => number): string {
  let out = '';
  for (const sk of (p.sketches ?? []).filter((k) => k.visible)) {
    const pts = sk.points.map((pt) => `${sx(pt.x).toFixed(1)},${sz(pt.z).toFixed(1)}`).join(' ');
    if (sk.kind === 'line') out += `<polyline points="${pts}" fill="none" stroke="${esc(sk.color)}" stroke-width="2"/>`;
    else if (sk.kind === 'rectangle' && sk.points.length >= 2) {
      const [a, b] = sk.points;
      out += `<rect x="${sx(Math.min(a.x, b.x))}" y="${sz(Math.min(a.z, b.z))}" width="${Math.abs(sx(b.x) - sx(a.x))}" height="${Math.abs(sz(b.z) - sz(a.z))}" fill="none" stroke="${esc(sk.color)}" stroke-width="2"/>`;
    } else if (sk.kind === 'circle' && sk.points.length) {
      const r = Math.abs(sx(sk.points[0].x + (sk.radius ?? 0)) - sx(sk.points[0].x));
      out += `<circle cx="${sx(sk.points[0].x)}" cy="${sz(sk.points[0].z)}" r="${r}" fill="none" stroke="${esc(sk.color)}" stroke-width="2"/>`;
    } else if (sk.kind === 'symbol' && sk.points.length) {
      const cx = sx(sk.points[0].x), cy = sz(sk.points[0].z);
      out += `<path d="M ${cx} ${cy - 9} L ${cx + 9} ${cy} L ${cx} ${cy + 9} L ${cx - 9} ${cy} Z" fill="none" stroke="${esc(sk.color)}" stroke-width="2"/>` +
        `<text x="${cx + 12}" y="${cy + 4}" font-size="10" fill="${esc(sk.color)}" font-family="monospace">${esc(sk.symbol ?? sk.name)}${sk.net ? ` · ${esc(sk.net)}` : ''}</text>`;
    } else if (sk.kind === 'point' && sk.points.length) {
      const cx = sx(sk.points[0].x), cy = sz(sk.points[0].z);
      out += `<path d="M ${cx - 6} ${cy} H ${cx + 6} M ${cx} ${cy - 6} V ${cy + 6}" stroke="${esc(sk.color)}" stroke-width="2"/>`;
    }
  }
  for (const m of p.measurements ?? []) {
    const ax = sx(m.a[0]), ay = sz(m.a[2]), bx = sx(m.b[0]), by = sz(m.b[2]);
    out += `<g stroke="#b45309" stroke-width="1.6" stroke-dasharray="6 3"><line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"/></g>` +
      `<circle cx="${ax}" cy="${ay}" r="3.5" fill="#b45309"/><circle cx="${bx}" cy="${by}" r="3.5" fill="#b45309"/>` +
      `<text x="${(ax + bx) / 2}" y="${(ay + by) / 2 - 6}" font-size="11" fill="#92400e" text-anchor="middle" font-family="monospace">${esc(m.label)} ${formatLength(distanceBetweenPoints(m.a, m.b), p.units)}</text>`;
  }
  return out;
}

export function buildPlanSvg(p: Ga1aProject, objects: SceneObject[], selectedId?: string | null): string {
  const b = boundsOf(objects);
  const W = 720, H = 540, pad = 46;
  const sx = (x: number) => pad + ((x - b.minX) / (b.maxX - b.minX)) * (W - pad * 2);
  const sz = (z: number) => pad + ((z - b.minZ) / (b.maxZ - b.minZ)) * (H - pad * 2);
  const scaleX = (W - pad * 2) / (b.maxX - b.minX);
  const scaleZ = (H - pad * 2) / (b.maxZ - b.minZ);
  let grid = '';
  for (let gx = Math.ceil(b.minX); gx <= b.maxX; gx += 1) grid += `<line x1="${sx(gx)}" y1="${pad}" x2="${sx(gx)}" y2="${H - pad}" stroke="#e2e8f0" stroke-width="0.6"/>`;
  for (let gz = Math.ceil(b.minZ); gz <= b.maxZ; gz += 1) grid += `<line x1="${pad}" y1="${sz(gz)}" x2="${W - pad}" y2="${sz(gz)}" stroke="#e2e8f0" stroke-width="0.6"/>`;
  const shapes = objects.filter((o) => o.visible).map((o) => {
    const d = dimensions(o);
    const cx = sx(o.position[0]), cy = sz(o.position[2]);
    const el = shape(o, cx, cy, (d[0] / 2) * scaleX, (d[2] / 2) * scaleZ, o.id === selectedId);
    const label = `<text x="${cx}" y="${cy - 4}" font-size="10" fill="#0f172a" text-anchor="middle" font-family="monospace">${esc(o.name)}</text>`;
    return el + (o.id === selectedId ? label : '');
  }).join('\n');
  const totalW = b.maxX - 1 - (b.minX + 1), totalD = b.maxZ - 1 - (b.minZ + 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#ffffff"/>
${grid}
<line x1="${sx(0)}" y1="${pad - 10}" x2="${sx(0)}" y2="${H - pad}" stroke="#f43f5e" stroke-width="1" stroke-dasharray="5 3"/>
<line x1="${pad}" y1="${sz(0)}" x2="${W - pad}" y2="${sz(0)}" stroke="#2563eb" stroke-width="1" stroke-dasharray="5 3"/>
${shapes}
${sketchesOverlay(p, sx, sz)}
${hDim(sx(b.minX + 1), sx(b.maxX - 1), H - 26, `Overall ${formatLength(totalW, p.units)}`)}
${vDim(sz(b.minZ + 1), sz(b.maxZ - 1), W - 18, `Overall ${formatLength(totalD, p.units)}`)}
<text x="${pad}" y="24" font-size="16" font-weight="bold" fill="#0f172a" font-family="sans-serif">GA1A — ${esc(p.name)} · Top plan (${p.units === 'metric' ? 'metres' : 'metres canonical, imperial display'})</text>
<text x="${pad}" y="${H - 8}" font-size="10" fill="#64748b" font-family="sans-serif">Concept model · not for construction or manufacture · footprints ignore yaw · revision ${hashRevision(p)} · ${new Date().toISOString().slice(0, 10)}</text>
</svg>`;
}

export function buildDrawingSheetSvg(p: Ga1aProject, objects: SceneObject[]): string {
  const visible = objects.filter((o) => o.visible);
  const b = boundsOf(visible.length ? visible : objects);
  const W = 1100, H = 800;
  const title = (ox: number, oy: number, t: string, pw: number) =>
    `<rect x="${ox}" y="${oy}" width="${pw}" height="330" fill="#ffffff" stroke="#94a3b8"/><text x="${ox + 10}" y="${oy + 20}" font-size="14" font-weight="bold" fill="#0f172a" font-family="sans-serif">${t}</text>`;

  // TOP panel (520×330 at 20,20)
  const topPanel = (() => {
    const ox = 20, oy = 20, pw = 520, ph = 330;
    const sx = (x: number) => ox + ((x - b.minX) / (b.maxX - b.minX)) * pw;
    const sz = (z: number) => oy + 34 + ((z - b.minZ) / (b.maxZ - b.minZ)) * (ph - 62);
    let s = title(ox, oy, 'TOP', pw);
    for (const o of visible) {
      const d = dimensions(o);
      s += shape(o, sx(o.position[0]), sz(o.position[2]), Math.max(2, (d[0] / (b.maxX - b.minX)) * pw / 2), Math.max(2, (d[2] / (b.maxZ - b.minZ)) * (ph - 62) / 2));
    }
    s += sketchesOverlay(p, sx, sz);
    s += hDim(sx(b.minX + 1), sx(b.maxX - 1), oy + ph - 12, formatLength(b.maxX - b.minX - 2, p.units));
    s += vDim(sz(b.minZ + 1), sz(b.maxZ - 1), ox + pw - 14, formatLength(b.maxZ - b.minZ - 2, p.units));
    return s;
  })();

  const elevPanel = (label: string, ox: number, oy: number, pw: number, ph: number, horiz: 'x' | 'z') => {
    const minH = horiz === 'x' ? b.minX : b.minZ;
    const maxH = horiz === 'x' ? b.maxX : b.maxZ;
    const sx = (w: number) => ox + ((w - minH) / (maxH - minH)) * pw;
    const groundY = oy + ph - 22;
    const topY = oy + 34;
    const yOf = (y: number) => groundY - ((y) / b.maxY) * (groundY - topY);
    let s = `<rect x="${ox}" y="${oy}" width="${pw}" height="${ph}" fill="#ffffff" stroke="#94a3b8"/><text x="${ox + 10}" y="${oy + 20}" font-size="14" font-weight="bold" fill="#0f172a" font-family="sans-serif">${label}</text>`;
    for (const o of visible) {
      const d = dimensions(o);
      const c = horiz === 'x' ? o.position[0] : o.position[2];
      const hd = horiz === 'x' ? d[0] : d[2];
      const cx = sx(c);
      const wdt = Math.max(2, (hd / (maxH - minH)) * pw);
      const yTop = yOf(o.position[1] + d[1] / 2), yBot = yOf(o.position[1] - d[1] / 2);
      s += shape(o, cx, (yTop + yBot) / 2, wdt / 2, Math.max(1, Math.abs(yBot - yTop) / 2));
    }
    s += `<line x1="${ox}" y1="${groundY}" x2="${ox + pw}" y2="${groundY}" stroke="#64748b"/>`;
    s += hDim(sx(minH + 1), sx(maxH - 1), oy + ph - 8, formatLength(maxH - minH - 2, p.units));
    s += vDim(topY, groundY, ox + pw - 14, formatLength(b.maxY - 0.8, p.units));
    return s;
  };

  const pxPerM = 520 / Math.max(0.001, b.maxX - b.minX);
  const mmPerMOnPaper = pxPerM * (297 / 1100); // sheet units → A4 landscape mm
  const scaleN = Math.max(1, Math.round(1000 / Math.max(0.001, mmPerMOnPaper)));
  const bom = bomSchedule(objects);
  const rev = `C-${String(p.checkpoints.length + 1).padStart(3, '0')}`;
  const revRows = [...p.checkpoints].slice(-4).map((c, i) => `REV ${p.checkpoints.length - Math.min(3, p.checkpoints.length - 1) + i} · ${esc(c.label)} · ${c.at.slice(0, 10)}${c.message ? ` · ${esc(c.message)}` : ''}`).join('\n');
  const bomRows = bom.slice(0, 8).map((r, i) => `${i + 1}. ${esc(r.item)} ×${r.count} [${esc(r.example)}]`).join('\n');
  const notesPanel = `<rect x="560" y="370" width="520" height="330" fill="#ffffff" stroke="#94a3b8"/>
<text x="576" y="396" font-size="16" font-weight="bold" fill="#0f172a" font-family="sans-serif">GA1A · ${esc(p.name)}</text>
<text x="576" y="418" font-size="12" fill="#334155" font-family="sans-serif">Sheet GA1A-101 · Rev ${rev} · hash ${hashRevision(p)}</text>
<text x="576" y="438" font-size="12" fill="#334155" font-family="sans-serif">Studio: ${esc(p.studio)} · Units: ${p.units === 'metric' ? 'metres' : 'm canonical / ft display'} · Objects: ${visible.length}</text>
<text x="576" y="458" font-size="12" fill="#334155" font-family="sans-serif">Scale approx. 1:${scaleN} (fit-to-sheet) · Generated ${new Date().toISOString().slice(0, 10)} by ${esc(p.ownerId ? 'project owner' : 'GA1A')}</text>
<text x="576" y="482" font-size="12" font-weight="bold" fill="#0f172a" font-family="sans-serif">REVISION TABLE</text>
<text x="576" y="500" font-size="11" fill="#334155" font-family="monospace">${esc(revRows || '— no checkpoints yet —')}</text>
<text x="576" y="544" font-size="12" font-weight="bold" fill="#0f172a" font-family="sans-serif">PARTS LIST (BOM, top ${Math.min(8, bom.length)})</text>
<text x="576" y="562" font-size="11" fill="#334155" font-family="monospace">${esc(bomRows || '— empty model —')}</text>
<text x="576" y="642" font-size="12" font-weight="bold" fill="#0f172a" font-family="sans-serif">GENERAL NOTES</text>
<text x="576" y="660" font-size="11" fill="#334155" font-family="sans-serif">1. CONCEPT DRAWING — not for construction, manufacture or certification.</text>
<text x="576" y="678" font-size="11" fill="#334155" font-family="sans-serif">2. Dimensions are model extents (unrotated footprints); verify on site.</text>
<text x="576" y="696" font-size="11" fill="#b45309" font-family="sans-serif">3. Tolerances/compliance require qualified professional review.</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
<rect width="${W}" height="${H}" fill="#f8fafc"/>
${topPanel}
${elevPanel('FRONT', 560, 20, 520, 330, 'x')}
${elevPanel('RIGHT SIDE', 20, 370, 520, 330, 'z')}
${notesPanel}
</svg>`;
}
