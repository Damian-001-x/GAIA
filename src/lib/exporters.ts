import * as THREE from 'three';
import type { Ga1aProject, SceneObject } from './domain';
import { serializeProject } from './domain';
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

export { buildPlanSvg, buildDrawingSheetSvg } from './drawing';
import { buildPlanSvg, buildDrawingSheetSvg } from './drawing';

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
