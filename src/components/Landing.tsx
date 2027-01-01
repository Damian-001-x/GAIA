import {
  ArrowRight, Box, Car, Cloud, Cpu, Download, Factory, Globe, Home, Loader2, Package, Plane,
  Rocket, SlidersHorizontal, Sparkles, UserRound, Wand2, Wrench, Building2, CloudUpload,
} from 'lucide-react';
import type { EnvId, StudioId } from '../lib/domain';
import { ENVIRONMENTS, STUDIOS } from '../lib/domain';
import { generateModel, type GeneratorId } from '../lib/generator';
import { useGa1a } from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import { UserChip } from './AuthPanel';

// ---------------------------------------------------------- isometric art
// A small hand-placed GA1A scene (house, tower, car, turbine, tree) drawn
// with the same 30° isometric projection the viewport uses conceptually.

type Pt = [number, number];
const iso = (x: number, y: number, z: number): Pt => [262 + (x - z) * 23, 212 + (x + z) * 13.3 - y * 23];
const pts = (list: Pt[]) => list.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

function IsoBox({ x, y, z, w, h, d, top, left, right }: {
  x: number; y: number; z: number; w: number; h: number; d: number;
  top: string; left: string; right: string;
}) {
  const topFace = pts([iso(x, y + h, z), iso(x + w, y + h, z), iso(x + w, y + h, z + d), iso(x, y + h, z + d)]);
  const leftFace = pts([iso(x, y + h, z + d), iso(x + w, y + h, z + d), iso(x + w, y, z + d), iso(x, y, z + d)]);
  const rightFace = pts([iso(x + w, y + h, z), iso(x + w, y + h, z + d), iso(x + w, y, z + d), iso(x + w, y, z)]);
  return (
    <g stroke="#0b1220" strokeWidth="1.2" strokeLinejoin="round">
      <polygon points={rightFace} fill={right} />
      <polygon points={leftFace} fill={left} />
      <polygon points={topFace} fill={top} />
    </g>
  );
}

function SceneArt() {
  const hub: Pt = iso(6.9, 4.6, -1.2);
  const blade = (angle: number) => {
    const len = 52;
    const tip: Pt = [hub[0] + Math.cos(angle) * len, hub[1] + Math.sin(angle) * len];
    const mid: Pt = [tip[0] + 10, tip[1] - 4];
    return pts([hub, tip, mid]);
  };
  return (
    <svg viewBox="0 0 524 384" className="landing-art" role="img" aria-label="Isometric GA1A scene with a house, tower, car and wind turbine">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#12325e" />
          <stop offset="55%" stopColor="#0b1c36" />
          <stop offset="100%" stopColor="#081120" />
        </linearGradient>
        <radialGradient id="sun" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="524" height="384" fill="url(#sky)" />
      <circle cx="452" cy="58" r="46" fill="url(#sun)" opacity="0.8" />
      <circle cx="452" cy="58" r="17" fill="#fcd34d" />
      <g fill="#e2e8f0" opacity="0.7">
        <circle cx="60" cy="42" r="1.6" /><circle cx="140" cy="70" r="1.3" /><circle cx="240" cy="34" r="1.8" />
        <circle cx="330" cy="62" r="1.2" /><circle cx="90" cy="120" r="1.1" /><circle cx="420" cy="110" r="1.4" />
      </g>
      <g fill="#93c5fd" opacity="0.14">
        <ellipse cx="120" cy="66" rx="52" ry="13" /><ellipse cx="392" cy="90" rx="64" ry="15" />
      </g>
      {/* ground slab */}
      <IsoBox x={-8} y={-0.45} z={-5.6} w={16} h={0.45} d={11.2} top="#1e3a5f" left="#152a47" right="#0f1f36" />
      {/* house */}
      <IsoBox x={-5.8} y={0} z={-3.2} w={4.2} h={2.7} d={3.2} top="#7dd3fc" left="#38bdf8" right="#0284c7" />
      <IsoBox x={-6.25} y={2.7} z={-3.65} w={5.1} h={0.55} d={4.1} top="#fcd34d" left="#f59e0b" right="#b45309" />
      <IsoBox x={-2.6} y={3.25} z={-3.1} w={0.7} h={1} d={0.7} top="#cbd5e1" left="#94a3b8" right="#64748b" />
      {/* tower */}
      <IsoBox x={3.1} y={0} z={-3.8} w={2.3} h={5.6} d={2.3} top="#c4b5fd" left="#a78bfa" right="#7c3aed" />
      <IsoBox x={2.8} y={5.6} z={-4.1} w={2.9} h={0.6} d={2.9} top="#ddd6fe" left="#c4b5fd" right="#8b5cf6" />
      {/* car */}
      <IsoBox x={0.6} y={0.42} z={2.4} w={3.6} d={1.7} h={0.75} top="#fda4af" left="#fb7185" right="#e11d48" />
      <IsoBox x={1.35} y={1.17} z={2.65} w={1.9} h={0.65} d={1.25} top="#fecdd3" left="#fda4af" right="#f43f5e" />
      <IsoBox x={1.0} y={0} z={2.55} w={0.65} h={0.42} d={0.45} top="#475569" left="#334155" right="#1e293b" />
      <IsoBox x={3.35} y={0} z={2.55} w={0.65} h={0.42} d={0.45} top="#475569" left="#334155" right="#1e293b" />
      <IsoBox x={1.0} y={0} z={3.65} w={0.65} h={0.42} d={0.45} top="#475569" left="#334155" right="#1e293b" />
      <IsoBox x={3.35} y={0} z={3.65} w={0.65} h={0.42} d={0.45} top="#475569" left="#334155" right="#1e293b" />
      {/* turbine */}
      <IsoBox x={6.65} y={0} z={-1.45} w={0.45} h={4.6} d={0.45} top="#e2e8f0" left="#cbd5e1" right="#94a3b8" />
      <g fill="#e0f2fe" opacity="0.92">
        <polygon points={blade(-Math.PI / 2)} />
        <polygon points={blade(-Math.PI / 2 + (Math.PI * 2) / 3)} />
        <polygon points={blade(-Math.PI / 2 + (Math.PI * 4) / 3)} />
      </g>
      <circle cx={hub[0]} cy={hub[1]} r="6" fill="#f0abfc" stroke="#0b1220" strokeWidth="1.2" />
      {/* tree */}
      <IsoBox x={-7.4} y={0} z={1.8} w={0.4} h={1.3} d={0.4} top="#a16207" left="#854d0e" right="#713f12" />
      <IsoBox x={-8.1} y={1.25} z={1.1} w={1.8} h={1.7} d={1.8} top="#86efac" left="#4ade80" right="#16a34a" />
    </svg>
  );
}

