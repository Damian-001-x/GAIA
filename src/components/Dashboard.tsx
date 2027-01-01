import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, Box, Car, Copy, Cpu, Factory, FileJson, FolderOpen, Home, Landmark, Package, Pin,
  Plane, Plus, Sparkles, Trash2, Building2, Wrench, Download, Shield,
} from 'lucide-react';
import type { EnvId, Ga1aProject, StudioId, UnitSystem } from '../lib/domain';
import { ENVIRONMENTS, STUDIOS, dimensions, studioById } from '../lib/domain';
import { savePillLabel, useGa1a } from '../lib/store';
import { UserChip } from './AuthPanel';
import { isSupabaseConfigured } from '../lib/supabase';
import { createProject } from '../lib/domain';
import { parseGlb, GLB_MAX_BYTES } from '../lib/gltf';
import { parseDxf } from '../lib/cadFormats';
import { formatDiagnostics, loadCapturedErrors } from '../lib/reporting';
import { downloadFile } from '../lib/exporters';
import { t as translate } from '../lib/i18n';

const STUDIO_ICONS: Record<StudioId, typeof Box> = {
  core: Box, architecture: Building2, mechanical: Wrench, product: Package,
  automotive: Car, aerospace: Plane, electrical: Cpu, industrial: Factory,
};

function MiniPlan({ project }: { project: Ga1aProject }) {
  const visible = project.objects.filter((o) => o.visible);
  const b = { minX: -4, maxX: 4, minZ: -4, maxZ: 4 };
  for (const o of visible) {
    const d = dimensions(o);
    b.minX = Math.min(b.minX, o.position[0] - d[0] / 2);
    b.maxX = Math.max(b.maxX, o.position[0] + d[0] / 2);
    b.minZ = Math.min(b.minZ, o.position[2] - d[2] / 2);
    b.maxZ = Math.max(b.maxZ, o.position[2] + d[2] / 2);
  }
  const sx = (x: number) => 8 + ((x - b.minX) / (b.maxX - b.minX)) * 184;
  const sz = (z: number) => 8 + ((z - b.minZ) / (b.maxZ - b.minZ)) * 84;
  return (
    <svg viewBox="0 0 200 100" className="mini-plan" aria-hidden="true">
      <rect width="200" height="100" fill="#0b1220" />
      {visible.map((o) => {
        const d = dimensions(o);
        const w = Math.max(3, (d[0] / (b.maxX - b.minX)) * 184);
        const h = Math.max(3, (d[2] / (b.maxZ - b.minZ)) * 84);
        const isRound = o.kind !== 'box' && o.kind !== 'plane';
        return isRound ? (
          <ellipse key={o.id} cx={sx(o.position[0])} cy={sz(o.position[2])} rx={w / 2} ry={h / 2} fill={o.color} fillOpacity="0.8" />
        ) : (
          <rect key={o.id} x={sx(o.position[0]) - w / 2} y={sz(o.position[2]) - h / 2} width={w} height={h} rx="2" fill={o.color} fillOpacity="0.8" />
        );
      })}
      {!visible.length && <text x="100" y="54" textAnchor="middle" fill="#64748b" fontSize="11">empty canvas</text>}
    </svg>
  );
}

