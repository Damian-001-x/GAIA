import { useEffect, useState } from 'react';
import Dashboard from './components/Dashboard';
import Landing from './components/Landing';
import LoadingScreen from './components/LoadingScreen';
import Studio from './components/Studio';
import AdminConsole from './components/AdminConsole';
import AuthPanel from './components/AuthPanel';
import { useGa1a } from './lib/store';
import { getCustomisation } from './lib/domain';
import { appendError, loadCapturedErrors, normalizeError, saveCapturedErrors } from './lib/reporting';

const studioHash = (id: string) => `#/studio/${encodeURIComponent(id)}`;

/**
 * Hash routing (no router dependency needed for this SPA):
 *   `#/`             → landing page (public marketing surface)
 *   `#/app`          → workspace dashboard (projects)
 *   `#/studio/<id>`  → studio for a project (deep-linkable, shareable)
 *   `#/login`        → landing + sign-in dialog
 * The branded loading screen covers boot while local projects load and
 * the cloud session is checked (store.init).
 */
export default function App() {
  const activeId = useGa1a((s) => s.activeId);
  const projects = useGa1a((s) => s.projects);
  const booted = useGa1a((s) => s.booted);
  const [hash, setHash] = useState(() => window.location.hash);
  // Becomes true once the post-init hash has been applied. Until then the
  // URL-sync effect must not downgrade a deep-linked #/studio/<id> reload
  // to #/app before applyHash() has had a chance to open that project.
  const [routeReady, setRouteReady] = useState(false);

  useEffect(() => {
    const applyHash = () => {
      setHash(window.location.hash);
      const s = useGa1a.getState();
      const m = window.location.hash.match(/^#\/studio\/(.+)$/);
      if (m) {
        const id = decodeURIComponent(m[1]);
        if (s.activeId !== id && s.projects.some((p) => p.id === id)) s.openProject(id);
      }
      if (window.location.hash === '#/login') s.setAuthOpen(true);
    };
    let alive = true;
    void useGa1a.getState().init().then(() => { if (alive) { applyHash(); setRouteReady(true); } });
    const onHash = () => applyHash();
    window.addEventListener('hashchange', onHash);
    return () => { alive = false; window.removeEventListener('hashchange', onHash); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the URL in sync with the open project without firing hashchange loops.
  useEffect(() => {
    if (!booted || !routeReady) return;
    const h = window.location.hash;
    if (activeId) {
      const target = studioHash(activeId);
      if (h !== target) {
        window.history.replaceState(null, '', target);
        setHash(target);
      }
    } else if (h.startsWith('#/studio/')) {
      window.history.replaceState(null, '', '#/app');
      setHash('#/app');
    }
  }, [activeId, booted, routeReady]);

  // Local-first error capture (§14.2): log + capped local store, downloadable diagnostics.
  useEffect(() => {
    const record = (input: unknown, source: string) => {
      const entry = normalizeError(input, source);
      try {
        const storage = typeof localStorage !== 'undefined' ? localStorage : null;
        saveCapturedErrors(storage, appendError(loadCapturedErrors(storage), entry));
      } catch { /* best effort */ }
      try { useGa1a.getState().logMsg(`Error captured (${source}): ${entry.message}`, 'error'); } catch { /* store not ready */ }
    };
    const onError = (e: ErrorEvent) => record(e.error ?? e.message, 'window.error');
    const onRejection = (e: PromiseRejectionEvent) => record(e.reason, 'unhandledrejection');
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); };
  }, []);

  // Warn before losing unsaved work — local saves debounce 350ms, cloud 1.2s.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const s = useGa1a.getState();
      if (s.saveStatus === 'saving' || s.cloudStatus === 'syncing') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const activeProject = activeId ? projects.find((p) => p.id === activeId) : undefined;
  const cust = getCustomisation(activeProject ?? null);

  if (!booted) {
    return (
      <div className="app-shell theme-dark density-comfortable" data-theme="dark">
        <LoadingScreen />
      </div>
    );
  }

  const isApp = hash.startsWith('#/app') || hash.startsWith('#/dashboard') || hash.startsWith('#/studio/') || hash.startsWith('#/admin');

  return (
    <div
      className={`app-shell theme-${cust.theme} density-${cust.density}`}
      data-theme={cust.theme}
      style={{ ['--accent' as string]: cust.accent } as React.CSSProperties}
    >
      {activeId ? <Studio /> : hash.startsWith('#/admin') ? <AdminConsole /> : isApp ? <Dashboard /> : <Landing />}
      <AuthPanel />
    </div>
  );
}
