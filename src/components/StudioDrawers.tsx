import { useMemo, useState } from 'react';
import { AlertTriangle, Calculator, CheckCircle2, ClipboardList, Flag, Link2, MessagesSquare, RefreshCw, Send, Trash2, Users, X } from 'lucide-react';
import type { AccessRole, Ga1aProject } from '../lib/domain';
import { CONFIDENCE_LABELS, formatLength } from '../lib/domain';
import { useGa1a } from '../lib/store';
import { buildRealismReport } from '../lib/realism';
import { SOLVERS, estimateBeam, estimateDaylight, estimateElectricalLoad, estimateMass } from '../lib/simulation';
import { MATERIAL_PROFILE_LIST, type MaterialProfileId } from '../lib/materials';
import { describePeer, roleLabel } from '../lib/collab';
import { bomSchedule } from '../lib/analysis';
import { callChat, resolveTask } from '../lib/aiConfig';
import { Bot } from 'lucide-react';

function DrawerShell({ title, icon, onClose, children }: { title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode }) {
  return (
    <aside className="assistant-drawer wide-drawer" aria-label={title}>
      <div className="drawer-head">
        <strong>{icon} {title}</strong>
        <button className="icon-btn" onClick={onClose} aria-label={`Close ${title}`}><X size={16} /></button>
      </div>
      {children}
    </aside>
  );
}

// ---------------------------------------------------------- Realism review

