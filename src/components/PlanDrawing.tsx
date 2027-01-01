import { useMemo, type ReactElement } from 'react';
import { Printer } from 'lucide-react';
import type { Ga1aProject, SceneObject } from '../lib/domain';
import { dimensions, formatLength } from '../lib/domain';
import { buildDrawingSheetSvg, downloadFile, exportDrawingSheetSvg } from '../lib/exporters';
import { sketchesOverlay } from '../lib/drawing';
import { buildPdf } from '../lib/cadFormats';
import { useGa1a } from '../lib/store';

/**
 * 2D plan view — a live, clickable projection of the same model (§5.4).
 * Clicking a footprint selects the object in 3D and in the tree.
 */
export function PlanView({ project, objects, selectedId, selectedIds }: { project: Ga1aProject; objects: SceneObject[]; selectedId: string | null; selectedIds?: string[] }) {
  const select = useGa1a((s) => s.select);
  const bounds = useMemo(() => {
    const b = { minX: -5, maxX: 5, minZ: -5, maxZ: 5 };
    for (const o of objects) {
      const d = dimensions(o);
      b.minX = Math.min(b.minX, o.position[0] - d[0] / 2);
      b.maxX = Math.max(b.maxX, o.position[0] + d[0] / 2);
      b.minZ = Math.min(b.minZ, o.position[2] - d[2] / 2);
      b.maxZ = Math.max(b.maxZ, o.position[2] + d[2] / 2);
    }
    return b;
  }, [objects]);

  const W = 900, H = 620, pad = 50;
  const sx = (x: number) => pad + ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * (W - pad * 2);
  const sz = (z: number) => pad + ((z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * (H - pad * 2);
  const scaleX = (W - pad * 2) / (bounds.maxX - bounds.minX);
  const scaleZ = (H - pad * 2) / (bounds.maxZ - bounds.minZ);

  const gridLines: ReactElement[] = [];
  for (let gx = Math.ceil(bounds.minX); gx <= bounds.maxX; gx += 1) {
    gridLines.push(<line key={`gx${gx}`} x1={sx(gx)} y1={pad} x2={sx(gx)} y2={H - pad} stroke="#1e293b" strokeWidth="0.7" />);
  }
  for (let gz = Math.ceil(bounds.minZ); gz <= bounds.maxZ; gz += 1) {
    gridLines.push(<line key={`gz${gz}`} x1={pad} y1={sz(gz)} x2={W - pad} y2={sz(gz)} stroke="#1e293b" strokeWidth="0.7" />);
  }

  return (
    <div className="plan-wrap">
      <div className="plan-head">
        <div>
          <strong>Top plan — {project.name}</strong>
          <span> Live projection of the 3D model · grid = 1 metre · click to select · Shift-click for multi-select · span {formatLength(bounds.maxX - bounds.minX, project.units)} × {formatLength(bounds.maxZ - bounds.minZ, project.units)}</span>
        </div>
        <span className="pill">{objects.filter((o) => o.visible).length} visible</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="plan-svg" role="img" aria-label="Top-down plan of the model">
        <rect x={0} y={0} width={W} height={H} fill="#0b1220" />
        {gridLines}
        <line x1={sx(0)} y1={pad - 8} x2={sx(0)} y2={H - pad} stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="6 4" />
        <line x1={pad} y1={sz(0)} x2={W - pad} y2={sz(0)} stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="6 4" />
        <text x={sx(0) + 6} y={pad + 4} fill="#fda4af" fontSize="13" fontFamily="monospace">X=0</text>
        <text x={pad + 4} y={sz(0) - 6} fill="#7dd3fc" fontSize="13" fontFamily="monospace">Z=0</text>
        {objects.filter((o) => o.visible).map((o) => {
          const d = dimensions(o);
          const cx = sx(o.position[0]);
          const cy = sz(o.position[2]);
          const rx = Math.max(5, (d[0] / 2) * scaleX);
          const rz = Math.max(5, (d[2] / 2) * scaleZ);
          const selected = o.id === selectedId || (selectedIds?.includes(o.id) ?? false);
          const common = {
            fill: o.color,
            fillOpacity: selected ? 0.95 : 0.65,
            stroke: selected ? '#fbbf24' : '#e2e8f0',
            strokeWidth: selected ? 4 : 1.4,
            style: { cursor: 'pointer' } as const,
            onClick: (e: React.MouseEvent) => select(o.id, { additive: e.shiftKey || e.metaKey || e.ctrlKey }),
          };
          return (
            <g key={o.id}>
              {o.kind === 'box' || o.kind === 'plane' ? (
                <rect x={cx - rx} y={cy - rz} width={rx * 2} height={rz * 2} rx="3" {...common} />
              ) : (
                <ellipse cx={cx} cy={cy} rx={rx} ry={rz} {...common} />
              )}
              <text x={cx} y={cy + (selected ? rz + 16 : 4)} textAnchor="middle" fill={selected ? '#fde68a' : '#cbd5e1'} fontSize={selected ? 14 : 11} fontFamily="monospace" style={{ pointerEvents: 'none' }}>
                {o.name}
              </text>
            </g>
          );
        })}
        <g dangerouslySetInnerHTML={{ __html: sketchesOverlay(project, sx, sz) }} />
        {objects.some((o) => o.visible) || <text x={W / 2} y={H / 2} textAnchor="middle" fill="#94a3b8" fontSize="18">No visible objects — add one from the palette.</text>}
      </svg>
      <p className="fineprint">Footprints use each object's unrotated width/depth. For a dimensioned, printable sheet use the Drawing tab.</p>
    </div>
  );
}

/** Orthographic drawing sheet generated from the live model (spec §4.10). */
export function DrawingView({ project, objects }: { project: Ga1aProject; objects: SceneObject[] }) {
  const svg = useMemo(() => buildDrawingSheetSvg(project, objects), [project, objects]);
  return (
    <div className="plan-wrap">
      <div className="plan-head">
        <div>
          <strong>Drawing sheet — {project.name}</strong>
          <span> Top / Front / Right projections regenerated from the model on every change</span>
        </div>
        <div className="row-gap">
          <button className="btn ghost" onClick={() => exportDrawingSheetSvg(project, objects)}>
            Download SVG
          </button>
          <button className="btn ghost" onClick={() => { downloadFile(`${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ga1a'}-plan.pdf`, buildPdf(project, objects), 'application/pdf'); useGa1a.getState().logMsg('Exported direct vector PDF (top plan).', 'success'); }}>
            Download PDF
          </button>
          <button className="btn primary" onClick={() => window.print()}>
            <Printer size={16} /> Print / PDF
          </button>
        </div>
      </div>
      <div className="drawing-sheet printable" dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="fineprint">Concept drawing — not for construction, manufacture, or certification. “Download PDF” writes a vector PDF directly; “Print / PDF” uses your browser's print dialog (Save as PDF) for the full sheet.</p>
    </div>
  );
}
