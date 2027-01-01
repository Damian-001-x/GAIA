import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AlertTriangle, Bot, CheckCircle2, Cloud, Download, FolderOpen, Gauge,
  Home, Info, RefreshCw, ShieldCheck, Trash2, Upload, Wrench, XCircle,
} from 'lucide-react';
import { useGa1a } from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  authChecklist, buildFullBackup, estimateStorageQuota, formatBytes, isAdminEmail,
  parseFullBackup, repairProject, scanProject, storageUsage, type ProjectIssue,
} from '../lib/admin';
import { callChat, resolveTask } from '../lib/aiConfig';
import { formatDiagnostics, loadCapturedErrors, saveCapturedErrors, type CapturedError } from '../lib/reporting';
import { downloadFile } from '../lib/exporters';
import { serializeProject, studioById, validateProject, type Ga1aProject } from '../lib/domain';
import AiConfigPanel from './AiConfigPanel';
import { UserChip } from './AuthPanel';

type Tab = 'overview' | 'projects' | 'cloud' | 'diagnostics' | 'maintenance' | 'ai';

const TABS: { id: Tab; label: string; icon: typeof Gauge }[] = [
  { id: 'overview', label: 'Overview', icon: Gauge },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
  { id: 'cloud', label: 'Cloud & account', icon: Cloud },
  { id: 'diagnostics', label: 'Diagnostics', icon: Activity },
  { id: 'maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'ai', label: 'AI configuration', icon: Bot },
];

const GOOGLE_OAUTH_ENABLED = (import.meta.env.VITE_GOOGLE_OAUTH as string | undefined) === 'true';

function slug(name: string): string {
  return name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
}

/** What an AI task produced, labelled honestly with provider + model. */
interface AiNote { text: string; label: string }

export default function AdminConsole() {
  const user = useGa1a((s) => s.user);
  const setAuthOpen = useGa1a((s) => s.setAuthOpen);
  const [tab, setTab] = useState<Tab>('overview');

  const back = (hash: string) => { window.location.hash = hash; };

  if (!isAdminEmail(user?.email ?? null)) {
    return (
      <div className="admin-console">
        <header className="admin-head">
          <button className="brand brand-link-btn" onClick={() => back('#/')}><span className="brand-mark">G<span>1</span>A</span></button>
          <strong>Admin console</strong>
        </header>
        <main className="admin-main">
          <section className="admin-card">
            <h3><ShieldCheck size={17} /> Admin access restricted</h3>
            <p>
              This build has an admin allow-list configured (<code>VITE_ADMIN_EMAILS</code>). Sign in with an
              allow-listed account to open the console. The gate prevents accidents on a shared deployment —
              the hard security boundary remains Supabase Row Level Security (accounts only ever reach their own rows).
            </p>
            <div className="row-gap">
              <button className="btn primary" onClick={() => setAuthOpen(true)}>Sign in</button>
              <button className="btn ghost" onClick={() => back('#/app')}><Home size={15} /> Dashboard</button>
            </div>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="admin-console">
      <header className="admin-head">
        <button className="brand brand-link-btn" onClick={() => back('#/')} title="GA1A home page">
          <span className="brand-mark">G<span>1</span>A</span><span className="brand-sub">Universal Design &amp; Engineering</span>
        </button>
        <div className="topnav-right">
          <span className="fineprint">{user ? `Signed in as ${user.email}` : 'Local mode — this browser only'}</span>
          <button className="btn ghost" onClick={() => back('#/app')}><Home size={15} /> Dashboard</button>
          <UserChip />
        </div>
      </header>

      <nav className="admin-tabs" aria-label="Admin sections">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} className={`admin-tab ${tab === id ? 'on' : ''}`} onClick={() => setTab(id)} aria-pressed={tab === id}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </nav>

      <main className="admin-main">
        {tab === 'overview' && <OverviewPanel go={setTab} />}
        {tab === 'projects' && <ProjectsPanel />}
        {tab === 'cloud' && <CloudPanel />}
        {tab === 'diagnostics' && <DiagnosticsPanel />}
        {tab === 'maintenance' && <MaintenancePanel />}
        {tab === 'ai' && <AiConfigPanel />}
      </main>
    </div>
  );
}

// ------------------------------------------------------------------ overview

function OverviewPanel({ go }: { go: (tab: Tab) => void }) {
  const projects = useGa1a((s) => s.projects);
  const user = useGa1a((s) => s.user);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const aiConfig = useGa1a((s) => s.aiConfig);
  const [errors] = useState<CapturedError[]>(() => loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null));
  const [usage, setUsage] = useState<{ totalBytes: number; entries: { key: string; bytes: number }[] } | null>(null);
  const [quota, setQuota] = useState<{ usage: number | null; quota: number | null }>({ usage: null, quota: null });

  useEffect(() => {
    setUsage(storageUsage(typeof localStorage !== 'undefined' ? localStorage : null));
    void estimateStorageQuota().then(setQuota);
  }, []);

  const objectCount = useMemo(() => projects.reduce((n, p) => n + (p.objects?.length ?? 0), 0), [projects]);
  const boundTasks = useMemo(
    () => (['assistant', 'realism', 'repair', 'triage'] as const).filter((t) => resolveTask(aiConfig, t)).length,
    [aiConfig],
  );
  const checks = useMemo(() => authChecklist({
    configured: isSupabaseConfigured,
    origin: typeof window !== 'undefined' ? window.location.origin : '',
    googleEnabled: GOOGLE_OAUTH_ENABLED,
    signedInEmail: user?.email ?? null,
  }), [user]);

  return (
    <div className="admin-stack">
      <section className="admin-cards">
        <div className="health-card">
          <span className="health-value">{projects.length}</span>
          <span className="health-label">Local projects</span>
          <button className="link-btn" onClick={() => go('projects')}>Manage →</button>
        </div>
        <div className="health-card">
          <span className="health-value">{objectCount.toLocaleString()}</span>
          <span className="health-label">Modelled objects</span>
          <span className="fineprint">across all local projects</span>
        </div>
        <div className="health-card">
          <span className="health-value">{usage ? formatBytes(usage.totalBytes) : '…'}</span>
          <span className="health-label">Browser storage (GA1A)</span>
          {quota.quota ? <span className="fineprint">{Math.min(100, Math.round(((quota.usage ?? 0) / quota.quota) * 100))}% of origin quota</span> : <span className="fineprint">quota unknown</span>}
          <button className="link-btn" onClick={() => go('maintenance')}>Maintenance →</button>
        </div>
        <div className="health-card">
          <span className="health-value">{errors.length}</span>
          <span className="health-label">Captured errors</span>
          <button className="link-btn" onClick={() => go('diagnostics')}>Diagnostics →</button>
        </div>
        <div className="health-card">
          <span className="health-value">{boundTasks}/4</span>
          <span className="health-label">AI tasks with a model</span>
          <button className="link-btn" onClick={() => go('ai')}>AI configuration →</button>
        </div>
        <div className="health-card">
          <span className="health-value">{isSupabaseConfigured ? cloudStatus : 'local'}</span>
          <span className="health-label">Cloud sync</span>
          <button className="link-btn" onClick={() => go('cloud')}>Cloud &amp; account →</button>
        </div>
      </section>

      <section className="admin-card">
        <h3><ShieldCheck size={17} /> Sign-up &amp; auth self-check</h3>
        <p className="fineprint">Live diagnosis for this browser/origin. Server settings that cannot be read from the browser say so instead of guessing.</p>
        <ul className="checklist">
          {checks.map((item) => (
            <li key={item.label} className={`checklist-item is-${item.status}`}>
              {item.status === 'ok' ? <CheckCircle2 size={16} /> : item.status === 'warn' ? <AlertTriangle size={16} /> : <Info size={16} />}
              <span><strong>{item.label}</strong><small>{item.hint}</small></span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ projects

function ProjectsPanel() {
  const projects = useGa1a((s) => s.projects);
  const user = useGa1a((s) => s.user);
  const replaceProjectData = useGa1a((s) => s.replaceProjectData);
  const deleteProject = useGa1a((s) => s.deleteProject);
  const openProject = useGa1a((s) => s.openProject);
  const aiConfig = useGa1a((s) => s.aiConfig);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [report, setReport] = useState<{ name: string; fixes: string[] } | null>(null);
  const [aiNote, setAiNote] = useState<AiNote | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const validation = useMemo(() => {
    const map = new Map<string, { ok: boolean; errors: string[] }>();
    for (const p of projects) {
      const r = validateProject(p);
      map.set(p.id, { ok: r.ok, errors: r.errors ?? [] });
    }
    return map;
  }, [projects]);

  const doRepair = (project: Ga1aProject) => {
    const { project: repaired, fixes } = repairProject(project);
    if (fixes.length) replaceProjectData(repaired);
    setReport({ name: project.name, fixes });
    setAiNote(null);
  };

  const explainWithAi = async (fixes: string[]) => {
    setAiBusy(true);
    setAiNote(null);
    try {
      const res = await callChat(aiConfig, 'repair', [
        { role: 'system', content: 'You explain automated data-repair steps to a non-technical operator. Be brief, plain-language, and honest about what changed and any risk. GA1A is a concept-stage design tool; never claim engineering certification.' },
        { role: 'user', content: `An admin repair just applied these fixes to a project:\n${fixes.map((f) => `- ${f}`).join('\n')}\nExplain in 2-4 sentences what was wrong, what changed, and whether the user should review anything.` },
      ]);
      setAiNote({ text: res.text, label: `${res.providerName} · ${res.model}` });
    } catch (e) {
      setAiNote({ text: `AI explanation unavailable: ${(e as Error).message}`, label: 'AI error' });
    } finally {
      setAiBusy(false);
    }
  };

  const repairBound = Boolean(resolveTask(aiConfig, 'repair'));

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <div className="admin-card-head">
          <h3><FolderOpen size={17} /> Projects on this device</h3>
          <span className="fineprint">Repairs fix structural corruption only (ids, numbers, kinds, materials) — objects are never deleted. Every repair is reported and re-validated.</span>
        </div>
        {projects.length === 0 ? (
          <p className="fineprint">No local projects yet. Create one from the Dashboard — it will appear here for management.</p>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Project</th><th>Studio</th><th>Objects</th><th>Updated</th><th>Schema</th><th>Actions</th></tr></thead>
              <tbody>
                {projects.map((p) => {
                  const v = validation.get(p.id);
                  const expanded = expandedId === p.id;
                  const issues: ProjectIssue[] = expanded ? scanProject(p) : [];
                  return (
                    <FragmentRow key={p.id}>
                      <tr>
                        <td><strong>{p.name}</strong><small className="mono-input">{p.id}</small></td>
                        <td>{studioById(p.studio).name}</td>
                        <td className="num">{p.objects.length}</td>
                        <td>{new Date(p.updatedAt).toLocaleString()}</td>
                        <td>{v?.ok
                          ? <span className="pill is-ok"><CheckCircle2 size={12} /> Valid</span>
                          : <span className="pill is-bad"><XCircle size={12} /> {v?.errors.length ?? '?'} issue(s)</span>}
                        </td>
                        <td>
                          <div className="row-gap wrap-gap">
                            <button className="btn ghost small" onClick={() => setExpandedId(expanded ? null : p.id)}>{expanded ? 'Hide' : 'Inspect'}</button>
                            <button className="btn ghost small" onClick={() => doRepair(p)}><Wrench size={13} /> Repair</button>
                            <button className="btn ghost small" onClick={() => { openProject(p.id); window.location.hash = `#/studio/${encodeURIComponent(p.id)}`; }}>Open</button>
                            <button className="btn ghost small" onClick={() => downloadFile(`${slug(p.name)}.ga1a`, serializeProject(p), 'application/json')}><Download size={13} /> .ga1a</button>
                            <button
                              className="btn danger small"
                              onClick={() => {
                                const ok = window.confirm(`Delete “${p.name}” permanently from this browser?${user ? ' Its cloud copy will be removed on the next sync.' : ''}`);
                                if (ok) deleteProject(p.id);
                              }}
                            ><Trash2 size={13} /> Delete</button>
                          </div>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="inspect-row"><td colSpan={6}>
                          <strong>Schema validation:</strong>{' '}
                          {v?.ok ? 'passes cleanly.' : (v?.errors ?? []).join(' ')}
                          <div style={{ marginTop: 8 }}>
                            <strong>Integrity scan:</strong>{' '}
                            {issues.length === 0
                              ? 'no problems found.'
                              : <ul className="inspect-list">{issues.map((i, idx) => <li key={idx} className={i.severity === 'error' ? 'is-error-text' : ''}>{i.severity === 'error' ? '⛔' : '⚠'} {i.message}</li>)}</ul>}
                          </div>
                        </td></tr>
                      )}
                    </FragmentRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {report && (
        <section className="admin-card">
          <h3>Repair report — {report.name}</h3>
          {report.fixes.length === 0 ? (
            <p className="fineprint">No repairs needed: structure, ids and numbers are all sound.</p>
          ) : (
            <>
              <ul className="inspect-list">
                {report.fixes.map((f) => <li key={f}>{f}</li>)}
              </ul>
              <div className="row-gap">
                <button className="btn ghost small" onClick={() => { void explainWithAi(report.fixes); }} disabled={!repairBound || aiBusy}>
                  <Bot size={14} /> {aiBusy ? 'Asking model…' : 'Explain with AI'}
                </button>
                {!repairBound && <span className="fineprint">Bind a model to the “Repair explanations” task in AI configuration to enable plain-language explanations.</span>}
              </div>
            </>
          )}
          {aiNote && (
            <div className="ai-note" role="status">
              <strong>✦ {aiNote.label}</strong>
              <p>{aiNote.text}</p>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

// --------------------------------------------------------------------- cloud

function CloudPanel() {
  const user = useGa1a((s) => s.user);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const lastSyncedAt = useGa1a((s) => s.lastSyncedAt);
  const projects = useGa1a((s) => s.projects);
  const setAuthOpen = useGa1a((s) => s.setAuthOpen);
  const st = useGa1a.getState;

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <h3><Cloud size={17} /> Account &amp; sync</h3>
        {!isSupabaseConfigured ? (
          <p className="fineprint">Cloud accounts are not configured in this build — everything lives in this browser. See CLOUD.md for the one-time Supabase setup.</p>
        ) : user ? (
          <>
            <p>Signed in as <strong>{user.email}</strong></p>
            <ul className="inspect-list">
              <li>Sync state: <strong>{cloudStatus}</strong>{lastSyncedAt ? ` · last synced ${new Date(lastSyncedAt).toLocaleString()}` : ''}</li>
              <li>Local projects: <strong>{projects.length}</strong> (all upload on the next sync)</li>
              <li>Access control: Supabase Row Level Security — this account can only read/write its own project rows, regardless of this console.</li>
            </ul>
            <div className="row-gap wrap-gap">
              <button className="btn primary" onClick={() => { void st().syncNow(); }}><RefreshCw size={15} /> Sync now</button>
              <button className="btn ghost" onClick={() => { void st().signOut(); }}>Sign out</button>
            </div>
          </>
        ) : (
          <>
            <p className="fineprint">Signed out. Sign in to sync this browser’s projects to your account and reach them from any device. Without an account, everything still saves locally.</p>
            <div className="row-gap">
              <button className="btn primary" onClick={() => setAuthOpen(true)}>Sign in / create account</button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

// --------------------------------------------------------------- diagnostics

function DiagnosticsPanel() {
  const aiConfig = useGa1a((s) => s.aiConfig);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const projects = useGa1a((s) => s.projects);
  const activeId = useGa1a((s) => s.activeId);
  const log = useGa1a((s) => s.log);
  const [errors, setErrors] = useState<CapturedError[]>(() => loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null));
  const [aiNote, setAiNote] = useState<AiNote | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const triageBound = Boolean(resolveTask(aiConfig, 'triage'));

  const refresh = () => setErrors(loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null));
  const clear = () => {
    saveCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null, []);
    setErrors([]);
    useGa1a.getState().logMsg('Captured error log cleared from the admin console.', 'info');
  };
  const download = () => {
    const text = formatDiagnostics({
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
      locale: typeof navigator !== 'undefined' ? navigator.language : 'unknown',
      cloudStatus,
      projectCount: projects.length,
      activeProject: projects.find((p) => p.id === activeId)?.name,
      log,
      errors,
    });
    downloadFile('ga1a-diagnostics.json', text, 'application/json');
  };
  const triage = async () => {
    setAiBusy(true);
    setAiNote(null);
    try {
      const res = await callChat(aiConfig, 'triage', [
        { role: 'system', content: 'You triage a browser error log for a single-operator design app. Summarise likely causes and next steps in plain language. Do not invent errors that are not in the log.' },
        { role: 'user', content: `Summarise these captured errors (most recent first):\n${JSON.stringify(errors.slice(0, 10).map((e) => ({ message: e.message, source: e.source, at: e.at })), null, 2)}` },
      ]);
      setAiNote({ text: res.text, label: `${res.providerName} · ${res.model}` });
    } catch (e) {
      setAiNote({ text: `AI triage unavailable: ${(e as Error).message}`, label: 'AI error' });
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <div className="admin-card-head">
          <h3><Activity size={17} /> Captured errors (this browser)</h3>
          <span className="fineprint">Local-only log, newest first, capped at 20. Nothing is sent anywhere unless you download and share it.</span>
        </div>
        {errors.length === 0 ? (
          <p className="fineprint">No errors captured. Runtime errors and failed saves will appear here automatically.</p>
        ) : (
          <ul className="error-list">
            {errors.map((e) => (
              <li key={e.id}>
                <strong>{e.message}</strong>
                <small>{e.source} · {new Date(e.at).toLocaleString()}</small>
              </li>
            ))}
          </ul>
        )}
        <div className="row-gap wrap-gap">
          <button className="btn ghost small" onClick={refresh}><RefreshCw size={13} /> Refresh</button>
          <button className="btn ghost small" onClick={download}><Download size={13} /> Download diagnostics bundle</button>
          <button className="btn ghost small" onClick={() => { void triage(); }} disabled={!triageBound || aiBusy || errors.length === 0}>
            <Bot size={13} /> {aiBusy ? 'Asking model…' : 'AI triage summary'}
          </button>
          <button className="btn danger small" onClick={clear} disabled={errors.length === 0}><Trash2 size={13} /> Clear log</button>
        </div>
        {!triageBound && errors.length > 0 && (
          <p className="fineprint">Bind a model to the “Error triage” task in AI configuration to enable AI summaries.</p>
        )}
        {aiNote && (
          <div className="ai-note" role="status">
            <strong>✦ {aiNote.label}</strong>
            <p>{aiNote.text}</p>
          </div>
        )}
      </section>
    </div>
  );
}

// --------------------------------------------------------------- maintenance

function MaintenancePanel() {
  const projects = useGa1a((s) => s.projects);
  const replaceProjectData = useGa1a((s) => s.replaceProjectData);
  const importProjectsBatch = useGa1a((s) => s.importProjectsBatch);
  const resetLocalWorkspace = useGa1a((s) => s.resetLocalWorkspace);
  const user = useGa1a((s) => s.user);
  const fileRef = useRef<HTMLInputElement>(null);
  const [usage, setUsage] = useState<{ totalBytes: number; entries: { key: string; bytes: number }[] } | null>(null);
  const [quota, setQuota] = useState<{ usage: number | null; quota: number | null }>({ usage: null, quota: null });
  const [restoreNotes, setRestoreNotes] = useState<string[]>([]);
  const [repairSummary, setRepairSummary] = useState<string | null>(null);
  const [resetText, setResetText] = useState('');

  const refreshUsage = () => {
    setUsage(storageUsage(typeof localStorage !== 'undefined' ? localStorage : null));
    void estimateStorageQuota().then(setQuota);
  };
  useEffect(refreshUsage, []);

  const backup = () => {
    const errors = loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadFile(`ga1a-backup-${stamp}.json`, buildFullBackup(projects, errors), 'application/json');
  };

  const restore = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const { projects: incoming, errors: incomingErrors, warnings } = parseFullBackup(text);
    const notes = [...warnings];
    if (incoming.length) {
      importProjectsBatch(incoming);
      notes.push(`Restored ${incoming.length} project(s) — same-id projects were overwritten with the backup versions.`);
    }
    if (incomingErrors.length) {
      const current = loadCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null);
      const merged = [...incomingErrors, ...current.filter((e) => !incomingErrors.some((x) => x.id === e.id))].slice(0, 20);
      saveCapturedErrors(typeof localStorage !== 'undefined' ? localStorage : null, merged);
      notes.push(`Merged ${incomingErrors.length} captured error(s) into the local log.`);
    }
    if (!incoming.length && !incomingErrors.length) notes.push('Nothing was restored — the file contained no valid GA1A projects.');
    setRestoreNotes(notes);
    refreshUsage();
  };

  const repairAll = () => {
    let projectCount = 0;
    let fixCount = 0;
    for (const p of projects) {
      const { project, fixes } = repairProject(p);
      if (fixes.length) {
        replaceProjectData(project);
        projectCount += 1;
        fixCount += fixes.length;
      }
    }
    setRepairSummary(fixCount ? `Repaired ${projectCount} project(s) with ${fixCount} fix(es) total. Inspect each project above for details.` : 'All projects already structurally sound — no fixes needed.');
  };

  const doReset = () => {
    backup(); // always keep an escape hatch on disk first
    resetLocalWorkspace();
    setResetText('');
    refreshUsage();
  };

  const quotaPct = quota.quota && quota.usage !== null ? Math.min(100, Math.round((quota.usage / quota.quota) * 100)) : null;

  return (
    <div className="admin-stack">
      <section className="admin-card">
        <h3><Wrench size={17} /> Storage</h3>
        {usage ? (
          <>
            <p>Total GA1A storage in this browser: <strong>{formatBytes(usage.totalBytes)}</strong>{quotaPct !== null ? <> — {quotaPct}% of the origin quota ({formatBytes(quota.quota ?? 0)})</> : null}</p>
            <ul className="storage-list">
              {usage.entries.map((e) => (
                <li key={e.key}><span className="mono-input">{e.key}</span><span>{formatBytes(e.bytes)}</span></li>
              ))}
              {usage.entries.length === 0 && <li className="fineprint">Nothing stored yet.</li>}
            </ul>
          </>
        ) : <p className="fineprint">Reading storage…</p>}
        <button className="btn ghost small" onClick={refreshUsage}><RefreshCw size={13} /> Refresh</button>
      </section>

      <section className="admin-card">
        <h3>Backup &amp; restore</h3>
        <p className="fineprint">
          A full backup contains every local project plus the captured error log. It deliberately excludes
          account credentials and AI API keys. Restore overwrites same-id projects — download a backup first if unsure.
        </p>
        <div className="row-gap wrap-gap">
          <button className="btn primary" onClick={backup}><Download size={15} /> Download full backup</button>
          <button className="btn ghost" onClick={() => fileRef.current?.click()}><Upload size={15} /> Restore from backup…</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { void restore(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn ghost" onClick={repairAll}><Wrench size={15} /> Repair all projects</button>
        </div>
        {repairSummary && <p className="test-result is-ok" role="status">{repairSummary}</p>}
        {restoreNotes.length > 0 && (
          <ul className="inspect-list" style={{ marginTop: 8 }}>
            {restoreNotes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        )}
      </section>

      <section className="admin-card danger-zone">
        <h3><AlertTriangle size={17} /> Danger zone — reset local workspace</h3>
        <p className="fineprint">
          Deletes every project from this browser{user ? ' and queues their cloud copies for deletion on the next sync' : ''}.
          A full backup is downloaded automatically before the reset. Type <code>RESET</code> to enable the button.
        </p>
        <div className="row-gap wrap-gap">
          <input value={resetText} onChange={(e) => setResetText(e.target.value)} placeholder="Type RESET" aria-label="Type RESET to confirm workspace reset" className="mono-input" />
          <button className="btn danger" onClick={doReset} disabled={resetText !== 'RESET'}><Trash2 size={15} /> Reset workspace (backup first)</button>
        </div>
      </section>
    </div>
  );
}
