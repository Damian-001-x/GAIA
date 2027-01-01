import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box, ChevronLeft, CircleDot, Cone, Copy, Crosshair, Cuboid, Cylinder, Download, Eye, EyeOff,
  Globe, Lock, PanelLeft, PanelRight, Printer, Redo2, Ruler, Save, SlidersHorizontal, Sparkles, Square,
  Trash2, Undo2, Unlock, Wand2, X, Scan, Shapes,
  Axis3d, Grid3x3, MousePointer2, Flag, Keyboard, Link2,
  MessageSquare, BadgeCheck, Calculator, Play, Upload, Layers, PenLine, Wrench, Maximize, Minimize,
} from 'lucide-react';
import type { Ga1aProject, PrimitiveKind, SceneObject, Vec3 } from '../lib/domain';
import {
  ENVIRONMENTS, KIND_LABELS, PRIMITIVE_KINDS, STUDIOS, approxVolume, dimensions, formatLength, formatVolume,
  getCustomisation, halfHeight, studioById, type EnvId,
} from '../lib/domain';
import { groupLabel, savePillLabel, useGa1a } from '../lib/store';
import { t as translate, type TranslationKey } from '../lib/i18n';
import { MATERIAL_PROFILE_LIST, profileForObject } from '../lib/materials';
import { inferRole } from '../lib/realism';
import { toolsForStudio, offsetBatch } from '../lib/studioTools';
import { build3mf, buildDxf, buildIfc, buildPdf, buildStep, parseDxf } from '../lib/cadFormats';
import { GLB_MAX_BYTES, buildGlb, parseGlb } from '../lib/gltf';
import { bomSchedule, buildCsv } from '../lib/analysis';
import { formatDiagnostics, loadCapturedErrors } from '../lib/reporting';
import { downloadFile } from '../lib/exporters';
import type { Confidence } from '../lib/domain';
import SketchCanvas from './SketchCanvas';
import { CommentsDrawer, ReviewDrawer, SimulationDrawer } from './StudioDrawers';
import { UserChip } from './AuthPanel';
import { parseAssistantCommand, type Proposal } from '../lib/assistant';
import { callChat, resolveTask } from '../lib/aiConfig';
import { exportDrawingSheetSvg, exportObj, exportPlanSvg, exportProjectJson, exportStl } from '../lib/exporters';
import Viewport3D from './Viewport3D';
import { DrawingView, PlanView } from './PlanDrawing';
import GeneratorPanel from './GeneratorPanel';
import CustomisePanel from './CustomisePanel';

