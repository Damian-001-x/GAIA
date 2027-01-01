import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, ChevronLeft, CircleDot, Cone, Copy, Crosshair, Cuboid, Cylinder, Download, Eye, EyeOff,
  Globe, Lock, PanelLeft, PanelRight, Printer, Redo2, Ruler, Save, SlidersHorizontal, Sparkles, Square,
  Trash2, Undo2, Unlock, Wand2, X, Scan,
  Axis3d, Grid3x3, MousePointer2, Flag, Keyboard, Link2,
} from 'lucide-react';
import type { Ga1aProject, PrimitiveKind, SceneObject, Vec3 } from '../lib/domain';
import {
  ENVIRONMENTS, KIND_LABELS, PRIMITIVE_KINDS, STUDIOS, approxVolume, dimensions, formatLength, formatVolume,
  getCustomisation, halfHeight, studioById, type EnvId,
} from '../lib/domain';
import { savePillLabel, useGa1a } from '../lib/store';
import { UserChip } from './AuthPanel';
import { parseAssistantCommand, type Proposal } from '../lib/assistant';
import { exportDrawingSheetSvg, exportObj, exportPlanSvg, exportProjectJson, exportStl } from '../lib/exporters';
import Viewport3D from './Viewport3D';
import { DrawingView, PlanView } from './PlanDrawing';
import GeneratorPanel from './GeneratorPanel';
import CustomisePanel from './CustomisePanel';

const KIND_ICONS: Record<PrimitiveKind, typeof Box> = {
  box: Box, sphere: Globe, cylinder: Cylinder, cone: Cone, plane: Square, torus: CircleDot,
};
const SWATCHES = ['#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#f1f5f9', '#94a3b8', '#1f2937', '#ef4444', '#22c55e', '#3b82f6', '#f97316'];

// ------------------------------------------------------------------ fields

function NumField({ label, value, step = 0.1, onCommit }: { label: string; value: number; step?: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(() => String(Math.round(value * 1000) / 1000));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(String(Math.round(value * 1000) / 1000)); }, [value]);
  return (
    <label className="num-field">
      <span>{label}</span>
      <input
        type="number" step={step} value={text}
        onFocus={() => { focused.current = true; useGa1a.getState().beginHistory(); }}
        onChange={(e) => {
          setText(e.target.value);
          const v = Number.parseFloat(e.target.value);
          if (Number.isFinite(v)) onCommit(v);
        }}
        onBlur={() => { focused.current = false; useGa1a.getState().persist(); }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
    </label>
  );
}

function Vec3Fields({ label, value, step = 0.1, onCommit }: { label: string; value: Vec3; step?: number; onCommit: (v: Vec3) => void }) {
  const axes = ['X', 'Y', 'Z'] as const;
  return (
    <div className="vec3-field">
      <span className="vec3-label">{label}</span>
      <div className="vec3-inputs">
        {axes.map((a, i) => (
          <NumField key={a} label={a} step={step} value={value[i]} onCommit={(v) => {
            const next = [...value] as Vec3;
            next[i] = v;
            onCommit(next);
          }} />
        ))}
      </div>
    </div>
  );
}

