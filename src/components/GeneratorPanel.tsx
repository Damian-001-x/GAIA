import { useMemo, useState } from 'react';
import {
  Bot, Building2, Car, Dices, Fan, Home, Landmark, Plane, Rocket, Ship, Sparkles, Wind, X,
} from 'lucide-react';
import type { Ga1aProject, SceneObject } from '../lib/domain';
import { dimensions } from '../lib/domain';
import {
  COMPLETE_TARGETS, GENERATORS, PALETTES, completeSelectedAs, generateModel, generatorById,
  planSceneCompletion, type CompleteTarget, type GeneratorId,
} from '../lib/generator';
import { useGa1a } from '../lib/store';

const GEN_ICONS: Record<GeneratorId, typeof Home> = {
  house: Home, tower: Building2, car: Car, aircraft: Plane, drone: Fan,
  rocket: Rocket, turbine: Wind, bridge: Landmark, boat: Ship, robot: Bot,
};

/**
 * Design Generator drawer: procedural complete models (seeded, previewed,
 * editable) + auto-completion of the selected object or whole scene.
 * Everything it places is ordinary scene objects via addObjectsBatch —
 * one undo step, fully editable afterwards.
 */
export default function GeneratorPanel({ project, selected }: { project: Ga1aProject; selected: SceneObject | null }) {
  const st = useGa1a.getState;
  const [genId, setGenId] = useState<GeneratorId>('house');
  const [seed, setSeed] = useState('ga1a-001');
  const [paletteId, setPaletteId] = useState('ocean');
  const [scale, setScale] = useState(1);
  const [param, setParam] = useState<number>(GENERATORS[0].param.def);
  const [atX, setAtX] = useState(0);
  const [atZ, setAtZ] = useState(0);
  const [confirmReplace, setConfirmReplace] = useState(false);
  const [target, setTarget] = useState<CompleteTarget>('vehicle');

  const def = generatorById(genId);
  const Icon = GEN_ICONS[genId];

  const preview = useMemo(
    () => generateModel(genId, { seed, paletteId, scale, param, at: [atX, atZ] }),
    [genId, seed, paletteId, scale, param, atX, atZ],
  );

  const selectedCompletion = useMemo(
    () => (selected ? completeSelectedAs(selected, target, paletteId) : null),
    [selected, target, paletteId],
  );
  const sceneCompletion = useMemo(() => planSceneCompletion(project.objects), [project.objects]);

  const besideScene = () => {
    let maxX = 0;
    for (const o of project.objects) maxX = Math.max(maxX, o.position[0] + dimensions(o)[0] / 2);
    setAtX(Math.round((maxX + 6) * 2) / 2);
    setAtZ(0);
    st().logMsg('Generator placement set beside the current scene.', 'info');
  };

  const place = (replace: boolean) => {
    st().addObjectsBatch(preview.objects, {
      replace,
      label: replace ? `Replaced scene with generated ${def.label} (${preview.objects.length} parts)` : `Generated ${def.label} — ${preview.objects.length} parts (seed “${seed}”)`,
    });
    setConfirmReplace(false);
    st().setGeneratorOpen(false);
    st().setTab('3d');
  };

  return (
    <aside className="generator-drawer" aria-label="Design generator">
      <div className="drawer-head">
        <strong><Sparkles size={16} /> Design Generator</strong>
        <button className="icon-btn" onClick={() => st().setGeneratorOpen(false)} aria-label="Close generator"><X size={16} /></button>
      </div>
      <p className="fineprint">
        Seeded procedural models — same seed, same design. Preview shows every part; placing is one undoable step.
        Concept geometry, not engineering validation.
      </p>

      <h4>1 · Generate a complete model</h4>
      <div className="gen-grid">
        {GENERATORS.map((g) => {
          const GI = GEN_ICONS[g.id];
          return (
            <button
              key={g.id}
              className={`gen-card ${genId === g.id ? 'chosen' : ''}`}
              onClick={() => { setGenId(g.id); setParam(g.param.def); setConfirmReplace(false); }}
              title={g.blurb}
            >
              <GI size={19} /><span>{g.label}</span>
            </button>
          );
        })}
      </div>
      <p className="gen-blurb"><Icon size={13} /> {def.blurb}</p>

      <div className="gen-controls">
        <label className="field">
          <span>{def.param.label}: {def.param.format(param)}</span>
          <input
            type="range" min={def.param.min} max={def.param.max} step={def.param.step} value={param}
            onChange={(e) => setParam(Number(e.target.value))}
          />
        </label>
        <label className="field">
          <span>Scale: ×{scale.toFixed(1)}</span>
          <input type="range" min={0.5} max={2.5} step={0.1} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
        </label>
        <label className="field">
          <span>Seed (same seed → same model)</span>
          <div className="row-gap">
            <input value={seed} onChange={(e) => setSeed(e.target.value)} placeholder="ga1a-001" />
            <button type="button" className="icon-btn" title="Random seed" onClick={() => setSeed(`seed-${Math.floor(Math.random() * 1e6)}`)}>
              <Dices size={16} />
            </button>
          </div>
        </label>
        <div className="field">
          <span>Colour palette</span>
          <div className="palette-row">
            {PALETTES.map((p) => (
              <button
                key={p.id}
                className={`palette-chip ${paletteId === p.id ? 'chosen' : ''}`}
                onClick={() => setPaletteId(p.id)}
                title={p.name}
                aria-pressed={paletteId === p.id}
              >
                <span className="palette-dots">
                  <i style={{ background: p.primary }} /><i style={{ background: p.secondary }} /><i style={{ background: p.accent }} />
                </span>
                {p.name}
              </button>
            ))}
          </div>
        </div>
        <div className="field">
          <span>Place at X / Z (metres)</span>
          <div className="row-gap">
            <input type="number" step={0.5} value={atX} onChange={(e) => setAtX(Number(e.target.value) || 0)} aria-label="Placement X" />
            <input type="number" step={0.5} value={atZ} onChange={(e) => setAtZ(Number(e.target.value) || 0)} aria-label="Placement Z" />
            <button type="button" className="btn ghost small" onClick={besideScene}>Beside scene</button>
          </div>
        </div>
      </div>

      <div className="proposal gen-preview">
        <strong>{preview.summary}</strong>
        <ul className="parts-list">
          {preview.parts.slice(0, 14).map((name, i) => <li key={i}>+ {name}</li>)}
          {preview.parts.length > 14 && <li>…and {preview.parts.length - 14} more parts</li>}
        </ul>
        <div className="row-gap wrap-gap">
          <button className="btn primary small" onClick={() => place(false)}>Place in scene</button>
          {confirmReplace ? (
            <>
              <span className="danger-text">Replace everything?</span>
              <button className="btn danger small" onClick={() => place(true)}>Replace scene</button>
              <button className="btn ghost small" onClick={() => setConfirmReplace(false)}>Cancel</button>
            </>
          ) : (
            <button className="btn ghost small" disabled={!project.objects.length} onClick={() => setConfirmReplace(true)}>Replace scene…</button>
          )}
        </div>
      </div>

      <h4>2 · Auto-complete a selected object</h4>
      {selected ? (
        <>
          <p className="fineprint">Selected: <strong>{selected.name}</strong> ({selected.kind}). Completion builds context around its real bounding box.</p>
          <div className="segmented wrap-seg" role="group" aria-label="Completion target">
            {COMPLETE_TARGETS.map((t) => (
              <button key={t.id} className={target === t.id ? 'on' : ''} onClick={() => setTarget(t.id)}>{t.label}</button>
            ))}
          </div>
          {selectedCompletion && (
            <div className="proposal">
              <ul>
                {selectedCompletion.reasons.map((r, i) => <li key={i}>{r}</li>)}
                <li>+ {selectedCompletion.objects.length} new parts</li>
              </ul>
              <button
                className="btn primary small"
                onClick={() => {
                  st().addObjectsBatch(selectedCompletion.objects, { label: `Auto-completed “${selected.name}” as ${target} (+${selectedCompletion.objects.length} parts)` });
                  st().setGeneratorOpen(false);
                }}
              >
                Apply completion
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="fineprint">Select an object in the viewport or tree first — completion needs a bounding box to build around.</p>
      )}

      <h4>3 · Auto-complete the whole scene</h4>
      <div className="proposal">
        <ul>
          {sceneCompletion.reasons.map((r, i) => <li key={i}>{r}</li>)}
        </ul>
        <button
          className="btn primary small"
          disabled={!sceneCompletion.objects.length}
          onClick={() => {
            st().addObjectsBatch(sceneCompletion.objects, { label: `Scene auto-completion (+${sceneCompletion.objects.length} parts)` });
            st().setGeneratorOpen(false);
          }}
        >
          {sceneCompletion.objects.length ? `Apply ${sceneCompletion.objects.length} additions` : 'Nothing to add'}
        </button>
      </div>
    </aside>
  );
}