const KIND_ICONS: Record<PrimitiveKind, typeof Box> = {
  box: Box, sphere: Globe, cylinder: Cylinder, cone: Cone, plane: Square, torus: CircleDot, feature: Shapes,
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
  const aiConfig = useGa1a((s) => s.aiConfig);
  const [aiAnswer, setAiAnswer] = useState<{ text: string; label: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const aiBound = Boolean(resolveTask(aiConfig, 'assistant'));

  const ask = (text: string) => {
    const t = text.trim();
    if (!t) return;
    setAiAnswer(null);
    // Local deterministic path first: this is the only path that can change the scene (preview + confirm).
    setProposal(parseAssistantCommand(t, { selected, objectCount: project.objects.length, objects: project.objects, project }));
    // Optional BYOK remote model: advisory text only, always labelled, never mutates the model.
    if (resolveTask(aiConfig, 'assistant')) {
      setAiBusy(true);
      const system = [
        'You are an advisory assistant inside GA1A, a concept-stage design & engineering modelling tool (not certification, not structural validation).',
        'Answer helpfully and concisely. You cannot change the model directly: if you suggest a scene command (e.g. "add a red box", "move it 2m left"), phrase it as a plain suggestion the user can type into GA1A, which will preview it for confirmation.',
        `Current project: "${project.name}" (${project.studio} studio), ${project.objects.length} objects.`,
        selected ? `Currently selected: "${selected.name}" (${selected.kind}).` : 'Nothing is currently selected.',
        'Never claim engineering validation or certification. Prefer short paragraphs or bullets.',
      ].join('\n');
      void callChat(aiConfig, 'assistant', [
        { role: 'system', content: system },
        { role: 'user', content: t },
      ])
        .then((r) => setAiAnswer({ text: r.text, label: `${r.providerName} · ${r.model}` }))
        .catch((e) => setAiAnswer({ text: `AI answer unavailable (${(e as Error).message}). The local proposal below still works.`, label: 'AI unavailable' }))
        .finally(() => setAiBusy(false));
    }
  };

  return (
    <aside className="assistant-drawer" aria-label="GA1A assistant">
      <div className="drawer-head">
        <strong><Sparkles size={16} /> Assistant</strong>
        <button className="icon-btn" onClick={() => setOpen(false)} aria-label="Close assistant"><X size={16} /></button>
      </div>
      <p className="fineprint">
        Deterministic local commands — always previewed before applying, always undoable. Review commands report evidence-labelled findings.
        No engineering validation is claimed.
        {aiBound ? ' A configured AI model also answers advisory questions (labelled, text-only).' : ''}
      </p>
      <div className="chips">
        {['add a red box', 'add 3 spheres in a row', 'add a house', 'add a car', 'add a wall', 'check clashes', 'estimate mass', 'make it blue', 'move it 2m left', 'rotate 45', 'add a cylinder at x=2 z=-1'].map((c) => (
          <button key={c} className="chip" onClick={() => { setInput(c); ask(c); }}>{c}</button>
        ))}
      </div>
      {aiBusy && <p className="fineprint" role="status">Asking your configured AI model…</p>}
      {aiAnswer && (
        <div className="ai-note" role="status">
          <strong>✦ {aiAnswer.label}</strong>
          <p>{aiAnswer.text}</p>
        </div>
      )}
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
  const selectedIds = useGa1a((s) => s.selectedIds);
  const collabRole = useGa1a((s) => s.collabRole);
  const locale = useGa1a((s) => s.locale);
  const measureMode = useGa1a((s) => s.measureMode);
  const activeLevelId = useGa1a((s) => s.activeLevelId);
  const L = (k: TranslationKey) => translate(k, locale);
  const log = useGa1a((s) => s.log);
  const st = useGa1a.getState;

  const [treeQuery, setTreeQuery] = useState('');
  const [exportOpen, setExportOpen] = useState(false);
  const [checkpointLabel, setCheckpointLabel] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [wide, setWide] = useState(() => window.innerWidth > 980);
  const [drawer, setDrawer] = useState<null | 'review' | 'simulate' | 'comments'>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [groupName, setGroupName] = useState('Assembly');
  const [newLevelName, setNewLevelName] = useState('');
  const [newLevelElev, setNewLevelElev] = useState(3);
  const [bulkLayer, setBulkLayer] = useState('Layer 1');
  const importRef = useRef<HTMLInputElement>(null);
  const placedCount = useRef(0);
  // Full-screen design window: the WHOLE studio (topbar, palette, properties,
  // centre toolbar, drawers) goes fullscreen so every tool stays reachable —
  // not just the canvas. The flex/grid layout already sizes to its container
  // and Viewport3D follows via ResizeObserver. Exit: button again, or Esc.
  const studioRootRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    onChange();
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);
  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    const el = studioRootRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      void el.requestFullscreen().catch(() => st().logMsg('Full screen was blocked by the browser.', 'warn'));
    } else {
      st().logMsg('Full screen is not supported in this browser.', 'warn');
    }
  };
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(() => {
    if (activeId) st().beginPresence();
    return () => { st().endPresence(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, user?.id]);
  useEffect(() => { if (activeId) st().updatePresence(); }, [selectedId, collabRole, activeId]);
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
      void active?.objects.find((o) => o.id === s.selectedId);
      const selIds = active?.objects.filter((o) => s.selectedIds.includes(o.id)).map((o) => o.id) ?? [];
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); s.undo(); return; }
      if ((e.ctrlKey || e.metaKey) && ((e.key.toLowerCase() === 'y') || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); s.redo(); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); s.persist(); s.logMsg('Saved locally.', 'success'); return; }
      if (typing) return;
      if (e.key.toLowerCase() === 'f') { toggleFullscreen(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selIds.length) { e.preventDefault(); s.deleteObjects(selIds); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && selIds.length) { e.preventDefault(); s.duplicateObjects(selIds); }
      if (e.key === '?') { setShowShortcuts((v) => !v); }
      if (e.key === 'Escape') { s.select(null); setShowShortcuts(false); }
      if (selIds.length && e.key.startsWith('Arrow') && (s.collabRole === 'owner' || s.collabRole === 'editor')) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 0.25;
        s.beginHistory();
        s.patchObjects(selIds, (o) => {
          const pos: Vec3 = [...o.position];
          if (e.key === 'ArrowLeft') pos[0] -= step;
          if (e.key === 'ArrowRight') pos[0] += step;
          if (e.key === 'ArrowUp') pos[2] -= step;
          if (e.key === 'ArrowDown') pos[2] += step;
          return { position: pos };
        }, { commit: false });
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

  const fileSlug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ga1a-project';
  const doExport = (kind: 'json' | 'stl-all' | 'stl-sel' | 'obj' | 'glb' | 'dxf' | 'step' | '3mf' | 'ifc' | 'pdf' | 'bom' | 'plan' | 'drawing' | 'png') => {
    setExportOpen(false);
    if (kind === 'json') { exportProjectJson(project); st().logMsg('Exported native .ga1a project (JSON).', 'success'); }
    if (kind === 'stl-all') { exportStl(project, project.objects); st().logMsg('Exported STL (whole project). Note: STL carries no colour/material.', 'success'); }
    if (kind === 'stl-sel' && selected) { exportStl(project, [selected]); st().logMsg(`Exported STL for “${selected.name}”.`, 'success'); }
    if (kind === 'obj') { exportObj(project, project.objects); st().logMsg('Exported OBJ mesh with per-object materials (colours declared in the file header).', 'success'); }
    if (kind === 'plan') { exportPlanSvg(project, project.objects); st().logMsg('Exported top-plan SVG.', 'success'); }
    if (kind === 'drawing') { exportDrawingSheetSvg(project, project.objects); st().logMsg('Exported drawing sheet SVG.', 'success'); }
    if (kind === 'glb') { void buildGlb(project, project.objects).then((blob) => { downloadFile(`${fileSlug}.glb`, blob, 'model/gltf-binary'); st().logMsg('Exported binary GLB (PBR materials from viewport profiles).', 'success'); }).catch((e: Error) => st().logMsg(`GLB export failed: ${e.message}`, 'error')); }
    if (kind === 'dxf') { downloadFile(`${fileSlug}.dxf`, buildDxf(project, project.objects), 'application/vnd.dxf'); st().logMsg('Exported DXF plan (layers preserved, metres).', 'success'); }
    if (kind === 'step') { downloadFile(`${fileSlug}.stp`, buildStep(project, project.objects), 'application/step'); st().logMsg('Exported STEP AP214 (faceted tessellation — see ADR-0002; not precise B-rep).', 'success'); }
    if (kind === '3mf') { downloadFile(`${fileSlug}.3mf`, new Blob([build3mf(project, project.objects) as BlobPart], { type: 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml' }), 'application/vnd.ms-package.3dmanufacturing-3dmodel+xml'); st().logMsg('Exported 3MF mesh package (metres).', 'success'); }
    if (kind === 'ifc') { downloadFile(`${fileSlug}.ifc`, buildIfc(project, project.objects), 'text/plain'); st().logMsg('Exported IFC4 concept model (bounding geometry by role).', 'success'); }
    if (kind === 'pdf') { downloadFile(`${fileSlug}-plan.pdf`, buildPdf(project, project.objects), 'application/pdf'); st().logMsg('Exported direct vector PDF (top plan).', 'success'); }
    if (kind === 'bom') { const rows = bomSchedule(project.objects); downloadFile(`${fileSlug}-bom.csv`, buildCsv(['Item', 'Count', 'Material', 'Role', 'Example'], rows.map((r) => [r.item, r.count, r.material, r.role, r.example])), 'text/csv'); st().logMsg(`Exported BOM/schedule CSV (${rows.length} item groups).`, 'success'); }
    if (kind === 'png') { st().requestScreenshot(); }
  };

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
        if (file.size > GLB_MAX_BYTES) { st().logMsg(`Import failed (${file.name}): exceeds the 25 MB glTF safety limit.`, 'error'); return; }
        const data = lower.endsWith('.glb') ? await file.arrayBuffer() : await file.text();
        const result = await parseGlb(data, file.name);
        if (result.objects.length) st().addObjectsBatch(result.objects, { replace: false, label: result.summary[0] });
        result.summary.forEach((line) => st().logMsg(line, 'info'));
      } else if (lower.endsWith('.dxf')) {
        if (file.size > 10 * 1024 * 1024) { st().logMsg(`Import failed (${file.name}): exceeds the 10 MB safety limit.`, 'error'); return; }
        const result = parseDxf(await file.text());
        if (result.sketches.length) st().addSketchesBatch(result.sketches, `Imported ${result.sketches.length} DXF sketch entities (undoable).`);
        result.summary.forEach((line) => st().logMsg(line, 'info'));
      } else {
        st().importProjectData(await file.text(), file.name);
      }
    } catch (e) {
      st().logMsg(`Import failed (${file.name}): ${(e as Error).message}`, 'error');
    }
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
    <div ref={studioRootRef} className="studio" style={{ ['--accent' as string]: studio.accent }}>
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
          {savePillLabel({ saveStatus, cloudStatus, hasUser: Boolean(user), lastSavedAt, lastSyncedAt, offline: !online })}
        </span>
        <div className="row-gap">
          <button className="icon-btn" title="Undo (Ctrl+Z)" disabled={!past.length} onClick={() => st().undo()}><Undo2 size={17} /></button>
          <button className="icon-btn" title="Redo (Ctrl+Y)" disabled={!future.length} onClick={() => st().redo()}><Redo2 size={17} /></button>
          <button className="btn ghost small" onClick={() => { st().persist(); st().logMsg(user ? 'Saved locally — cloud sync follows automatically.' : 'Saved locally in this browser.', 'success'); }}><Save size={15} /> {L('save')}</button>
          <select value={collabRole} aria-label="Your access role" title="Access role — gates editing (Reviewer comments, Viewer inspects)" onChange={(e) => st().setCollabRole(e.target.value as typeof collabRole)}>
            <option value="owner">Owner</option><option value="editor">Editor</option><option value="reviewer">Reviewer</option><option value="viewer">Viewer</option>
          </select>
          <button className={`btn small ${drawer === 'review' ? 'primary' : 'ghost'}`} onClick={() => setDrawer(drawer === 'review' ? null : 'review')} title="Realism review — clashes, floating parts, evidence labels"><BadgeCheck size={15} /> Review</button>
          <button className={`btn small ${drawer === 'simulate' ? 'primary' : 'ghost'}`} onClick={() => setDrawer(drawer === 'simulate' ? null : 'simulate')} title="Mass, beam, daylight and electrical estimates with stated assumptions"><Calculator size={15} /> Analyse</button>
          <button className={`btn small ${drawer === 'comments' ? 'primary' : 'ghost'}`} onClick={() => setDrawer(drawer === 'comments' ? null : 'comments')} title="Comments, share links and presence"><MessageSquare size={15} /> {L('comments')}{(project.comments ?? []).filter((c) => !c.resolved).length ? ` (${(project.comments ?? []).filter((c) => !c.resolved).length})` : ''}</button>
          <button className="btn ghost small" onClick={() => importRef.current?.click()} title="Import .ga1a, .glb/.gltf or .dxf (validated, summarised)"><Upload size={15} /> Import</button>
          <input ref={importRef} type="file" accept=".ga1a,.json,.glb,.gltf,.dxf" hidden onChange={(e) => { void onImportFile(e.target.files?.[0]); e.target.value = ''; }} aria-label="Import file" />
          <button className="icon-btn" title="Keyboard shortcuts (?)" onClick={() => setShowShortcuts((v) => !v)} aria-pressed={showShortcuts}><Keyboard size={17} /></button>
          <button className="icon-btn" title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen design window — all tools stay inside (F)'} aria-label="Toggle full screen design window" aria-pressed={isFullscreen} onClick={toggleFullscreen}>{isFullscreen ? <Minimize size={17} /> : <Maximize size={17} />}</button>
          <button className="icon-btn" title="Copy share link to this project" onClick={() => void copyShareLink()}><Link2 size={17} /></button>
          <UserChip compact />
          <button className={`btn small ${assistantOpen ? 'primary' : 'ghost'}`} onClick={() => st().setAssistantOpen(!assistantOpen)}><Sparkles size={15} /> {L('assistant')}</button>
          <button className={`btn small ${generatorOpen ? 'primary' : 'ghost'}`} onClick={() => st().setGeneratorOpen(!generatorOpen)} title="Generate complete models + auto-complete designs"><Wand2 size={15} /> {L('generate')}</button>
          <button className={`btn small ${customiseOpen ? 'primary' : 'ghost'}`} onClick={() => st().setCustomiseOpen(!customiseOpen)} title="Theme, environment, snap and system customisation"><SlidersHorizontal size={15} /> {L('customise')}</button>
          <div className="export-menu-wrap">
            <button className="btn primary small" onClick={() => setExportOpen((v) => !v)} aria-haspopup="menu" aria-expanded={exportOpen}><Download size={15} /> {L('export')}</button>
            {exportOpen && (
              <div className="export-menu" role="menu">
                <button onClick={() => doExport('json')}>Native project (.ga1a JSON)</button>
                <button onClick={() => doExport('stl-all')}>STL mesh — whole project</button>
                <button disabled={!selected} onClick={() => doExport('stl-sel')}>STL mesh — selected object</button>
                <button onClick={() => doExport('obj')}>OBJ mesh — whole project (with materials)</button>
                <button onClick={() => doExport('glb')}>GLB 3D model — whole project (binary glTF)</button>
                <button onClick={() => doExport('dxf')}>DXF plan — whole project (layers)</button>
                <button onClick={() => doExport('step')}>STEP (AP214 faceted mesh, not precise B-rep)</button>
                <button onClick={() => doExport('3mf')}>3MF mesh — whole project (3D printing)</button>
                <button onClick={() => doExport('ifc')}>IFC4 concept — whole project (by role)</button>
                <button onClick={() => doExport('pdf')}>PDF plan — whole project (vector)</button>
                <button onClick={() => doExport('bom')}>BOM / schedule (CSV)</button>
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
          <h3>{L('addObjects')}</h3>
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

          {toolsForStudio(project.studio).length > 0 && (
            <>
              <h3><Wrench size={15} /> {studio.name} tools</h3>
              <p className="fineprint">Discipline assemblies placed at the active level as editable, role-tagged parts.</p>
              <div className="palette">
                {toolsForStudio(project.studio).map((tool) => (
                  <button key={tool.id} className="palette-btn" title={tool.hint} onClick={() => {
                    const lvl = (project.levels ?? []).find((l) => l.id === activeLevelId) ?? (project.levels ?? [])[0];
                    const n = placedCount.current; placedCount.current += 1;
                    const dx = ((n % 4) - 1.5) * 3.2, dz = (Math.floor(n / 4) % 3 - 1) * 3.2;
                    st().addObjectsBatch(offsetBatch(tool.build(lvl?.elevation ?? 0), dx, dz), { replace: false, label: `Placed “${tool.label}” at ${lvl?.name ?? 'Level 0'} (concept assembly).` });
                  }}>
                    <Layers size={18} /><span>{tool.label}</span>
                  </button>
                ))}
              </div>
              <h4>Levels</h4>
              <div className="level-list">
                {(project.levels ?? []).map((lvl) => (
                  <label key={lvl.id} className={`level-row ${lvl.id === activeLevelId ? 'on' : ''}`}>
                    <input type="radio" name="active-level" checked={lvl.id === activeLevelId} onChange={() => st().setActiveLevel(lvl.id)} aria-label={`Activate level ${lvl.name}`} />
                    <span>{lvl.name}</span><strong>{lvl.elevation.toFixed(2)} m</strong>
                    <button className="icon-btn tiny danger-ic" title="Delete level" onClick={(e) => { e.preventDefault(); st().deleteLevel(lvl.id); }}><Trash2 size={13} /></button>
                  </label>
                ))}
              </div>
              <form className="level-form" onSubmit={(e) => { e.preventDefault(); st().addLevel(newLevelName, newLevelElev); setNewLevelName(''); }}>
                <input value={newLevelName} onChange={(e) => setNewLevelName(e.target.value)} placeholder="Level name" aria-label="New level name" />
                <input type="number" step={0.1} value={newLevelElev} onChange={(e) => setNewLevelElev(Number.parseFloat(e.target.value) || 0)} aria-label="New level elevation in metres" />
                <button className="btn ghost small" type="submit">Add level</button>
              </form>
            </>
          )}

          <h3><PenLine size={15} /> {L('sketch')}</h3>
          <p className="fineprint">{(project.sketches ?? []).length} sketch entit{(project.sketches ?? []).length === 1 ? 'y' : 'ies'} — drafting, schematic symbols/wires, DXF entities.</p>
          <button className="btn ghost small" onClick={() => st().setTab('sketch')}><PenLine size={14} /> Open sketch canvas</button>

          <h3>{L('modelTree')}</h3>
          <input className="search" value={treeQuery} onChange={(e) => setTreeQuery(e.target.value)} placeholder="Filter objects…" aria-label="Filter objects" />
          <div className="tree">
            {!grouped.length && <p className="fineprint">No objects{treeQuery ? ' match the filter' : ''}.</p>}
            {grouped.map(([layer, objs]) => (
              <div key={layer} className="tree-layer">
                <div className="tree-layer-name"><Cuboid size={13} /> {layer} <span>({objs.length})</span></div>
                {objs.map((o) => {
                  const I = KIND_ICONS[o.kind];
                  return (
                    <div key={o.id} className={`tree-row ${selectedIds.includes(o.id) ? 'selected' : ''} ${!o.visible ? 'hidden-obj' : ''}`}>
                      <input type="checkbox" checked={selectedIds.includes(o.id)} onChange={() => st().select(o.id, { additive: true })} title="Add to multi-selection" aria-label={`Add ${o.name} to selection`} />
                      <button className="tree-main" onClick={(e) => { if (e.shiftKey || e.metaKey || e.ctrlKey) st().select(o.id, { additive: true }); else st().select(o.id); }} title={`${o.name} (Shift-click: multi-select)`}>
                        <span className="swatch" style={{ background: o.color }} />
                        <I size={14} />
                        <span className="tree-name">{o.name}</span>
                        {o.groupId && <span className="pill mini" title={`Group: ${groupLabel(o.groupId)}`}>{groupLabel(o.groupId)}</span>}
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
              <button className={tab === 'plan' ? 'on' : ''} onClick={() => st().setTab('plan')}>{L('plan2d')}</button>
              <button className={tab === 'sketch' ? 'on' : ''} onClick={() => st().setTab('sketch')}>{L('sketch')}</button>
              <button className={tab === 'drawing' ? 'on' : ''} onClick={() => st().setTab('drawing')}>{L('drawing')}</button>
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
                <button className={`toggle-btn ${measureMode ? 'on' : ''}`} onClick={() => st().setMeasureMode(!measureMode)} aria-pressed={measureMode} title="Measure tool: click two points in the viewport"><Ruler size={14} /> Measure</button>
                <button className="toggle-btn" onClick={() => st().requestCamera('tour')} title="Presentation tour: cycles Iso → Front → Right → Top"><Play size={14} /> Tour</button>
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
            <button
              className="icon-btn viewport-fs-btn"
              title={isFullscreen ? 'Exit full screen (Esc)' : 'Full screen design window — all tools stay inside (F)'}
              aria-label="Toggle full screen design window"
              aria-pressed={isFullscreen}
              onClick={toggleFullscreen}
            >{isFullscreen ? <Minimize size={16} /> : <Maximize size={16} />}</button>
            {tab === '3d' && (
              <>
                <Viewport3D
                  objects={project.objects} selectedId={selectedId} selectedIds={selectedIds} measureMode={measureMode}
                  onMeasureComplete={(a, b) => st().addMeasurement(a, b, 'Measure')}
                  showGrid={showGrid} showAxes={showAxes} cameraCmd={cameraCmd}
                  environment={project.environment ?? 'studio'} envIntensity={cust.envIntensity} shadows={cust.shadows} snapStep={cust.snapStep}
                  screenshotNonce={screenshotNonce} projectName={project.name}
                />
                <div className="viewport-hints">
                  <span>Drag background to orbit · scroll to zoom · right-drag to pan</span>
                  <span>Drag an object to move it · Shift-click for multi-select · <kbd>Del</kbd> delete · <kbd>Ctrl+D</kbd> duplicate · arrows nudge</span>
                </div>
              </>
            )}
            {tab === 'plan' && <PlanView project={project} objects={project.objects} selectedId={selectedId} selectedIds={selectedIds} />}
            {tab === 'sketch' && <SketchCanvas project={project} />}
            {tab === 'drawing' && <DrawingView project={project} objects={project.objects} />}
            {drawer === 'review' && <ReviewDrawer project={project} onClose={() => setDrawer(null)} />}
            {drawer === 'simulate' && <SimulationDrawer project={project} onClose={() => setDrawer(null)} />}
            {drawer === 'comments' && <CommentsDrawer project={project} onClose={() => setDrawer(null)} />}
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
              <span className="fineprint">Shortcuts: Ctrl+Z/Y undo/redo · Ctrl+S save · F full screen · Esc deselect/exit</span>
            </div>
          </div>
        </main>

        {/* RIGHT: properties */}
        {rightOpen && <aside className="panel right-panel">
          {selectedIds.length > 1 ? (
            <>
              <h3>{selectedIds.length} objects selected</h3>
              <p className="fineprint">Bulk operations apply to unlocked parts only and are one undo step each.</p>
              <div className="measure-card">
                <div><span>Selection volume (approx)</span><strong>{formatVolume(project.objects.filter((o) => selectedIds.includes(o.id)).reduce((n2, o) => n2 + approxVolume(o), 0), project.units)}</strong></div>
              </div>
              <h4>Align (to first selected)</h4>
              <div className="prop-row wrap-gap">
                {(['left', 'centreX', 'right', 'back', 'centreZ', 'front', 'bottom', 'centreY', 'top'] as const).map((m) => (
                  <button key={m} className="btn ghost small" onClick={() => st().alignSelected(m)}>{m === 'centreX' ? 'Centre X' : m === 'centreZ' ? 'Centre Z' : m === 'centreY' ? 'Centre Y' : m}</button>
                ))}
              </div>
              <div className="prop-row wrap-gap">
                <button className="btn ghost small" disabled={selectedIds.length < 3} onClick={() => st().distributeSelected(0)}>Distribute X</button>
                <button className="btn ghost small" disabled={selectedIds.length < 3} onClick={() => st().distributeSelected(2)}>Distribute Z</button>
                <button className="btn ghost small" onClick={() => st().explodeSelected()} title="Offset parts apart from their centroid (undo re-assembles)">Explode assembly</button>
              </div>
              <h4>Group</h4>
              <div className="prop-row wrap-gap">
                <input value={groupName} onChange={(e) => setGroupName(e.target.value)} placeholder="Group name" aria-label="Group name" />
                <button className="btn ghost small" onClick={() => st().groupObjects(selectedIds, groupName)}>Group</button>
                <button className="btn ghost small" onClick={() => st().ungroupObjects(selectedIds)}>Ungroup</button>
              </div>
              <h4>Appearance &amp; layer (all)</h4>
              <div className="swatches">
                {SWATCHES.map((c) => (
                  <button key={c} className="swatch-btn" style={{ background: c }} title={c} aria-label={`Set all colours ${c}`} onClick={() => st().patchObjects(selectedIds, { color: c })} />
                ))}
              </div>
              <label className="field"><span>Layer (all)</span>
                <select value={bulkLayer} onChange={(e) => { setBulkLayer(e.target.value); st().patchObjects(selectedIds, { layer: e.target.value }); }}>
                  {[...new Set([bulkLayer, ...layers, 'Layer 1'])].map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
              <div className="prop-row wrap-gap">
                <button className="btn ghost small" onClick={() => st().patchObjects(selectedIds, { visible: !project.objects.find((o) => o.id === selectedId)?.visible })}><Eye size={14} /> Toggle visibility</button>
                <button className="btn ghost small" onClick={() => st().patchObjects(selectedIds, { locked: !project.objects.find((o) => o.id === selectedId)?.locked })}><Lock size={14} /> Toggle lock</button>
              </div>
              <div className="prop-row wrap-gap">
                <button className="btn ghost small" onClick={() => st().duplicateObjects(selectedIds)}><Copy size={15} /> Duplicate selection</button>
                <button className="btn danger small" onClick={() => st().deleteObjects(selectedIds)}><Trash2 size={15} /> Delete selection</button>
              </div>
              <p className="fineprint">Tip: measure the gap between two selected parts from the Project panel below after reducing selection, or use the Measure tool in the 3D toolbar.</p>
            </>
          ) : selected && dims ? (
            <>
              <h3>{L('properties')}</h3>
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
              <h4>Function &amp; evidence</h4>
              <TextCommit label="Functional role" value={selected.role ?? ''} onCommit={(v) => st().patchObject(selected.id, { role: v.trim() || undefined }, { commit: false })} />
              <label className="field"><span>Confidence (evidence label)</span>
                <select value={selected.confidence ?? 'conceptual'} onChange={(e) => st().patchObject(selected.id, { confidence: e.target.value as Confidence })}>
                  {(['verified', 'calculated', 'estimated', 'conceptual', 'unknown', 'requires-review'] as Confidence[]).map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
              <label className="field"><span>Material profile (PBR)</span>
                <select value={selected.materialProfile ?? profileForObject(selected).id} onChange={(e) => st().patchObject(selected.id, { materialProfile: e.target.value })} aria-label="Material profile">
                  {MATERIAL_PROFILE_LIST.map((pr) => <option key={pr.id} value={pr.id}>{pr.label}</option>)}
                </select>
              </label>
              <p className="fineprint">Profile: {profileForObject(selected).label} — roughness {profileForObject(selected).roughness} · metalness {profileForObject(selected).metalness}{profileForObject(selected).densityKgM3 ? ` · density ~${profileForObject(selected).densityKgM3} kg/m³ (estimated)` : ''}. {profileForObject(selected).note}</p>
              <TextCommit label="Design intent / notes" value={selected.notes ?? ''} onCommit={(v) => st().patchObject(selected.id, { notes: v.trim() || undefined }, { commit: false })} />
              <button className="btn ghost small" onClick={() => st().patchObject(selected.id, { role: inferRole(selected), materialProfile: profileForObject(selected).id })}>Auto-assign role &amp; profile from name</button>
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
              <h3>{L('project')}</h3>
              <div className="measure-card">
                <div><span>Studio</span><strong>{studio.name}</strong></div>
                <div><span>Objects</span><strong>{project.objects.length}</strong></div>
                <div><span>Visible volume (approx)</span><strong>{formatVolume(sceneVolume, project.units)}</strong></div>
                <div><span>Created</span><strong>{new Date(project.createdAt).toLocaleString()}</strong></div>
                <div><span>Schema</span><strong>GA1A native v1 (.ga1a)</strong></div>
              </div>
              <p className="fineprint">Select an object in the viewport, plan, or tree to edit its transform, dimensions, colour, layer and visibility.</p>
              {(project.measurements ?? []).length > 0 && (
                <>
                  <h4>Measurements ({(project.measurements ?? []).length})</h4>
                  <ul className="checkpoint-list">
                    {(project.measurements ?? []).map((m) => (
                      <li key={m.id}>
                        <span><strong>{m.label}</strong><small>{formatLength(Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]), project.units)} · [{m.a.map((v) => v.toFixed(1)).join(', ')}] → [{m.b.map((v) => v.toFixed(1)).join(', ')}]</small></span>
                        <button className="btn ghost small" onClick={() => st().deleteMeasurement(m.id)}>Delete</button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <h4>By kind</h4>
              <ul className="kind-counts">
                {PRIMITIVE_KINDS.filter((k) => project.objects.some((o) => o.kind === k)).map((k) => {
                  const I = KIND_ICONS[k];
                  return <li key={k}><I size={14} /> {KIND_LABELS[k]} <strong>{project.objects.filter((o) => o.kind === k).length}</strong></li>;
                })}
              </ul>
            </>
          )}

          <h3 className="checkpoint-head"><Flag size={15} /> {L("checkpoints")}</h3>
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
            <div className="prop-row wrap-gap" style={{ marginTop: 10 }}>
              <button className="btn ghost small" onClick={() => { downloadFile('ga1a-diagnostics.json', formatDiagnostics({ userAgent: navigator.userAgent, locale, cloudStatus, projectCount: projects.length, activeProject: project.name, log, errors: loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null) }), 'application/json'); st().logMsg('Diagnostics bundle downloaded (review before sharing).', 'success'); }}><Download size={14} /> Download diagnostics</button>
              <span className="fineprint">Local error capture only — nothing is sent to a third party.</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