// ------------------------------------------------------------------ landing

const STUDIO_ICONS: Record<StudioId, typeof Box> = {
  core: Box, architecture: Building2, mechanical: Wrench, product: Package,
  automotive: Car, aerospace: Plane, electrical: Cpu, industrial: Factory,
};

const TRY_MODELS: { id: GeneratorId; name: string; studio: StudioId; env: EnvId; blurb: string; icon: typeof Home }[] = [
  { id: 'house', name: 'Harbour house concept', studio: 'architecture', env: 'outdoor', blurb: 'Walls, roof, windows and door — ready to edit', icon: Home },
  { id: 'car', name: 'Roadster concept', studio: 'automotive', env: 'city', blurb: 'Body, cabin, wheels and spoiler in minutes', icon: Car },
  { id: 'aircraft', name: 'Aircraft concept', studio: 'aerospace', env: 'night', blurb: 'Fuselage, wings and tail at night', icon: Plane },
  { id: 'rocket', name: 'Rocket concept', studio: 'aerospace', env: 'desert', blurb: 'Stacked stages on a desert pad', icon: Rocket },
];

const FEATURES = [
  { icon: Wand2, title: 'Design Generator', text: 'Ten complete, editable concept models — house, tower, car, aircraft, turbine and more — seeded so the same idea regenerates, plus auto-completion that finishes a selected object or a whole scene.' },
  { icon: Globe, title: 'Real-world environments', text: 'Place any design in a studio, outdoors, a city, desert, snowfield or under the stars. Rich visualisation context that is never exported as geometry.' },
  { icon: CloudUpload, title: 'Cloud storage & login', text: isSupabaseConfigured
    ? 'Sign in and your projects sync to your own cloud account — last-write-wins per project, with cloud backups of checkpoints. Local copies always remain on your device.'
    : 'Accounts and cloud sync are built in and switch on with a Supabase project (migration in the repo). Until then, everything saves locally in your browser.' , icon2: Cloud },
  { icon: Box, title: 'One model, 2D + 3D + drawings', text: 'Model once in the interactive 3D viewport; the clickable plan and the orthographic drawing sheet regenerate from the same live model.' },
  { icon: Download, title: 'Working exports', text: 'Native .ga1a JSON, STL and OBJ meshes, plan & drawing-sheet SVG (print to PDF), and a PNG snapshot of the 3D view — all from the current scene.' },
  { icon: SlidersHorizontal, title: 'Full customisation', text: 'Theme, accent colour, density, snap step, shadows, grid/axes, environment presence and new-object defaults — stored inside each project file.' },
];

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export default function Landing() {
  const user = useGa1a((s) => s.user);
  const cloudStatus = useGa1a((s) => s.cloudStatus);
  const projects = useGa1a((s) => s.projects);
  const st = useGa1a.getState;

  const openWorkspace = () => { window.location.hash = '#/app'; };
  const openSignup = () => {
    st().setAuthOpen(true);
    window.dispatchEvent(new CustomEvent('ga1a-auth-signup'));
  };

  const tryModel = (m: (typeof TRY_MODELS)[number]) => {
    st().createNewProject(m.name, m.studio, 'blank', 'metric', m.env);
    const model = generateModel(m.id, { seed: m.name, paletteId: 'ocean' });
    st().addObjectsBatch(model.objects, { label: `Generated “${m.name}” (${model.parts.length} parts)`, replace: true });
    st().logMsg(`Started from the ${m.name} generator preset — every part stays editable.`, 'success');
  };

  const startStudio = (studio: StudioId) => {
    st().createNewProject(`${STUDIOS.find((s) => s.id === studio)?.name} concept`, studio, studio, 'metric', 'outdoor');
  };

  return (
    <div className="landing">
      <header className="landing-nav">
        <button className="brand-link" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="GA1A home">
          <span className="brand-mark">G<span>1</span>A</span>
          <span className="brand-sub">Universal Design &amp; Engineering</span>
        </button>
        <nav className="landing-links" aria-label="Sections">
          <button onClick={() => scrollToId('try')}>Try a model</button>
          <button onClick={() => scrollToId('features')}>Features</button>
          <button onClick={() => scrollToId('studios')}>Studios</button>
          <button onClick={() => scrollToId('environments')}>Environments</button>
          <button onClick={() => scrollToId('how')}>How it works</button>
        </nav>
        <div className="row-gap landing-nav-actions">
          <UserChip compact />
          {user ? (
            <button className="btn primary small" onClick={openWorkspace}>Continue designing <ArrowRight size={15} /></button>
          ) : (
            <>
              <button className="btn ghost small" onClick={() => st().setAuthOpen(true)}><UserRound size={15} /> Sign in</button>
              <button className="btn primary small" onClick={openWorkspace}>Open workspace <ArrowRight size={15} /></button>
            </>
          )}
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-copy">
          <p className="eyebrow"><Sparkles size={14} /> GA1A · concept-stage design &amp; engineering platform</p>
          <h1>One connected project.<br />Every way you design it.</h1>
          <p className="lede">
            Buildings, machines, vehicles, aircraft concepts and products — generated, modelled,
            placed in real-world environments, and exported from a single live model.
            Honestly labelled concept tooling: nothing here claims certification.
          </p>
          <div className="hero-ctas">
            {user ? (
              <button className="btn primary hero-cta" onClick={openWorkspace}><Rocket size={17} /> Continue designing</button>
            ) : (
              <>
                <button className="btn primary hero-cta" onClick={openWorkspace}><Rocket size={17} /> Start designing</button>
                <button className="btn ghost hero-cta" onClick={openSignup}><Cloud size={16} /> Create a free cloud account</button>
              </>
            )}
          </div>
          <div className="hero-stats">
            <span><strong>8</strong> studios</span>
            <span><strong>10</strong> generators</span>
            <span><strong>6</strong> environments</span>
            <span><strong>{projects.length ? projects.length : '∞'}</strong> projects{user ? ' synced to you' : ' in your browser'}</span>
          </div>
          <p className="fineprint hero-note">
            {user
              ? `Signed in as ${user.email} — ${cloudStatus === 'synced' ? 'cloud sync is up to date.' : 'projects sync automatically as you work.'}`
              : isSupabaseConfigured
                ? 'Create an account to sync projects across devices. No account? The workspace still works fully in your browser.'
                : 'Works instantly in your browser — projects autosave locally; cloud accounts switch on when the Supabase backend is connected.'}
          </p>
        </div>
        <div className="landing-visual">
          <SceneArt />
          <span className="float-chip chip-a"><Wand2 size={13} /> House · 18 editable parts</span>
          <span className="float-chip chip-b">
            {user && cloudStatus === 'synced' ? <><Cloud size={13} /> Cloud synced</> : <><Cloud size={13} /> Autosave on</>}
          </span>
          <span className="float-chip chip-c"><Globe size={13} /> Outdoor · day</span>
        </div>
      </section>

      <section className="landing-section" id="try">
        <div className="section-head-text">
          <p className="eyebrow"><Sparkles size={13} /> No blank-canvas fear</p>
          <h2>Start from a complete model</h2>
          <p className="section-lede">One click generates a finished, editable concept in the studio — then make it yours.</p>
        </div>
        <div className="try-grid">
          {TRY_MODELS.map((m) => {
            const I = m.icon;
            return (
              <article key={m.id} className="try-card">
                <span className="try-icon"><I size={22} /></span>
                <h3>{m.name}</h3>
                <p>{m.blurb}</p>
                <button className="btn primary small" onClick={() => tryModel(m)}>Open in studio <ArrowRight size={14} /></button>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-section" id="features">
        <div className="section-head-text">
          <p className="eyebrow"><Box size={13} /> Everything connected</p>
          <h2>Model once — plan, draw, export, sync</h2>
        </div>
        <div className="feature-grid">
          {FEATURES.map((f) => {
            const I = f.icon;
            return (
              <article key={f.title} className="feature-card">
                <span className="feature-icon"><I size={20} /></span>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="landing-section" id="studios">
        <div className="section-head-text">
          <p className="eyebrow"><Building2 size={13} /> Specialist lenses, one model</p>
          <h2>Eight studios</h2>
          <p className="section-lede">Pick a studio to start a project with its concept template — the workspace and file format stay the same.</p>
        </div>
        <div className="landing-studio-grid">
          {STUDIOS.map((s) => {
            const I = STUDIO_ICONS[s.id];
            return (
              <button key={s.id} type="button" className="landing-studio-card" onClick={() => startStudio(s.id)} title={`Start a ${s.name} project`}>
                <I size={21} style={{ color: s.accent }} />
                <strong>{s.name}</strong>
                <span>{s.tagline}</span>
                <em>Start a project <ArrowRight size={12} /></em>
              </button>
            );
          })}
        </div>
      </section>

      <section className="landing-section" id="environments">
        <div className="section-head-text">
          <p className="eyebrow"><Globe size={13} /> Visualisation only — never exported</p>
          <h2>Six real-world environments</h2>
        </div>
        <div className="env-strip">
          {ENVIRONMENTS.map((e) => (
            <div key={e.id} className="env-pill-card">
              <span className="env-swatch" style={{ background: `linear-gradient(160deg, ${e.skyTop}, ${e.ground})` }} aria-hidden="true" />
              <strong>{e.name}</strong>
              <span>{e.description}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="landing-section" id="how">
        <div className="section-head-text">
          <p className="eyebrow"><Loader2 size={13} /> Five seconds to a first model</p>
          <h2>How GA1A flows</h2>
        </div>
        <div className="how-grid">
          <article className="how-card"><span>1</span><h3>Generate or model</h3><p>Generate a complete concept, auto-complete what you have, or build from primitives in 3D.</p></article>
          <article className="how-card"><span>2</span><h3>Place it in the world</h3><p>Drop the design into a city, desert, snowfield or night scene and orbit around it.</p></article>
          <article className="how-card"><span>3</span><h3>Plan, draw, export, sync</h3><p>Plans and drawings follow the model. Export JSON/STL/OBJ/SVG/PNG, and sign in to sync everywhere.</p></article>
        </div>
        <div className="landing-final">
          <h2>Your next concept is one click away</h2>
          <div className="hero-ctas center">
            <button className="btn primary hero-cta" onClick={openWorkspace}><Rocket size={17} /> Open the workspace</button>
            {!user && <button className="btn ghost hero-cta" onClick={openSignup}><UserRound size={16} /> Create a cloud account</button>}
          </div>
        </div>
      </section>

      <footer className="landing-footer">
        <span className="brand-mark small">G<span>1</span>A</span>
        <p>GA1A — Universal Design &amp; Engineering Platform · Website-first MVP · Concept-stage tooling, honestly labelled.</p>
        <p className="fineprint">Display meshes, not a CAD kernel — STEP/B-rep and simulation arrive with later geometry-service milestones.</p>
      </footer>
    </div>
  );
}
