import { useEffect } from 'react';
import Dashboard from './components/Dashboard';
import Studio from './components/Studio';
import { useGa1a } from './lib/store';
import { isSupabaseConfigured, SUPABASE_SETUP_HINT } from './lib/supabase';
import { getCustomisation } from './lib/domain';

const studioHash = (id: string) => `#/studio/${encodeURIComponent(id)}`;

export default function App() {
  const activeId = useGa1a((s) => s.activeId);
  const projects = useGa1a((s) => s.projects);

  useEffect(() => {
    useGa1a.getState().init();
    if (isSupabaseConfigured) {
      useGa1a.getState().logMsg('Supabase keys detected — cloud sync activates with Auth (Phase 1). Local saves remain authoritative in this build.');
    } else {
      useGa1a.getState().logMsg(`Cloud sync not configured. ${SUPABASE_SETUP_HINT}`, 'info');
    }
    // Deep-link support: #/studio/<project-id>
    const fromHash = () => {
      const m = window.location.hash.match(/^#\/studio\/(.+)$/);
      if (m) {
        const id = decodeURIComponent(m[1]);
        const s = useGa1a.getState();
        if (s.activeId !== id && s.projects.some((p) => p.id === id)) s.openProject(id);
      }
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const target = activeId ? studioHash(activeId) : '#/';
    if (window.location.hash !== target) {
      // replaceState keeps the back button sane without firing our listener.
      window.history.replaceState(null, '', target);
    }
  }, [activeId]);

  // Warn before losing unsaved local work (§10.1) — saves are debounced 350ms.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (useGa1a.getState().saveStatus === 'saving') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const activeProject = activeId ? projects.find((p) => p.id === activeId) : undefined;
  const cust = getCustomisation(activeProject ?? null);
  return (
    <div
      className={`app-shell theme-${cust.theme} density-${cust.density}`}
      data-theme={cust.theme}
      style={{ ['--accent' as string]: cust.accent } as React.CSSProperties}
    >
      {activeId ? <Studio /> : <Dashboard />}
    </div>
  );
}