export default function Dashboard() {
  const projects = useGa1a((s) => s.projects);
  const pinnedIds = useGa1a((s) => s.pinnedIds);
  const log = useGa1a((s) => s.log);
  const saveStatus = useGa1a((s) => s.saveStatus);
  const lastSavedAt = useGa1a((s) => s.lastSavedAt);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const lastSyncedAt = useGa1a((s) => s.lastSyncedAt);
  const user = useGa1a((s) => s.user);
  const locale = useGa1a((s) => s.locale);
  const { createNewProject, openProject, deleteProject, duplicateProject, togglePin, importProjectData } = useGa1a.getState();

  const [name, setName] = useState('Harbour workshop concept');
  const [studio, setStudio] = useState<StudioId>('core');
  const [template, setTemplate] = useState<'blank' | StudioId>('core');
  const [units, setUnits] = useState<UnitSystem>('metric');
  const [environment, setEnvironment] = useState<EnvId>('studio');
  const [query, setQuery] = useState('');
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const sorted = useMemo(() => {
    const list = [...projects].filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
    return list.sort((a, b) => {
      const pa = pinnedIds.includes(a.id) ? 0 : 1;
      const pb = pinnedIds.includes(b.id) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [projects, pinnedIds, query]);

  const totalObjects = projects.reduce((n, p) => n + p.objects.length, 0);
  const Icon = STUDIO_ICONS[studio];

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    const st = useGa1a.getState();
    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
        if (file.size > GLB_MAX_BYTES) { st.logMsg(`Import failed (${file.name}): exceeds the 25 MB glTF safety limit.`, 'error'); return; }
        const data = lower.endsWith('.glb') ? await file.arrayBuffer() : await file.text();
        const result = await parseGlb(data, file.name);
        const project = createProject(file.name.replace(/\.(glb|gltf)$/i, ''), 'core', 'blank', 'metric', 'studio');
        const imported = { ...project, objects: [...project.objects, ...result.objects] };
        st.importProjectData(JSON.stringify(imported), file.name);
        result.summary.forEach((line) => st.logMsg(line, 'info'));
      } else if (lower.endsWith('.dxf')) {
        if (file.size > 10 * 1024 * 1024) { st.logMsg(`Import failed (${file.name}): exceeds the 10 MB safety limit.`, 'error'); return; }
        const result = parseDxf(await file.text());
        const project = createProject(file.name.replace(/\.dxf$/i, ''), 'core', 'blank', 'metric', 'studio');
        const withSketches = { ...project, sketches: result.sketches };
        st.importProjectData(JSON.stringify(withSketches), file.name);
        result.summary.forEach((line) => st.logMsg(line, 'info'));
      } else {
        importProjectData(await file.text(), file.name);
      }
    } catch (e) {
      st.logMsg(`Import failed (${file.name}): ${(e as Error).message}`, 'error');
    }
  };

  return (
    <div className="dashboard">
      <header className="topnav">
        <button className="brand brand-link-btn" onClick={() => { window.location.hash = '#/'; }} title="GA1A home page" aria-label="GA1A home page">
          <span className="brand-mark">G<span>1</span>A</span><span className="brand-sub">Universal Design &amp; Engineering</span>
        </button>
        <div className="topnav-right">
          <span className={`save-pill ${cloudStatus === 'error' ? 'error' : cloudStatus === 'synced' ? 'saved' : saveStatus}`} title={user ? `Signed in as ${user.email}` : isSupabaseConfigured ? 'Sign in to sync projects to the cloud' : 'Cloud accounts are not configured in this build'}>
            {savePillLabel({ saveStatus, cloudStatus, hasUser: Boolean(user), lastSavedAt, lastSyncedAt })}
          </span>
          <button className="btn ghost" onClick={() => { window.location.hash = '#/'; }} title="Home page"><Home size={16} /> Home</button>
          <UserChip />
          <button className="btn ghost" onClick={() => fileRef.current?.click()} title="Import .ga1a project, .glb/.gltf model or .dxf drawing (validated, summarised)"><FileJson size={16} /> Import</button>
          <button className="btn ghost" onClick={() => { window.location.hash = '#/admin'; }} title="Admin console — management, repairs & maintenance"><Shield size={16} /> Admin</button>
          <input ref={fileRef} type="file" accept=".ga1a,.json,.glb,.gltf,.dxf" hidden onChange={(e) => { void onImport(e.target.files?.[0]); e.target.value = ''; }} />
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><Sparkles size={14} /> GA1A · website-first MVP · Phase 0–2 vertical slice</p>
          <h1>One connected project.<br />Every way you design it.</h1>
          <p className="lede">
            Buildings, machines, vehicles, aircraft concepts, products and plants — modelled once in a
            shared project, inspected in 3D, planned in 2D, and exported from the same live model.
            Concept-stage tooling, honestly labelled: nothing here claims certification.
          </p>
          <div className="hero-stats">
            <span><strong>{projects.length}</strong> projects</span>
            <span><strong>{totalObjects}</strong> objects</span>
            <span><strong>{STUDIOS.length}</strong> studios</span>
            <span><strong>10+</strong> exports · JSON · STL · GLB · DXF · STEP · 3MF · IFC · PDF · SVG · OBJ</span>
          </div>
        </div>

        <form className="create-card" onSubmit={(e) => { e.preventDefault(); createNewProject(name, studio, template, units, environment); }}>
          <h2><Plus size={18} /> Create a project</h2>
          <label className="field"><span>Project name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Depot layout concept" maxLength={80} />
          </label>
          <label className="field"><span>Studio</span>
            <select value={studio} onChange={(e) => { const v = e.target.value as StudioId; setStudio(v); setTemplate(v); }}>
              {STUDIOS.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="field"><span>Starting template</span>
            <select value={template} onChange={(e) => setTemplate(e.target.value as 'blank' | StudioId)}>
              <option value="blank">Blank canvas (ground slab)</option>
              <option value={studio}>{studioById(studio).name} concept template</option>
            </select>
          </label>
          <div className="field"><span>Units (stored in metres)</span>
            <div className="segmented" role="group" aria-label="Units">
              <button type="button" className={units === 'metric' ? 'on' : ''} onClick={() => setUnits('metric')}>Metric · m</button>
              <button type="button" className={units === 'imperial' ? 'on' : ''} onClick={() => setUnits('imperial')}>Imperial · ft/in</button>
            </div>
          </div>
          <label className="field"><span>Real-world environment</span>
            <select value={environment} onChange={(e) => setEnvironment(e.target.value as EnvId)}>
              {ENVIRONMENTS.map((e) => <option key={e.id} value={e.id}>{e.name} — {e.description}</option>)}
            </select>
          </label>
          <button className="btn primary big" type="submit"><Icon size={18} /> Create &amp; open studio</button>
          <p className="fineprint">{user
            ? 'Saved to this browser and synced to your cloud account automatically.'
            : isSupabaseConfigured
              ? 'Saved to this browser automatically — sign in (top right) to sync across devices.'
              : 'Saved to this browser automatically.'}</p>
        </form>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Your projects</h2>
          <input className="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={translate("searchProjects", locale)} aria-label="Search projects" />
        </div>
        {!sorted.length && (
          <div className="empty-state">
            <FolderOpen size={28} />
            <p>{query ? `No projects match “${query}”.` : 'No projects yet. Create your first above — it takes five seconds.'}</p>
          </div>
        )}
        <div className="project-grid">
          {sorted.map((p) => {
            const SIcon = STUDIO_ICONS[p.studio];
            const renaming = renameId === p.id;
            return (
              <article key={p.id} className="project-card">
                <MiniPlan project={p} />
                <div className="project-body">
                  {renaming ? (
                    <form onSubmit={(e) => { e.preventDefault(); const st = useGa1a.getState(); st.openProject(p.id); st.renameActive(renameText); st.closeStudio(); setRenameId(null); }}>
                      <input autoFocus value={renameText} onChange={(e) => setRenameText(e.target.value)} aria-label="New project name" />
                      <button className="btn primary small" type="submit">Save name</button>
                    </form>
                  ) : (
                    <h3 title={p.name}>{p.name}</h3>
                  )}
                  <p className="project-meta">
                    <span className="studio-chip" style={{ ['--accent' as string]: studioById(p.studio).accent }}><SIcon size={13} /> {studioById(p.studio).name}</span>
                    <span>{p.objects.length} objects</span>
                    <span>{p.units === 'metric' ? 'm' : 'ft/in'}</span>
                    <span>{new Date(p.updatedAt).toLocaleDateString()}</span>
                  </p>
                  <div className="card-actions">
                    <button className="btn primary small" onClick={() => openProject(p.id)}><FolderOpen size={15} /> Open studio</button>
                    <button className="btn ghost small" title={pinnedIds.includes(p.id) ? 'Unpin' : 'Pin to top'} onClick={() => togglePin(p.id)} aria-pressed={pinnedIds.includes(p.id)}><Pin size={15} fill={pinnedIds.includes(p.id) ? 'currentColor' : 'none'} /></button>
                    <button className="btn ghost small" title="Duplicate" onClick={() => duplicateProject(p.id)}><Copy size={15} /></button>
                    <button className="btn ghost small" title="Rename" onClick={() => { setRenameId(p.id); setRenameText(p.name); }}>Rename</button>
                    <button className="btn danger small" title="Delete project" onClick={() => { if (window.confirm(`Delete “${p.name}”? This cannot be undone.`)) deleteProject(p.id); }}><Trash2 size={15} /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="section">
        <h2>Studios — one project model, specialist lenses</h2>
        <div className="studio-grid">
          {STUDIOS.map((s) => {
            const SIcon = STUDIO_ICONS[s.id];
            return (
              <button key={s.id} type="button" className={`studio-card ${studio === s.id ? 'chosen' : ''}`} onClick={() => { setStudio(s.id); setTemplate(s.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <SIcon size={22} style={{ color: s.accent }} />
                <strong>{s.name}</strong>
                <span>{s.tagline}</span>
                <em>{s.id === 'core' ? 'Full shared workspace' : 'Template + specialist concept tools'}</em>
              </button>
            );
          })}
        </div>
      </section>

      <section className="section two-col">
        <div className="panel-card">
          <h2><Landmark size={18} /> Recent activity</h2>
          {log.length ? (
            <ul className="activity">{log.slice(0, 8).map((e) => <li key={e.id}><span className={`tone-${e.tone}`}>{e.text}</span><time>{new Date(e.at).toLocaleTimeString()}</time></li>)}</ul>
          ) : <p className="fineprint">Nothing yet.</p>}
        </div>
        <div className="panel-card warn-card">
          <h2><AlertTriangle size={18} /> Honest boundaries</h2>
          <ul className="boundaries">
            <li>Display meshes, not a certified CAD kernel — STEP export is faceted tessellation; precise B-rep is ADR-0002's geometry-service milestone.</li>
            <li>Concept tools/templates (houses, vehicles, aircraft…) are starting shapes, never build- or flight-ready designs.</li>
            <li>Cloud sync is per-account and last-write-wins per project — an offline copy always remains on each device.</li>
            <li>Estimates (mass, deflection, loads) carry stated assumptions and confidence labels — qualified review required.</li>
          </ul>
          <button className="btn ghost small" onClick={() => { downloadFile('ga1a-diagnostics.json', formatDiagnostics({ userAgent: navigator.userAgent, locale, cloudStatus, projectCount: projects.length, log, errors: loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null) }), 'application/json'); useGa1a.getState().logMsg('Diagnostics bundle downloaded (review before sharing).', 'success'); }}><Download size={14} /> Download diagnostics</button>
        </div>
      </section>

      <footer className="footer">GA1A — Universal Design &amp; Engineering Platform · MVP vertical slice · Model-first: change the model, the plan and drawings follow.</footer>
    </div>
  );
}
