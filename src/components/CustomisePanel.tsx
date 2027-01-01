import { useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { Ga1aProject } from '../lib/domain';
import { ENVIRONMENTS, getCustomisation, type EnvId } from '../lib/domain';
import { useGa1a } from '../lib/store';
import { LOCALES, t as translate, translationCoverage, type Locale } from '../lib/i18n';

const ACCENTS = ['#22d3ee', '#38bdf8', '#818cf8', '#a78bfa', '#f472b6', '#fb7185', '#f59e0b', '#34d399', '#22c55e', '#eab308'];
const SNAP_OPTIONS = [0.1, 0.25, 0.5, 1];

/**
 * Full-system customisation drawer. Everything here is stored in the project
 * file (customisation + environment), so a shared .ga1a carries its theme,
 * workspace behaviour and scene defaults with it.
 */
export default function CustomisePanel({ project }: { project: Ga1aProject }) {
  const st = useGa1a.getState;
  const leftOpen = useGa1a((s) => s.leftOpen);
  const rightOpen = useGa1a((s) => s.rightOpen);
  const locale = useGa1a((s) => s.locale);
  const [confirmReset, setConfirmReset] = useState(false);
  const cust = getCustomisation(project);
  const patch = (p: Parameters<ReturnType<typeof useGa1a.getState>['patchCustomisation']>[0]) => st().patchCustomisation(p);
  const envMeta = ENVIRONMENTS.find((e) => e.id === (project.environment ?? 'studio'));

  const toggleRow = (label: string, on: boolean, onClick: () => void, hint?: string) => (
    <div className="setting-row">
      <span className="setting-label">{label}{hint && <small>{hint}</small>}</span>
      <button type="button" className={`toggle-btn ${on ? 'on' : ''}`} aria-pressed={on} onClick={onClick}>{on ? 'On' : 'Off'}</button>
    </div>
  );

  return (
    <aside className="customise-drawer" aria-label="System customisation">
      <div className="drawer-head">
        <strong><SlidersHorizontal size={16} /> Customise GA1A</strong>
        <button className="icon-btn" onClick={() => st().setCustomiseOpen(false)} aria-label="Close customisation"><X size={16} /></button>
      </div>
      <p className="fineprint">Saved inside this project file — export a .ga1a and the customisation travels with it.</p>

      <h4>{translate('language', locale)}</h4>
      <div className="field">
        <span>{translate('language', locale)}</span>
        <select value={locale} onChange={(e) => st().setLocale(e.target.value as Locale)} aria-label="Interface language">
          {LOCALES.map((l) => <option key={l.id} value={l.id}>{l.label} ({Math.round(translationCoverage(l.id) * 100)}% translated)</option>)}
        </select>
        <p className="fineprint">Workspace chrome is translated; engineering labels stay in English where codes/specs use them.</p>
      </div>

      <h4>Appearance</h4>
      <div className="field">
        <span>Theme</span>
        <div className="segmented" role="group" aria-label="Theme">
          <button className={cust.theme === 'dark' ? 'on' : ''} onClick={() => patch({ theme: 'dark' })}>Dark engineering</button>
          <button className={cust.theme === 'light' ? 'on' : ''} onClick={() => patch({ theme: 'light' })}>Light studio</button>
        </div>
      </div>
      <div className="field">
        <span>Accent colour</span>
        <div className="colour-row">
          <input type="color" value={cust.accent} aria-label="Accent colour" onChange={(e) => patch({ accent: e.target.value })} />
          <div className="swatches">
            {ACCENTS.map((c) => (
              <button key={c} className={`swatch-btn ${cust.accent === c ? 'on' : ''}`} style={{ background: c }} title={c} aria-label={`Accent ${c}`} onClick={() => patch({ accent: c })} />
            ))}
          </div>
        </div>
      </div>
      <div className="field">
        <span>Interface density</span>
        <div className="segmented" role="group" aria-label="Density">
          <button className={cust.density === 'comfortable' ? 'on' : ''} onClick={() => patch({ density: 'comfortable' })}>Comfortable</button>
          <button className={cust.density === 'compact' ? 'on' : ''} onClick={() => patch({ density: 'compact' })}>Compact</button>
        </div>
      </div>

      <h4>Real-world environment</h4>
      <label className="field">
        <span>Environment</span>
        <select value={project.environment ?? 'studio'} onChange={(e) => st().setEnvironment(e.target.value as EnvId)}>
          {ENVIRONMENTS.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </label>
      <p className="fineprint">{envMeta?.description}. Environment is visualisation context — it is not exported in STL/SVG model geometry.</p>
      <label className="field">
        <span>Environment presence: {Math.round(cust.envIntensity * 100)}%</span>
        <input
          type="range" min={0} max={1} step={0.05} value={cust.envIntensity}
          onChange={(e) => patch({ envIntensity: Number(e.target.value) })}
        />
      </label>

      <h4>Workspace behaviour</h4>
      <label className="field">
        <span>Drag snap increment</span>
        <select value={cust.snapStep} onChange={(e) => patch({ snapStep: Number(e.target.value) })}>
          {SNAP_OPTIONS.map((v) => <option key={v} value={v}>{v} m</option>)}
        </select>
      </label>
      {toggleRow('Shadows', cust.shadows, () => patch({ shadows: !cust.shadows }), 'Sun shadows in the 3D view')}
      {toggleRow('Grid by default', cust.showGrid, () => patch({ showGrid: !cust.showGrid }))}
      {toggleRow('Axes by default', cust.showAxes, () => patch({ showAxes: !cust.showAxes }))}
      {toggleRow('Left panel (tools + tree)', leftOpen, () => st().setLeftOpen(!leftOpen))}
      {toggleRow('Right panel (properties)', rightOpen, () => st().setRightOpen(!rightOpen))}

      <h4>New-object defaults</h4>
      <div className="field">
        <span>Default colour</span>
        <div className="colour-row">
          <input type="color" value={cust.defaultColor} aria-label="Default new-object colour" onChange={(e) => patch({ defaultColor: e.target.value })} />
          <span className="fineprint">Applied when palette buttons add objects.</span>
        </div>
      </div>
      <label className="field">
        <span>Default layer</span>
        <input
          key={cust.defaultLayer}
          defaultValue={cust.defaultLayer}
          onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== cust.defaultLayer) patch({ defaultLayer: v }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        />
      </label>

      <h4>Reset</h4>
      {confirmReset ? (
        <div className="row-gap wrap-gap">
          <span className="danger-text">Reset all customisation?</span>
          <button className="btn danger small" onClick={() => { st().resetCustomisation(); setConfirmReset(false); }}>Reset</button>
          <button className="btn ghost small" onClick={() => setConfirmReset(false)}>Cancel</button>
        </div>
      ) : (
        <button className="btn ghost small" onClick={() => setConfirmReset(true)}><RotateCcw size={14} /> Reset to GA1A defaults…</button>
      )}
      <p className="fineprint" style={{ marginTop: 14 }}>
        Keyboard map: Ctrl+Z/Y undo/redo · Ctrl+S save · Ctrl+D duplicate · Del delete · Esc deselect · arrows nudge (Shift = 1 m).
      </p>
    </aside>
  );
}
