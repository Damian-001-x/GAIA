import { useMemo, useRef, useState } from 'react';
import { Circle, Download, Eye, EyeOff, Lock, MousePointer2, Pentagon, PenLine, Plus, Square, Trash2, Unlock, Zap } from 'lucide-react';
import type { Ga1aProject, SketchEntity, SketchPoint } from '../lib/domain';
import { dimensions, formatLength } from '../lib/domain';
import { useGa1a } from '../lib/store';
import { ELECTRICAL_SYMBOLS, makeSketch, sketchBounds, sketchLength, suggestConstraints } from '../lib/sketch';

/**
 * Interactive 2D sketch canvas (spec §14.2 "Basic 2D drawing canvas", §4.3
 * Mechanical sketching, §4.7 Electrical schematic canvas). Grid = 1 metre,
 * clicks snap to the project snap step (toggleable). Entities are exact plan
 * coordinates stored in the project — the same points drive the Plan tab,
 * drawing sheets, DXF export and extrusion to 3D.
 */
type Tool = 'select' | 'point' | 'line' | 'rectangle' | 'circle' | 'symbol' | 'wire';

export default function SketchCanvas({ project }: { project: Ga1aProject }) {
  const st = useGa1a.getState;
  const snapOn = useGa1a((s) => s.snap);
  const snapStep = (() => { const c = project.customisation; return c?.snapStep ?? 0.25; })();
  const [tool, setTool] = useState<Tool>('line');
  const [pending, setPending] = useState<SketchPoint[]>([]);
  const [selectedSketchId, setSelectedSketchId] = useState<string | null>(null);
  const [symbol, setSymbol] = useState('motor');
  const [net, setNet] = useState('NET-1');
  const [layer, setLayer] = useState('Sketch 1');
  const [extrudeH, setExtrudeH] = useState(0.6);
  const svgRef = useRef<SVGSVGElement>(null);

  const sketches = project.sketches ?? [];
  const bounds = useMemo(() => {
    const b = sketchBounds(sketches);
    for (const o of project.objects) {
      const d = dimensions(o);
      b.minX = Math.min(b.minX, o.position[0] - d[0] / 2); b.maxX = Math.max(b.maxX, o.position[0] + d[0] / 2);
      b.minZ = Math.min(b.minZ, o.position[2] - d[2] / 2); b.maxZ = Math.max(b.maxZ, o.position[2] + d[2] / 2);
    }
    const pad = 1.5;
    return { minX: b.minX - pad, maxX: b.maxX + pad, minZ: b.minZ - pad, maxZ: b.maxZ + pad };
  }, [project, sketches]);

  const W = 920, H = 600, pad = 46;
  const sx = (x: number) => pad + ((x - bounds.minX) / (bounds.maxX - bounds.minX)) * (W - pad * 2);
  const sz = (z: number) => pad + ((z - bounds.minZ) / (bounds.maxZ - bounds.minZ)) * (H - pad * 2);
  const toWorld = (ev: React.MouseEvent): SketchPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    const px = rect ? ((ev.clientX - rect.left) / rect.width) * W : 0;
    const py = rect ? ((ev.clientY - rect.top) / rect.height) * H : 0;
    const wx = bounds.minX + ((px - pad) / (W - pad * 2)) * (bounds.maxX - bounds.minX);
    const wz = bounds.minZ + ((py - pad) / (H - pad * 2)) * (bounds.maxZ - bounds.minZ);
    const snap = (v: number) => (snapOn ? Math.round(v / snapStep) * snapStep : v);
    return { x: snap(wx), z: snap(wz) };
  };

  const snapToSymbol = (pt: SketchPoint): SketchPoint => {
    let best: SketchPoint | null = null;
    let bestD = 0.7;
    for (const s of sketches.filter((k) => k.kind === 'symbol' && k.visible)) {
      const p = s.points[0];
      const d = Math.hypot(p.x - pt.x, p.z - pt.z);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best ?? pt;
  };

  const onCanvasClick = (ev: React.MouseEvent) => {
    const pt = toWorld(ev);
    if (tool === 'select') { setPending([]); return; }
    if (tool === 'point') {
      st().addSketch(makeSketch('point', [pt], { layer }));
      return;
    }
    if (tool === 'symbol') {
      const id = st().addSketch(makeSketch('symbol', [pt], { layer, symbol, net: net.trim() || undefined, role: 'electrical', name: `${symbol} ${sketches.filter((s) => s.symbol === symbol).length + 1}` }));
      setSelectedSketchId(id);
      return;
    }
    if (tool === 'wire') {
      const snapped = snapToSymbol(pt);
      const next = [...pending, snapped];
      if (next.length >= 2) {
        st().addSketch(makeSketch('line', next, { layer, net: net.trim() || undefined, role: 'routing', name: `Wire ${net.trim() || ''}`.trim() }));
        setPending([]);
      } else setPending(next);
      return;
    }
    const next = [...pending, pt];
    if (tool === 'line' && next.length >= 2) {
      st().addSketch(makeSketch('line', next, { layer }));
      setPending([]);
    } else if (tool === 'rectangle' && next.length >= 2) {
      st().addSketch(makeSketch('rectangle', next, { layer }));
      setPending([]);
    } else if (tool === 'circle' && next.length >= 2) {
      const r = Math.max(0.02, Math.hypot(next[1].x - next[0].x, next[1].z - next[0].z));
      st().addSketch(makeSketch('circle', [next[0]], { layer, radius: r }));
      setPending([]);
    } else setPending(next);
  };

  const selected = sketches.find((s) => s.id === selectedSketchId) ?? null;
  const gridLines: React.ReactElement[] = [];
  for (let gx = Math.ceil(bounds.minX); gx <= bounds.maxX; gx += 1) gridLines.push(<line key={`x${gx}`} x1={sx(gx)} y1={pad} x2={sx(gx)} y2={H - pad} stroke="#1e293b" strokeWidth="0.7" />);
  for (let gz = Math.ceil(bounds.minZ); gz <= bounds.maxZ; gz += 1) gridLines.push(<line key={`z${gz}`} x1={pad} y1={sz(gz)} x2={W - pad} y2={sz(gz)} stroke="#1e293b" strokeWidth="0.7" />);

  const renderSketch = (s: SketchEntity) => {
    const isSel = s.id === selectedSketchId;
    const stroke = isSel ? '#fbbf24' : s.color;
    const common = { stroke, strokeWidth: isSel ? 3 : 2, fill: 'none', opacity: s.visible ? 1 : 0.25, style: { cursor: 'pointer' } as const, onClick: (e: React.MouseEvent) => { e.stopPropagation(); setSelectedSketchId(s.id); if (tool !== 'select') setTool('select'); } };
    if (s.kind === 'line') return <polyline key={s.id} points={s.points.map((p) => `${sx(p.x)},${sz(p.z)}`).join(' ')} {...common} />;
    if (s.kind === 'rectangle' && s.points.length >= 2) {
      const [a, b] = s.points;
      return <rect key={s.id} x={sx(Math.min(a.x, b.x))} y={sz(Math.min(a.z, b.z))} width={Math.abs(sx(b.x) - sx(a.x))} height={Math.abs(sz(b.z) - sz(a.z))} {...common} />;
    }
    if (s.kind === 'circle' && s.points.length) {
      const r = Math.abs(sx(s.points[0].x + (s.radius ?? 0)) - sx(s.points[0].x));
      return <circle key={s.id} cx={sx(s.points[0].x)} cy={sz(s.points[0].z)} r={r} {...common} />;
    }
    if (s.kind === 'symbol' && s.points.length) {
      const cx = sx(s.points[0].x), cy = sz(s.points[0].z);
      return (
        <g key={s.id} opacity={s.visible ? 1 : 0.25} style={{ cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); setSelectedSketchId(s.id); setTool('select'); }}>
          <path d={`M ${cx} ${cy - 11} L ${cx + 11} ${cy} L ${cx} ${cy + 11} L ${cx - 11} ${cy} Z`} fill="#0b1220" stroke={stroke} strokeWidth={isSel ? 3 : 2} />
          <text x={cx + 15} y={cy + 4} fill={stroke} fontSize="12" fontFamily="monospace">{s.symbol}{s.net ? ` · ${s.net}` : ''}</text>
        </g>
      );
    }
    const p = s.points[0];
    if (!p) return null;
    const cx = sx(p.x), cy = sz(p.z);
    return <path key={s.id} d={`M ${cx - 7} ${cy} H ${cx + 7} M ${cx} ${cy - 7} V ${cy + 7}`} stroke={stroke} strokeWidth="2" style={{ cursor: 'pointer' }} onClick={(e) => { e.stopPropagation(); setSelectedSketchId(s.id); setTool('select'); }} />;
  };

  const ghost = (() => {
    if (!pending.length) return null;
    const pts = pending.map((p) => `${sx(p.x)},${sz(p.z)}`).join(' ');
    if (tool === 'circle' && pending.length === 1) return <circle cx={sx(pending[0].x)} cy={sz(pending[0].z)} r={6} fill="none" stroke="#fbbf24" strokeDasharray="4 3" />;
    return <polyline points={pts} fill="none" stroke="#fbbf24" strokeDasharray="5 4" strokeWidth="1.6" />;
  })();

  const TOOL_BTNS: { id: Tool; label: string; icon: React.ReactNode }[] = [
    { id: 'select', label: 'Select', icon: <MousePointer2 size={14} /> },
    { id: 'point', label: 'Point', icon: <Plus size={14} /> },
    { id: 'line', label: 'Line', icon: <PenLine size={14} /> },
    { id: 'rectangle', label: 'Rectangle', icon: <Square size={14} /> },
    { id: 'circle', label: 'Circle', icon: <Circle size={14} /> },
    { id: 'symbol', label: 'Symbol', icon: <Zap size={14} /> },
    { id: 'wire', label: 'Wire', icon: <Pentagon size={14} /> },
  ];

  return (
    <div className="plan-wrap">
      <div className="plan-head">
        <div>
          <strong>Sketch canvas — {project.name}</strong>
          <span> Drafting + schematic entities in plan metres · snap {snapOn ? `${snapStep} m` : 'off'} · sketches appear in Plan, Drawing and DXF</span>
        </div>
        <span className="pill">{sketches.length} entit{sketches.length === 1 ? 'y' : 'ies'}</span>
      </div>
      <div className="sketch-tools" role="toolbar" aria-label="Sketch tools">
        {TOOL_BTNS.map((b) => (
          <button key={b.id} className={`btn small ${tool === b.id ? 'primary' : 'ghost'}`} onClick={() => { setTool(b.id); setPending([]); }} aria-pressed={tool === b.id}>{b.icon} {b.label}</button>
        ))}
        <label className="field inline-field"><span>Layer</span><input value={layer} onChange={(e) => setLayer(e.target.value)} aria-label="Sketch layer" /></label>
        {(tool === 'symbol' || tool === 'wire') && (
          <>
            {tool === 'symbol' && (
              <label className="field inline-field"><span>Symbol</span>
                <select value={symbol} onChange={(e) => setSymbol(e.target.value)} aria-label="Electrical symbol">
                  {ELECTRICAL_SYMBOLS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </label>
            )}
            <label className="field inline-field"><span>Net</span><input value={net} onChange={(e) => setNet(e.target.value)} aria-label="Net label" /></label>
          </>
        )}
        <button className="btn ghost small" onClick={() => setPending([])} disabled={!pending.length}>Cancel points</button>
        <span className="fineprint">{toolHint(tool)}</span>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="plan-svg sketch-svg" role="application" aria-label="2D sketch canvas. Choose a tool, then click to place points." onClick={onCanvasClick}>
        <rect x={0} y={0} width={W} height={H} fill="#0b1220" />
        {gridLines}
        <line x1={sx(0)} y1={pad - 8} x2={sx(0)} y2={H - pad} stroke="#f43f5e" strokeWidth="1.2" strokeDasharray="6 4" />
        <line x1={pad} y1={sz(0)} x2={W - pad} y2={sz(0)} stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="6 4" />
        {project.objects.filter((o) => o.visible).map((o) => {
          const d = dimensions(o);
          return <rect key={o.id} x={sx(o.position[0] - d[0] / 2)} y={sz(o.position[2] - d[2] / 2)} width={Math.abs(sx(o.position[0] + d[0] / 2) - sx(o.position[0] - d[0] / 2))} height={Math.abs(sz(o.position[2] + d[2] / 2) - sz(o.position[2] - d[2] / 2))} fill={o.color} fillOpacity="0.16" stroke="#475569" strokeWidth="1" style={{ pointerEvents: 'none' }} />;
        })}
        {sketches.map(renderSketch)}
        {ghost}
        {pending.map((p, i) => <circle key={i} cx={sx(p.x)} cy={sz(p.z)} r="4" fill="#fbbf24" style={{ pointerEvents: 'none' }} />)}
      </svg>

      {selected ? (
        <div className="sketch-detail panel-card">
          <div className="drawer-head">
            <strong>{selected.name} <span className="fineprint">({selected.kind}{selected.symbol ? ` · ${selected.symbol}` : ''}{selected.net ? ` · net ${selected.net}` : ''})</span></strong>
            <div className="row-gap">
              <button className="icon-btn tiny" title={selected.visible ? 'Hide' : 'Show'} onClick={() => st().patchSketch(selected.id, { visible: !selected.visible })}>{selected.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
              <button className="icon-btn tiny" title={selected.locked ? 'Unlock' : 'Lock'} onClick={() => st().patchSketch(selected.id, { locked: !selected.locked })}>{selected.locked ? <Lock size={14} /> : <Unlock size={14} />}</button>
              <button className="icon-btn tiny danger-ic" title="Delete" onClick={() => { st().deleteSketch(selected.id); setSelectedSketchId(null); }}><Trash2 size={14} /></button>
            </div>
          </div>
          <div className="prop-row wrap-gap">
            <span className="pill">Length {formatLength(sketchLength(selected), project.units)}</span>
            <span className="pill">Layer {selected.layer}</span>
            {selected.points.map((p, i) => <span key={i} className="pill mono">P{i + 1} ({p.x.toFixed(2)}, {p.z.toFixed(2)})</span>)}
          </div>
          <label className="field"><span>Name</span>
            <input defaultValue={selected.name} key={selected.id + selected.name} onBlur={(e) => { if (e.target.value !== selected.name) st().patchSketch(selected.id, { name: e.target.value.trim() || selected.name }); }} aria-label="Sketch name" />
          </label>
          {selected.constraints.length > 0 && (
            <ul className="constraint-list">
              {selected.constraints.map((c) => <li key={c.id}><span className="pill">{c.type}</span> {c.label}</li>)}
            </ul>
          )}
          <div className="prop-row wrap-gap">
            <button className="btn ghost small" onClick={() => st().patchSketch(selected.id, { constraints: [...selected.constraints, ...suggestConstraints(selected)] })}>Record constraints</button>
            {(selected.kind === 'rectangle' || selected.kind === 'circle') && (
              <>
                <label className="field inline-field"><span>Extrude height (m)</span><input type="number" step={0.1} min={0.02} value={extrudeH} onChange={(e) => setExtrudeH(Number.parseFloat(e.target.value) || 0.6)} aria-label="Extrude height in metres" /></label>
                <button className="btn primary small" onClick={() => st().extrudeSketchById(selected.id, extrudeH)}><Download size={14} /> Extrude to 3D</button>
              </>
            )}
          </div>
          <p className="fineprint">Constraints are recorded annotations (no solver yet — ADR-0002). Extrusion height is a stated assumption.</p>
        </div>
      ) : (
        <p className="fineprint">Tip: pick Line and click two points; Rectangle/Circle take two clicks; Symbol places an electrical component, Wire connects symbols on a named net. Click any entity with the Select tool to edit it.</p>
      )}
    </div>
  );
}

function toolHint(tool: Tool): string {
  switch (tool) {
    case 'point': return 'Click to place a point.';
    case 'line': return 'Click two points for a line.';
    case 'rectangle': return 'Click opposite corners.';
    case 'circle': return 'Click centre, then a point on the edge.';
    case 'symbol': return 'Click to place the symbol.';
    case 'wire': return 'Click two symbols (snaps nearby) to wire them.';
    default: return 'Click an entity to select it.';
  }
}