export function ReviewDrawer({ project, onClose }: { project: Ga1aProject; onClose: () => void }) {
  const st = useGa1a.getState;
  const [nonce, setNonce] = useState(0);
  const report = useMemo(() => buildRealismReport(project), [project, nonce]);
  const selectBoth = (a: string, b: string) => { st().select(a); st().select(b, { additive: true }); };
  const aiConfig = useGa1a((s) => s.aiConfig);
  const [aiNote, setAiNote] = useState<{ text: string; label: string } | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const aiBound = Boolean(resolveTask(aiConfig, 'realism'));

  const aiSummary = async () => {
    setAiBusy(true);
    setAiNote(null);
    const digest = [
      `Project "${project.name}" — ${project.objects.length} objects.`,
      `Hierarchy: ${report.hierarchy.map((h) => `${h.label}=${h.status}`).join('; ')}.`,
      report.intersections.length
        ? `Intersections (${report.intersections.length}): ${report.intersections.slice(0, 8).map((x) => `${x.aName} × ${x.bName} (${x.volumeM3.toFixed(3)} m³)`).join('; ')}.`
        : 'No intersections detected.',
      report.floating.length
        ? `Floating (${report.floating.length}): ${report.floating.slice(0, 8).map((f) => `${f.name} (+${f.clearanceM.toFixed(2)} m)`).join('; ')}.`
        : 'Nothing floating.',
      report.unassignedMaterial.length ? `Unassigned materials: ${report.unassignedMaterial.slice(0, 8).join(', ')}.` : 'All materials assigned.',
    ].join('\n');
    try {
      const r = await callChat(aiConfig, 'realism', [
        { role: 'system', content: 'You summarise deterministic geometry-review evidence for a concept-stage design tool. Plain language, prioritise the biggest issues, never claim certification or safety validation, and do not invent findings beyond the evidence given.' },
        { role: 'user', content: `Summarise this realism review for the designer (what to fix first, in 3-5 short bullets):\n${digest}` },
      ]);
      setAiNote({ text: r.text, label: `${r.providerName} · ${r.model}` });
    } catch (e) {
      setAiNote({ text: `AI summary unavailable: ${(e as Error).message}`, label: 'AI unavailable' });
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <DrawerShell title="Realism review" icon={<CheckCircle2 size={16} />} onClose={onClose}>
      <p className="fineprint">
        Evidence-labelled QA over the live model (Realism Guide §1/§16/§21). Checks are deterministic geometry reviews —
        <strong> Estimated/Conceptual</strong> unless marked Calculated. Nothing here certifies safety or compliance.
      </p>
      <div className="row-gap wrap-gap">
        <button className="btn ghost small" onClick={() => setNonce((v) => v + 1)}><RefreshCw size={14} /> Re-run checks</button>
        <button className="btn ghost small" onClick={() => { void aiSummary(); }} disabled={!aiBound || aiBusy} title={aiBound ? 'Summarise this evidence with your configured model' : 'Bind a model to the Realism summaries task in Admin → AI configuration'}>
          <Bot size={14} /> {aiBusy ? 'Asking model…' : 'AI summary'}
        </button>
      </div>
      {aiNote && (
        <div className="ai-note" role="status">
          <strong>✦ {aiNote.label}</strong>
          <p>{aiNote.text}</p>
        </div>
      )}

      <h4>Hierarchy status</h4>
      <ul className="review-list">
        {report.hierarchy.map((h) => (
          <li key={h.key}>
            <div className="review-row"><strong>{h.label}</strong><span className="pill">{h.status}</span></div>
            <p className="fineprint">{h.detail}</p>
          </li>
        ))}
      </ul>

      <h4><AlertTriangle size={14} /> Intersections ({report.intersections.length})</h4>
      {report.intersections.length ? (
        <ul className="review-list">
          {report.intersections.slice(0, 12).map((x) => (
            <li key={`${x.aId}-${x.bId}`}>
              <button className="linklike" onClick={() => selectBoth(x.aId, x.bId)} title="Select both parts">
                {x.aName} ∩ {x.bName} — overlap {formatLength(x.overlap[0], project.units)} × {formatLength(x.overlap[1], project.units)} × {formatLength(x.overlap[2], project.units)}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="fineprint">No bounding-box clashes detected (unrotated boxes).</p>}

      <h4>Floating components ({report.floating.length})</h4>
      {report.floating.length ? (
        <ul className="review-list">
          {report.floating.slice(0, 12).map((x) => (
            <li key={x.id}><button className="linklike" onClick={() => st().select(x.id)}>{x.name} — base {formatLength(x.clearanceM, project.units)} above support</button></li>
          ))}
        </ul>
      ) : <p className="fineprint">Every visible part is grounded or supported.</p>}

      <h4>Materials</h4>
      <p className="fineprint">{report.unassignedMaterial.length ? `Unassigned material label: ${report.unassignedMaterial.slice(0, 8).join(', ')}${report.unassignedMaterial.length > 8 ? '…' : ''} — assign materials in Properties (PBR profile follows).` : 'All visible parts carry a material label.'}</p>

      <h4>Assumptions &amp; limits</h4>
      <ul className="fineprint assumption-list">
        {report.assumptions.map((a) => <li key={a}>{a}</li>)}
      </ul>
    </DrawerShell>
  );
}

// ------------------------------------------------------------- Simulation

export function SimulationDrawer({ project, onClose }: { project: Ga1aProject; onClose: () => void }) {
  const selected = project.objects.find((o) => o.id === useGa1a.getState().selectedId) ?? null;
  const [span, setSpan] = useState(() => (selected ? Math.max(...selected.size.map(Math.abs), 1) : 3));
  const [load, setLoad] = useState(1500);
  const [profile, setProfile] = useState<MaterialProfileId>('steel');
  const [width, setWidth] = useState(0.2);
  const [depth, setDepth] = useState(0.4);

  const mass = useMemo(() => estimateMass(project), [project]);
  const beam = useMemo(() => estimateBeam(project, { spanM: span, loadNPerM: load, profile, widthM: width, depthM: depth }), [project, span, load, profile, width, depth]);
  const daylight = useMemo(() => estimateDaylight(project), [project]);
  const electrical = useMemo(() => estimateElectricalLoad(project), [project]);
  const fmtKg = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} t` : `${v.toFixed(1)} kg`);

  const runBlock = (title: string, confidence: string, children: React.ReactNode, assumptions: string[], warnings: string[]) => (
    <div className="sim-block">
      <h4><Calculator size={14} /> {title} <span className="pill">{confidence}</span></h4>
      {children}
      <details>
        <summary>Assumptions &amp; warnings</summary>
        <ul className="fineprint assumption-list">
          {assumptions.map((a) => <li key={a}>Assumption: {a}</li>)}
          {warnings.map((wa) => <li key={wa} className="warn-text">{wa}</li>)}
        </ul>
      </details>
    </div>
  );

  return (
    <DrawerShell title="Simulation & analysis" icon={<Calculator size={16} />} onClose={onClose}>
      <p className="fineprint">
        Solver framework (§4.9) with preliminary estimators. Every run records solver + version, inputs, assumptions and the
        model revision (<span className="mono">{mass.revision}</span>). Validated FEA/CFD services are not configured — no
        certified outputs are claimed.
      </p>

      {runBlock('Mass & centre of gravity', CONFIDENCE_LABELS[mass.confidence], (
        <>
          <div className="measure-card">
            <div><span>Total mass (counted parts)</span><strong>{fmtKg(mass.totalKg)}</strong></div>
            <div><span>Centre of gravity (x, y, z)</span><strong>{mass.centreOfGravity.map((v) => v.toFixed(2)).join(', ')} m</strong></div>
            <div><span>Counted / visible</span><strong>{mass.parts.length} / {project.objects.filter((o) => o.visible).length}</strong></div>
          </div>
          <ul className="review-list compact">
            {mass.parts.slice(0, 8).map((p) => <li key={p.id}><span>{p.name}</span><strong>{fmtKg(p.massKg)} · {p.profile}</strong></li>)}
          </ul>
        </>
      ), mass.assumptions, mass.warnings)}

      {runBlock('Beam deflection (simply supported)', CONFIDENCE_LABELS[beam.confidence], (
        <>
          <div className="sim-inputs">
            <label className="field inline-field"><span>Span (m)</span><input type="number" step={0.1} min={0.1} value={span} onChange={(e) => setSpan(Number.parseFloat(e.target.value) || 0)} aria-label="Beam span in metres" /></label>
            <label className="field inline-field"><span>Load (N/m, assumed)</span><input type="number" step={100} min={0} value={load} onChange={(e) => setLoad(Number.parseFloat(e.target.value) || 0)} aria-label="Uniform load newtons per metre" /></label>
            <label className="field inline-field"><span>Section width (m)</span><input type="number" step={0.05} min={0.02} value={width} onChange={(e) => setWidth(Number.parseFloat(e.target.value) || 0)} aria-label="Section width metres" /></label>
            <label className="field inline-field"><span>Section depth (m)</span><input type="number" step={0.05} min={0.02} value={depth} onChange={(e) => setDepth(Number.parseFloat(e.target.value) || 0)} aria-label="Section depth metres" /></label>
            <label className="field inline-field"><span>Material assumption</span>
              <select value={profile} onChange={(e) => setProfile(e.target.value as MaterialProfileId)} aria-label="Beam material assumption">
                {MATERIAL_PROFILE_LIST.filter((p) => p.elasticModulusPa).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </label>
          </div>
          <div className="measure-card">
            <div><span>Mid-span deflection δ = 5wL⁴/384EI</span><strong>{Number.isFinite(beam.deflectionM) ? formatLength(beam.deflectionM, project.units) : '—'}</strong></div>
            <div><span>Max moment wL²/8</span><strong>{Number.isFinite(beam.maxMomentNm) ? `${beam.maxMomentNm.toFixed(0)} N·m` : '—'}</strong></div>
            <div><span>Max bending stress (elastic)</span><strong>{Number.isFinite(beam.maxStressPa) ? `${(beam.maxStressPa / 1e6).toFixed(1)} MPa` : '—'}</strong></div>
          </div>
        </>
      ), beam.assumptions, beam.warnings)}

      {runBlock('Daylight area ratio', CONFIDENCE_LABELS[daylight.confidence], (
        <div className="measure-card">
          <div><span>Glazing area (approx)</span><strong>{daylight.glazingM2.toFixed(2)} m²</strong></div>
          <div><span>Floor/slab area (summed)</span><strong>{daylight.floorM2.toFixed(2)} m²</strong></div>
          <div><span>Glazing : floor</span><strong>{daylight.ratioPct.toFixed(1)}%</strong></div>
        </div>
      ), daylight.assumptions, daylight.warnings)}

      {runBlock('Electrical load estimate', CONFIDENCE_LABELS[electrical.confidence], (
        <>
          <p className="fineprint">Total assumed load: <strong>{electrical.totalW.toFixed(0)} W</strong> across {electrical.loads.length} item(s).</p>
          <ul className="review-list compact">
            {electrical.loads.slice(0, 10).map((l, i) => <li key={i}><span>{l.name} <em>({l.kind})</em></span><strong>{l.watts} W</strong></li>)}
          </ul>
        </>
      ), electrical.assumptions, electrical.warnings)}

      <h4>Solver registry</h4>
      <ul className="review-list">
        {SOLVERS.map((s) => (
          <li key={s.id}>
            <div className="review-row"><strong>{s.name}</strong><span className={`pill ${s.status === 'estimator-live' ? '' : 'warn-pill'}`}>{s.status === 'estimator-live' ? `live · v${s.version}` : 'not configured'}</span></div>
            <p className="fineprint">{s.note}</p>
          </li>
        ))}
      </ul>
      <p className="fineprint">Parts list: {bomSchedule(project.objects).length} distinct item groups — see Drawing sheet for the full BOM.</p>
    </DrawerShell>
  );
}

// ------------------------------------------------------------- Collaboration

export function CommentsDrawer({ project, onClose }: { project: Ga1aProject; onClose: () => void }) {
  const st = useGa1a.getState;
  const peers = useGa1a((s) => s.peers);
  const collabRole = useGa1a((s) => s.collabRole);
  const [body, setBody] = useState('');
  const [linkRole, setLinkRole] = useState<Exclude<AccessRole, 'owner'>>('viewer');
  const [linkLabel, setLinkLabel] = useState('');
  const comments = project.comments ?? [];
  const open = comments.filter((c) => !c.resolved);
  const objName = (id: string | null) => project.objects.find((o) => o.id === id)?.name ?? null;

  return (
    <DrawerShell title="Comments & sharing" icon={<MessagesSquare size={16} />} onClose={onClose}>
      <h4><Users size={14} /> Presence {peers.length ? `(${peers.length} other${peers.length === 1 ? '' : 's'})` : '(live when collaborators open this project)'}</h4>
      {peers.length ? (
        <ul className="review-list compact">
          {peers.map((p) => <li key={p.id}><span>{describePeer(p, objName(p.selectedId) ?? undefined)}</span><strong>{roleLabel(p.role)}</strong></li>)}
        </ul>
      ) : <p className="fineprint">Nobody else is here right now. Presence runs over Supabase Realtime when signed in, plus BroadcastChannel across tabs of this browser.</p>}

      <h4>Your role: <span className="pill">{roleLabel(collabRole)}</span></h4>
      <p className="fineprint">Owner/Editor edit geometry · Reviewer comments · Viewer inspects only. The role gate is enforced in the store.</p>

      <h4>Share links ({(project.sharing ?? []).length})</h4>
      <ul className="review-list">
        {(project.sharing ?? []).map((l) => (
          <li key={l.id}>
            <div className="review-row"><span><Flag size={13} /> {l.label} — {l.role}</span>
              <button className="btn ghost small" onClick={() => { void navigator.clipboard?.writeText(`${window.location.origin}${window.location.pathname}#/studio/${encodeURIComponent(project.id)}`).catch(() => undefined); st().logMsg('Share link URL copied.', 'success'); }}><Link2 size={13} /> Copy link</button>
              <button className="icon-btn tiny danger-ic" title="Revoke link" onClick={() => st().removeShareLink(l.id)}><Trash2 size={14} /></button>
            </div>
            <p className="fineprint">Created {new Date(l.createdAt).toLocaleString()} · stored in the project file, so it syncs with cloud projects.</p>
          </li>
        ))}
      </ul>
      <form className="row-gap wrap-gap" onSubmit={(e) => { e.preventDefault(); st().addShareLink(linkRole, linkLabel); setLinkLabel(''); }}>
        <select value={linkRole} onChange={(e) => setLinkRole(e.target.value as Exclude<AccessRole, 'owner'>)} aria-label="Share link role">
          <option value="editor">Editor</option><option value="reviewer">Reviewer</option><option value="viewer">Viewer</option>
        </select>
        <input value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} placeholder="Link label (optional)" aria-label="Share link label" />
        <button className="btn primary small" type="submit"><Link2 size={14} /> Create link</button>
      </form>

      <h4>Comments ({open.length} open / {comments.length} total)</h4>
      <form onSubmit={(e) => { e.preventDefault(); st().addComment(body); setBody(''); }}>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder={objName(st().selectedId) ? `Comment on “${objName(st().selectedId)}”…` : 'Add a project comment…'} rows={3} aria-label="New comment" />
        <button className="btn primary small" type="submit" disabled={!body.trim()}><Send size={14} /> Comment{objName(st().selectedId) ? ' on selection' : ''}</button>
      </form>
      <ul className="review-list comments-list">
        {[...comments].reverse().map((c) => (
          <li key={c.id} className={c.resolved ? 'is-resolved' : ''}>
            <div className="review-row">
              <strong>{c.author}</strong>
              <span className="fineprint">{new Date(c.createdAt).toLocaleString()}</span>
            </div>
            <p>{c.body}</p>
            <div className="prop-row wrap-gap">
              {c.objectId && objName(c.objectId) && <button className="btn ghost small" onClick={() => st().select(c.objectId)}>{objName(c.objectId)}</button>}
              <button className="btn ghost small" onClick={() => st().toggleCommentResolved(c.id)}>{c.resolved ? 'Reopen' : 'Resolve'}</button>
              <button className="btn danger small" onClick={() => st().deleteComment(c.id)}>Delete</button>
              {c.resolved && <span className="pill">resolved</span>}
            </div>
          </li>
        ))}
        {!comments.length && <li className="fineprint">No comments yet — select an object and leave the first review note.</li>}
      </ul>
      <p className="fineprint">Comments, links and roles travel inside the .ga1a document and sync per-account to the cloud.</p>
      <p className="fineprint"><ClipboardList size={13} /> Tip: run the Realism review first, then comment on flagged parts.</p>
    </DrawerShell>
  );
}