function TextCommit({ label, value, onCommit }: { label: string; value: string; onCommit: (v: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        key={`${value}`}
        defaultValue={value}
        onFocus={() => useGa1a.getState().beginHistory()}
        onBlur={(e) => { if (e.target.value !== value) { onCommit(e.target.value); useGa1a.getState().persist(); } }}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
      />
    </label>
  );
}

// ---------------------------------------------------------------- assistant

function AssistantDrawer({ project, selected }: { project: Ga1aProject; selected: SceneObject | null }) {
  const [input, setInput] = useState('');
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const applyProposal = useGa1a((s) => s.applyProposal);
  const setOpen = useGa1a((s) => s.setAssistantOpen);

  const ask = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setProposal(parseAssistantCommand(t, { selected, objectCount: project.objects.length }));
  };

  return (
    <aside className="assistant-drawer" aria-label="GA1A assistant">
      <div className="drawer-head">
        <strong><Sparkles size={16} /> Assistant</strong>
        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={16} /></button>
      </div>
      <p className="fineprint">
        Deterministic local commands — always previewed before applying, always undoable.
        No engineering validation is claimed.
      </p>
      <div className="chips">
        {['add a red box', 'add 3 spheres in a row', 'add a house', 'add a car', 'make it blue', 'move it 2m left', 'rotate 45', 'add a cylinder at x=2 z=-1'].map((c) => (
          <button key={c} className="chip" onClick={() => { setInput(c); ask(c); }}>{c}</button>
        ))}
      </div>
      {proposal && (
        <div className={`proposal ${proposal.unsupported ? 'is-note' : ''}`}>
          <strong>{proposal.summary}</strong>
          <ul>{proposal.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          {!proposal.unsupported && (
            <div className="row-gap">
              <button className="btn primary small" onClick={() => { applyProposal(proposal); setProposal(null); setInput(''); }}>
                Apply (undoable)
              </button>
              <button className="btn ghost small" onClick={() => setProposal(null)}>Dismiss</button>
            </div>
          )}
        </div>
      )}
      <form className="assistant-form" onSubmit={(e) => { e.preventDefault(); ask(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder='Try: "add a green cylinder"' aria-label="Assistant command" />
        <button className="btn primary small" type="submit">Propose</button>
      </form>
    </aside>
  );
}

// ------------------------------------------------------------------- studio

export default function Studio() {
  const projects = useGa1a((s) => s.projects);
  const activeId = useGa1a((s) => s.activeId);
  const selectedId = useGa1a((s) => s.selectedId);
  const past = useGa1a((s) => s.past);
  const future = useGa1a((s) => s.future);
  const saveStatus = useGa1a((s) => s.saveStatus);
  const lastSavedAt = useGa1a((s) => s.lastSavedAt);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const lastSyncedAt = useGa1a((s) => s.lastSyncedAt);
  const user = useGa1a((s) => s.user);
  const screenshotNonce = useGa1a((s) => s.screenshotNonce);
  const tab = useGa1a((s) => s.workspaceTab);
  const showGrid = useGa1a((s) => s.showGrid);
  const showAxes = useGa1a((s) => s.showAxes);
  const snap = useGa1a((s) => s.snap);
  const cameraCmd = useGa1a((s) => s.cameraCmd);
  const assistantOpen = useGa1a((s) => s.assistantOpen);
  const leftOpen = useGa1a((s) => s.leftOpen);
  const rightOpen = useGa1a((s) => s.rightOpen);
  const generatorOpen = useGa1a((s) => s.generatorOpen);
  const customiseOpen = useGa1a((s) => s.customiseOpen);
  const log = useGa1a((s) => s.log);
  const st = useGa1a.getState;

  const [treeQuery, setTreeQuery] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [wide, setWide] = useState(() => window.innerWidth > 980);
  useEffect(() => {
    const onResize = () => setWide(window.innerWidth > 980);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const project = projects.find((p) => p.id === activeId);
  const selected = project?.objects.find((o) => o.id === selectedId) ?? null;

  const layers = useMemo(() => [...new Set((project?.objects ?? []).map((o) => o.layer))], [project]);
  const grouped = useMemo(() => {
    const map = new Map<string, SceneObject[]>();
    for (const o of project?.objects ?? []) {
      if (treeQuery && !o.name.toLowerCase().includes(treeQuery.toLowerCase())) continue;
      const arr = map.get(o.layer) ?? [];
      arr.push(o);
      map.set(o.layer, arr);
    }
    return [...map.entries()];
  }, [project, treeQuery]);

  // Keyboard shortcuts (spec §5/§13) — ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable;
      const s = useGa1a.getState();
      const active = s.projects.find((p) => p.id === s.activeId);
      const sel = active?.objects.find((o) => o.id === s.selectedId);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); s.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && ((e.key.toLowerCase() === 'y') || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); s.redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); s.persist(); s.logMsg('Saved locally.', 'success'); return; }
      if (typing) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); s.deleteObject(sel.id); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && sel) { e.preventDefault(); s.duplicateObject(sel.id); }
      if (e.key === '?') { setShowShortcuts((v) => !v); }
      if (e.key === 'Escape') { s.select(null); setShowShortcuts(false); }
      if (sel && e.key.startsWith('Arrow')) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.25;
        const pos: Vec3 = [...sel.position];
        if (e.key === 'ArrowLeft') pos[0] -= step;
        if (e.key === 'ArrowRight') pos[0] += step;
        if (e.key === 'ArrowUp') pos[2] -= step;
        if (e.key === 'ArrowDown') pos[2] += step;
        s.patchObject(sel.id, { position: pos });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!project) {
    return (
      <div className="dashboard center-empty">
        <p>No project is open.</p>
        <button className="btn primary" onClick={() => st().closeStudio()}>Back to dashboard</button>
      </div>
    );
  }

  const studio = studioById(project.studio);
  const cust = getCustomisation(project);
  const dims = selected ? dimensions(selected) : null;
  const sceneVolume = project.objects.filter((o) => o.visible).reduce((n, o) => n + approxVolume(o), 0);
  const busy = project.objects.length > 250;

  const doExport = (kind: 'json' | 'stl-all' | 'stl-sel' | 'obj' | 'plan' | 'drawing' | 'png') => {
    setExportOpen(false);
    if (kind === 'json') { exportProjectJson(project); st().logMsg('Exported native .ga1a project (JSON).', 'success'); }
    if (kind === 'stl-all') { exportStl(project, project.objects); st().logMsg('Exported STL (whole project). Note: STL carries no colour/material.', 'success'); }
    if (kind === 'stl-sel' && selected) { exportStl(project, [selected]); st().logMsg(`Exported STL for “${selected.name}”.`, 'success'); }
    if (kind === 'obj') { exportObj(project, project.objects); st().logMsg('Exported OBJ mesh with per-object materials (colours declared in the file header).', 'success'); }
    if (kind === 'plan') { exportPlanSvg(project, project.objects); st().logMsg('Exported top-plan SVG.', 'success'); }
    if (kind === 'drawing') { exportDrawingSheetSvg(project, project.objects); st().logMsg('Exported drawing sheet SVG.', 'success'); }
    if (kind === 'png') { st().requestScreenshot(); }
  };

  const copyShareLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#/studio/${encodeURIComponent(project.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      st().logMsg(user ? 'Share link copied — anyone signed in with access to this project can open it.' : 'Share link copied — it opens this project on devices where the project exists (sign in + sync to share via cloud).', 'success');
    } catch {
      st().logMsg(`Could not copy automatically. Share link: ${url}`, 'warn');
    }
  };

  return (
    <div className="studio" style={{ ['--accent' as string]: studio.accent }}>
      <header className="studio-topbar">
        <button className="btn ghost small" onClick={() => st().closeStudio()}><ChevronLeft size={16} /> Dashboard</button>
        <span className="brand-mark small">G<span>1</span>A</span>
        <input
          className="project-name-input" value={project.name} aria-label="Project name"
          onChange={(e) => st().renameActive(e.target.value)}
          onBlur={() => st().persist()}
        />
        <select value={project.studio} aria-label="Studio" onChange={(e) => st().setProjectStudio(e.target.value as Ga1aProject['studio'])}>
          {STUDIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={project.units} aria-label="Units" onChange={(e) => st().setProjectUnits(e.target.value as Ga1aProject['units'])}>
          <option value="metric">Metres</option>
          <option value="imperial">Feet / inches</option>
        </select>
        <span className={`save-pill ${cloudStatus === 'error' ? 'error' : cloudStatus === 'synced' ? 'saved' : saveStatus}`} title={user ? `Signed in as ${user.email} — cloud sync ${cloudStatus}` : 'Saves to this browser; sign in to sync to the cloud'}>
          {savePillLabel({ saveStatus, cloudStatus, hasUser: Boolean(user), lastSavedAt, lastSyncedAt })}
        </span>
        <div className="row-gap">
          <button className="icon-btn" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={() => st().undo()}><Undo2 size={17} /></button>
          <button className="icon-btn" title="Redo (Ctrl+Y)" disabled={!future.length} onClick={() => st().redo()}><Redo2 size={17} /></button>
          <button className="btn ghost small" onClick={() => { st().persist(); st().logMsg(user ? 'Saved locally — cloud sync follows automatically.' : 'Saved locally in this browser.', 'success'); }}><Save size={15} /> Save</button>
          <button className="icon-btn" title="Keyboard shortcuts (?)" onClick={() => setShowShortcuts((v) => !v)} aria-pressed={showShortcuts}><Keyboard size={17} /></button>
          <button className="icon-btn" title="Copy share link to this project" onClick={() => void copyShareLink()}><Link2 size={17} /></button>
          <UserChip compact />
          <button className={`btn small ${assistantOpen ? 'primary' : 'ghost'}`} onClick={() => st().setAssistantOpen(!assistantOpen)}><Sparkles size={15} /> Assistant</button>
          <button className={`btn small ${generatorOpen ? 'primary' : 'ghost'}`} onClick={() => st().setGeneratorOpen(!generatorOpen)} title="Generate complete models + auto-complete designs"><Wand2 size={15} /> Generate</button>
          <button className={`btn small ${customiseOpen ? 'primary' : 'ghost'}`} onClick={() => st().setCustomiseOpen(!customiseOpen)} title="Theme, environment, snap and system customisation"><SlidersHorizontal size={15} /> Customise</button>
          <div className="export-menu-wrap">
            <button className="btn primary small" onClick={() => setExportOpen((v) => !v)} aria-haspopup="menu" aria-expanded={exportOpen}><Download size={15} /> Export</button>
            {exportOpen && (
              <div className="export-menu" role="menu">
                <button onClick={() => doExport('json')}>Native project (.ga1a JSON)</button>
                <button onClick={() => doExport('stl-all')}>STL mesh — whole project</button>
                <button disabled={!selected} onClick={() => doExport('stl-sel')}>STL mesh — selected object</button>
                <button onClick={() => doExport('obj')}>OBJ mesh — whole project (with materials)</button>
                <button onClick={() => doExport('png')}>PNG screenshot (3D view)</button>
                <button onClick={() => doExport('plan')}>Top plan (SVG)</button>
                <button onClick={() => doExport('drawing')}>Drawing sheet (SVG)</button>
                <button onClick={() => { setExportOpen(false); st().setTab('drawing'); }}>Drawing sheet (print / PDF)…</button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="mobile-note"><MousePointer2 size={14} /> Precision modelling is optimised for desktop browsers. Panels remain usable on smaller screens.</div>

      <div
        className="studio-body"
        style={wide ? {
          gridTemplateColumns: `${leftOpen ? '272px' : '0px'} minmax(0,1fr) ${rightOpen ? '318px' : '0px'}`,
        } : undefined}
      >
        {/* LEFT: palette + tree */}
        {leftOpen && <aside className="panel left-panel">
          <h3>Add objects</h3>
          <div className="palette">
            {PRIMITIVE_KINDS.map((kind) => {
              const I = KIND_ICONS[kind];
              return (
                <button key={kind} className="palette-btn" onClick={() => st().addObject(kind)} title={`Add ${KIND_LABELS[kind]}`}>
                  <I size={18} /><span>{KIND_LABELS[kind]}</span>
                </button>
              );
            })}
          </div>
          <p className="fineprint">Click to add at the origin area. Concepts only — precise CAD features arrive with the geometry service.</p>

          <h3>Model tree</h3>
          <input className="search" value={treeQuery} onChange={(e) => setTreeQuery(e.target.value)} placeholder="Filter objects…" aria-label="Filter objects" />
          <div className="tree">
            {!grouped.length && <p className="fineprint">No objects{treeQuery ? ' match the filter' : ''}.</p>}
            {grouped.map(([layer, objs]) => (
              <div key={layer} className="tree-layer">
                <div className="tree-layer-name"><Cuboid size={13} /> {layer} <span>({objs.length})</span></div>
                {objs.map((o) => {
                  const I = KIND_ICONS[o.kind];
                  return (
                    <div key={o.id} className={`tree-row ${o.id === selectedId ? 'selected' : ''} ${!o.visible ? 'hidden-obj' : ''}`}>
                      <button className="tree-main" onClick={() => st().select(o.id)} title={o.name}>
                        <span className="swatch" style={{ background: o.color }} />
                        <I size={14} />
                        <span className="tree-name">{o.name}</span>
                        {o.locked && <Lock size={12} className="lock-ic" />}
                      </button>
                      <button className="icon-btn tiny" title={o.visible ? 'Hide' : 'Show'} onClick={() => st().patchObject(o.id, { visible: !o.visible })}>{o.visible ? <Eye size={14} /> : <EyeOff size={14} />}</button>
                      <button className="icon-btn tiny" title={o.locked ? 'Unlock' : 'Lock'} onClick={() => st().patchObject(o.id, { locked: !o.locked })}>{o.locked ? <Lock size={14} /> : <Unlock size={14} />}</button>
                      <button className="icon-btn tiny" title="Duplicate (Ctrl+D)" onClick={() => st().duplicateObject(o.id)}><Copy size={14} /></button>
                      <button className="icon-btn tiny danger-ic" title="Delete (Del)" onClick={() => st().deleteObject(o.id)}><Trash2 size={14} /></button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          {confirmClear ? (
            <div className="confirm-row">
              <span>Clear all objects?</span>
              <button className="btn danger small" onClick={() => { st().clearObjects(); setConfirmClear(false); }}>Clear</button>
              <button className="btn ghost small" onClick={() => setConfirmClear(false)}>Cancel</button>
            </div>
          ) : (
            <button className="btn ghost small danger-text" disabled={!project.objects.length} onClick={() => setConfirmClear(true)}>Clear scene…</button>
          )}
        </aside>}

        {/* CENTRE: viewport / plan / drawing */}
        <main className="centre">
          <div className="centre-toolbar">
            <div className="segmented" role="tablist" aria-label="Workspace view">
              <button className={tab === '3d' ? 'on' : ''} onClick={() => st().setTab('3d')}><Scan size={14} /> 3D</button>
              <button className={tab === 'plan' ? 'on' : ''} onClick={() => st().setTab('plan')}>2D plan</button>
              <button className={tab === 'drawing' ? 'on' : ''} onClick={() => st().setTab('drawing')}>Drawing</button>
            </div>
            {tab === '3d' && (
              <div className="row-gap wrap-gap">
                <span className="toolbar-label"><Crosshair size={13} /> Camera</span>
                {(['iso', 'top', 'front', 'right'] as const).map((v) => (
                  <button key={v} className="btn ghost small capitalize" onClick={() => st().requestCamera(v)}>{v === 'iso' ? 'Iso' : v}</button>
                ))}
                <button className={`toggle-btn ${showGrid ? 'on' : ''}`} onClick={() => st().setShowGrid(!showGrid)} aria-pressed={showGrid}><Grid3x3 size={14} /> Grid</button>
                <button className={`toggle-btn ${showAxes ? 'on' : ''}`} onClick={() => st().setShowAxes(!showAxes)} aria-pressed={showAxes}><Axis3d size={14} /> Axes</button>
                <button className={`toggle-btn ${snap ? 'on' : ''}`} onClick={() => st().setSnap(!snap)} aria-pressed={snap}>Snap {cust.snapStep} m</button>
              </div>
            )}
            <label className="env-select-wrap" title="Real-world visualisation environment (not exported as geometry)">
              <span>Environment</span>
              <select value={project.environment ?? 'studio'} onChange={(e) => st().setEnvironment(e.target.value as EnvId)} aria-label="Environment">
                {ENVIRONMENTS.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
              </select>
            </label>
            <button className={`icon-btn tiny ${leftOpen ? 'on' : ''}`} title={leftOpen ? 'Hide tools panel' : 'Show tools panel'} aria-pressed={leftOpen} onClick={() => st().setLeftOpen(!leftOpen)}><PanelLeft size={16} /></button>
            <button className={`icon-btn tiny ${rightOpen ? 'on' : ''}`} title={rightOpen ? 'Hide properties panel' : 'Show properties panel'} aria-pressed={rightOpen} onClick={() => st().setRightOpen(!rightOpen)}><PanelRight size={16} /></button>
            <span className="toolbar-spacer" />
            <span className="pill">{project.objects.length} objects</span>
            {busy && <span className="pill warn-pill">Large scene — display meshes may simplify</span>}
          </div>

          <div className="centre-view">
            {tab === '3d' && (
              <>
                <Viewport3D
                  objects={project.objects} selectedId={selectedId} showGrid={showGrid} showAxes={showAxes} cameraCmd={cameraCmd}
                  environment={project.environment ?? 'studio'} envIntensity={cust.envIntensity} shadows={cust.shadows} snapStep={cust.snapStep}
                  screenshotNonce={screenshotNonce} projectName={project.name}
                />
                <div className="viewport-hints">
                  <span>Drag background to orbit · scroll to zoom · right-drag to pan</span>
                  <span>Drag an object to move it · <kbd>Del</kbd> delete · <kbd>Ctrl+D</kbd> duplicate · arrows nudge</span>
                </div>
              </>
            )}
            {tab === 'plan' && <PlanView project={project} objects={project.objects} selectedId={selectedId} />}
            {tab === 'drawing' && <DrawingView project={project} objects={project.objects} />}
            {assistantOpen && <AssistantDrawer project={project} selected={selected} />}
            {generatorOpen && <GeneratorPanel project={project} selected={selected} />}
            {customiseOpen && <CustomisePanel project={project} />}
          </div>

          <div className="bottom-panel">
            <div className="bottom-log" aria-live="polite">
              {log.slice(0, 3).map((e) => <div key={e.id} className={`log-line tone-${e.tone}`}><time>{new Date(e.at).toLocaleTimeString()}</time> {e.text}</div>)}
              {!log.length && <div className="log-line">Ready.</div>}
            </div>
            <div className="bottom-meta">
              <span><Ruler size={13} /> Scene volume (visible, approx): {formatVolume(sceneVolume, project.units)}</span>
              <span className="fineprint">Shortcuts: Ctrl+Z/Y undo/redo · Ctrl+S save · Esc deselect</span>
            </div>
          </div>
        </main>

        {/* RIGHT: properties */}
        {rightOpen && <aside className="panel right-panel">
          {selected && dims ? (
            <>
              <h3>Properties</h3>
              <TextCommit label="Name" value={selected.name} onCommit={(v) => st().patchObject(selected.id, { name: v || selected.name }, { commit: false })} />
              <div className="prop-row">
                <span className="pill">{KIND_LABELS[selected.kind]}</span>
                <span className="pill">id {selected.id.slice(0, 14)}…</span>
              </div>

              <h4>Transform <span className="unit-note">(metres · degrees)</span></h4>
              <Vec3Fields label="Position" value={selected.position} onCommit={(v) => st().patchObject(selected.id, { position: v }, { commit: false })} />
              <Vec3Fields label="Rotation" value={selected.rotationDeg} step={5} onCommit={(v) => st().patchObject(selected.id, { rotationDeg: v }, { commit: false })} />
              <Vec3Fields label="Scale" value={selected.scale} step={0.1} onCommit={(v) => st().patchObject(selected.id, { scale: v }, { commit: false })} />

              <h4>Dimensions {(selected.kind === 'sphere' || selected.kind === 'cylinder' || selected.kind === 'cone' || selected.kind === 'torus') ? '(coherent per kind)' : ''}</h4>
              <Vec3Fields label="Size" value={selected.size} onCommit={(v) => st().patchObject(selected.id, { size: v }, { commit: false })} />
              <div className="measure-card">
                <div><span>Width × Height × Depth</span><strong>{formatLength(dims[0], project.units)} × {formatLength(dims[1], project.units)} × {formatLength(dims[2], project.units)}</strong></div>
                <div><span>Approx. volume</span><strong>{formatVolume(approxVolume(selected), project.units)}</strong></div>
                <div><span>Base clearance (centre − half-height)</span><strong>{formatLength(selected.position[1] - halfHeight(selected), project.units)}</strong></div>
              </div>

              <h4>Appearance &amp; organisation</h4>
              <div className="field">
                <span>Colour</span>
                <div className="colour-row">
                  <input
                    type="color" value={selected.color} aria-label="Object colour"
                    onFocus={() => st().beginHistory()}
                    onChange={(e) => st().patchObject(selected.id, { color: e.target.value }, { commit: false })}
                    onBlur={() => st().persist()}
                  />
                  <div className="swatches">
                    {SWATCHES.map((c) => (
                      <button key={c} className={`swatch-btn ${selected.color === c ? 'on' : ''}`} style={{ background: c }} title={c} onClick={() => st().patchObject(selected.id, { color: c })} aria-label={`Set colour ${c}`} />
                    ))}
                  </div>
                </div>
              </div>
              <TextCommit label="Material / finish (label only)" value={selected.material} onCommit={(v) => st().patchObject(selected.id, { material: v }, { commit: false })} />
              <label className="field"><span>Layer</span>
                <select value={selected.layer} onChange={(e) => st().patchObject(selected.id, { layer: e.target.value })}>
                  {[...new Set([selected.layer, ...layers, 'Layer 1'])].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <TextCommit label="New / rename layer" value={selected.layer} onCommit={(v) => st().patchObject(selected.id, { layer: v.trim() || selected.layer }, { commit: false })} />
              <div className="prop-row">
                <button className="btn ghost small" onClick={() => st().patchObject(selected.id, { visible: !selected.visible })}>{selected.visible ? <Eye size={15} /> : <EyeOff size={15} />} {selected.visible ? 'Visible' : 'Hidden'}</button>
                <button className="btn ghost small" onClick={() => st().patchObject(selected.id, { locked: !selected.locked })}>{selected.locked ? <Lock size={15} /> : <Unlock size={15} />} {selected.locked ? 'Locked' : 'Unlocked'}</button>
              </div>
              <div className="prop-row">
                <button className="btn ghost small" onClick={() => st().duplicateObject(selected.id)}><Copy size={15} /> Duplicate</button>
                <button className="btn danger small" disabled={selected.locked} title={selected.locked ? 'Unlock to delete' : 'Delete'} onClick={() => st().deleteObject(selected.id)}><Trash2 size={15} /> Delete</button>
              </div>
              {selected.locked && <p className="fineprint">Locked objects can be selected and inspected, but not moved or deleted.</p>}
            </>
          ) : (
            <>
              <h3>Project</h3>
              <div className="measure-card">
                <div><span>Studio</span><strong>{studio.name}</strong></div>
                <div><span>Objects</span><strong>{project.objects.length}</strong></div>
                <div><span>Visible volume (approx)</span><strong>{formatVolume(sceneVolume, project.units)}</strong></div>
                <div><span>Created</span><strong>{new Date(project.createdAt).toLocaleString()}</strong></div>
                <div><span>Schema</span><strong>GA1A native v1 (.ga1a)</strong></div>
              </div>
              <p className="fineprint">Select an object in the viewport, plan, or tree to edit its transform, dimensions, colour, layer and visibility.</p>
              <h4>By kind</h4>
              <ul className="kind-counts">
                {PRIMITIVE_KINDS.filter((k) => project.objects.some((o) => o.kind === k)).map((k) => {
                  const I = KIND_ICONS[k];
                  return <li key={k}><I size={14} /> {KIND_LABELS[k]} <strong>{project.objects.filter((o) => o.kind === k).length}</strong></li>;
                })}
              </ul>
            </>
          )}

          <h3 className="checkpoint-head"><Flag size={15} /> Checkpoints</h3>
          <form className="checkpoint-form" onSubmit={(e) => { e.preventDefault(); st().addCheckpoint(checkpointLabel); setCheckpointLabel(''); }}>
            <input value={checkpointLabel} onChange={(e) => setCheckpointLabel(e.target.value)} placeholder="Checkpoint label (optional)" aria-label="Checkpoint label" />
            <button className="btn ghost small" type="submit">Save</button>
          </form>
          {project.checkpoints.length ? (
            <ul className="checkpoint-list">
              {[...project.checkpoints].reverse().map((c) => (
                <li key={c.id}>
                  <span><strong>{c.label}</strong><small>{new Date(c.at).toLocaleString()} · {c.objects.length} objects</small></span>
                  <button className="btn ghost small" onClick={() => st().restoreCheckpoint(c.id)}>Restore</button>
                </li>
              ))}
            </ul>
          ) : <p className="fineprint">No checkpoints yet. Restoring is undoable.</p>}
          <button className="btn ghost small" onClick={() => { st().setTab('drawing'); }}><Printer size={14} /> Open drawing sheet</button>
        </aside>}
      </div>

      {showShortcuts && (
        <div className="shortcuts-overlay" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
          <div className="shortcuts-backdrop" onClick={() => setShowShortcuts(false)} />
          <div className="shortcuts-card panel-card">
            <div className="drawer-head">
              <strong><Keyboard size={16} /> Keyboard shortcuts</strong>
              <button className="icon-btn" onClick={() => setShowShortcuts(false)} aria-label="Close shortcuts"><X size={16} /></button>
            </div>
            <ul className="shortcuts-list">
              <li><span><kbd>Ctrl/⌘ Z</kbd> / <kbd>Ctrl/⌘ Y</kbd></span><span>Undo / redo</span></li>
              <li><span><kbd>Ctrl/⌘ S</kbd></span><span>Save now (local + cloud sync)</span></li>
              <li><span><kbd>Ctrl/⌘ D</kbd></span><span>Duplicate selected object</span></li>
              <li><span><kbd>Del</kbd> / <kbd>Backspace</kbd></span><span>Delete selected object</span></li>
              <li><span><kbd>← ↑ → ↓</kbd></span><span>Nudge selected object 0.25 m (<kbd>Shift</kbd>: 1 m)</span></li>
              <li><span><kbd>Esc</kbd></span><span>Clear selection / close this dialog</span></li>
              <li><span><kbd>?</kbd></span><span>Toggle this shortcuts dialog</span></li>
            </ul>
            <p className="fineprint">Shortcuts pause while you are typing in a field. Dragging in the viewport, the generator, checkpoints and cloud sync are all undo-friendly.</p>
          </div>
        </div>
      )}
    </div>
  );
}
