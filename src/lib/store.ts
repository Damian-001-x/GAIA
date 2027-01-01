import { create } from 'zustand';
import type { EnvId, Ga1aProject, PrimitiveKind, ProjectCustomisation, SceneObject, StudioId, UnitSystem, Vec3 } from './domain';
import {
  DEFAULT_CUSTOMISATION, cloneObjects, createId, createProject, getCustomisation, makeObject, normalizeSize,
  parseProjectFile, serializeProject, validateProject,
} from './domain';
import type { Proposal } from './assistant';
import {
  deleteCloudProject, fetchCloudProjects, getSessionUser, insertCheckpointRevision, mergeProjectLists,
  onAuthChange, sendPasswordReset, signInWithEmail, signInWithGoogle,
  signOutUser, signUpWithEmail, upsertCloudProject, type AuthResult, type CloudUser,
} from './cloud';
import { isSupabaseConfigured } from './supabase';

const PROJECTS_KEY = 'ga1a.projects.v1';
const UI_KEY = 'ga1a.ui.v1';
const HISTORY_LIMIT = 80;

/** Cloud sync bookkeeping (module-level so it survives StrictMode remounts). */
const dirtyCloudIds = new Set<string>();
const deletedCloudIds = new Set<string>();
let initPromise: Promise<void> | null = null;
let authUnsubscribe: (() => void) | null = null;

export interface LogEntry { id: string; at: string; text: string; tone: 'info' | 'success' | 'warn' | 'error' }

export type CameraView = 'iso' | 'top' | 'front' | 'right' | 'persp-reset';
export type WorkspaceTab = '3d' | 'plan' | 'drawing';
export type CloudStatus = 'not-configured' | 'signed-out' | 'syncing' | 'synced' | 'error';

interface Ga1aState {
  projects: Ga1aProject[];
  pinnedIds: string[];
  activeId: string | null;
  selectedId: string | null;
  saveStatus: 'saved' | 'saving' | 'error' | 'not-configured-cloud';
  lastSavedAt: string | null;
  log: LogEntry[];
  /** Undo snapshots of the active project's objects. */
  past: SceneObject[][];
  future: SceneObject[][];
  showGrid: boolean;
  showAxes: boolean;
  snap: boolean;
  workspaceTab: WorkspaceTab;
  cameraCmd: { view: CameraView; nonce: number } | null;
  assistantOpen: boolean;
  /** Signed-in cloud user (Supabase Auth), or null in local mode. */
  user: CloudUser | null;
  authReady: boolean;
  booted: boolean;
  bootStep: string;
  cloudStatus: CloudStatus;
  lastSyncedAt: string | null;
  authOpen: boolean;
  screenshotNonce: number;
  leftOpen: boolean;
  rightOpen: boolean;
  generatorOpen: boolean;
  customiseOpen: boolean;

  init: () => Promise<void>;
  setAuthOpen: (v: boolean) => void;
  signInUser: (email: string, password: string) => Promise<AuthResult>;
  signUpUser: (email: string, password: string) => Promise<AuthResult>;
  signInGoogleUser: () => Promise<AuthResult>;
  resetPasswordUser: (email: string) => Promise<AuthResult>;
  signOut: () => Promise<void>;
  syncNow: () => Promise<void>;
  requestScreenshot: () => void;
  createNewProject: (name: string, studio: StudioId, template: NonNullable<Parameters<typeof createProject>[2]>, units: UnitSystem, environment?: EnvId) => string;
  importProjectData: (text: string, filename?: string) => boolean;
  openProject: (id: string) => void;
  closeStudio: () => void;
  deleteProject: (id: string) => void;
  duplicateProject: (id: string) => void;
  togglePin: (id: string) => void;
  renameActive: (name: string) => void;
  setProjectUnits: (units: UnitSystem) => void;
  setProjectStudio: (studio: StudioId) => void;

  select: (id: string | null) => void;
  setTab: (tab: WorkspaceTab) => void;
  setShowGrid: (v: boolean) => void;
  setShowAxes: (v: boolean) => void;
  setSnap: (v: boolean) => void;
  setAssistantOpen: (v: boolean) => void;
  requestCamera: (view: CameraView) => void;

  /** Snapshot current objects onto the undo stack. Call BEFORE a mutation. */
  beginHistory: () => void;
  addObject: (kind: PrimitiveKind, overrides?: Partial<SceneObject>) => string;
  patchObject: (id: string, patch: Partial<SceneObject>, opts?: { commit?: boolean }) => void;
  deleteObject: (id: string) => void;
  duplicateObject: (id: string) => string | null;
  clearObjects: () => void;
  applyProposal: (p: Proposal) => void;
  addObjectsBatch: (objects: SceneObject[], opts: { replace?: boolean; label: string }) => void;
  setEnvironment: (env: EnvId) => void;
  patchCustomisation: (patch: Partial<ProjectCustomisation>) => void;
  resetCustomisation: () => void;
  setLeftOpen: (v: boolean) => void;
  setRightOpen: (v: boolean) => void;
  setGeneratorOpen: (v: boolean) => void;
  setCustomiseOpen: (v: boolean) => void;
  undo: () => void;
  redo: () => void;

  addCheckpoint: (label: string) => void;
  restoreCheckpoint: (checkpointId: string) => void;

  logMsg: (text: string, tone?: LogEntry['tone']) => void;
  /** Persist now (debounced by callers via scheduleSave in mutations). */
  persist: () => void;
}

/** Honest save-pill wording: local write and cloud sync are reported separately. */
export function savePillLabel(s: {
  saveStatus: Ga1aState['saveStatus']; cloudStatus: CloudStatus; hasUser: boolean;
  lastSavedAt: string | null; lastSyncedAt: string | null;
}): string {
  const at = (iso: string | null) => (iso ? ` ${new Date(iso).toLocaleTimeString()}` : '');
  if (s.saveStatus === 'saving') return 'Saving locally…';
  if (s.saveStatus === 'error') return 'Save failed — see log';
  if (s.hasUser) {
    if (s.cloudStatus === 'syncing') return 'Syncing to cloud…';
    if (s.cloudStatus === 'error') return `Saved locally${at(s.lastSavedAt)} · cloud sync failed`;
    if (s.cloudStatus === 'synced') return `Saved · cloud synced${at(s.lastSyncedAt)}`;
    return `Saved locally${at(s.lastSavedAt)} · cloud pending`;
  }
  if (s.saveStatus === 'saved') {
    return isSupabaseConfigured
      ? `Saved locally${at(s.lastSavedAt)} — sign in to sync`
      : `Saved locally${at(s.lastSavedAt)}`;
  }
  return isSupabaseConfigured ? 'Local workspace — sign in for cloud sync' : 'Local workspace — cloud not configured';
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

export const useGa1a = create<Ga1aState>((set, get) => {
  const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  let cloudTimer: ReturnType<typeof setTimeout> | null = null;

  const scheduleCloudSync = () => {
    if (!get().user) return;
    if (cloudTimer) clearTimeout(cloudTimer);
    cloudTimer = setTimeout(() => { void syncDirtyToCloud(); }, 1200);
  };

  const syncDirtyToCloud = async () => {
    const user = get().user;
    if (!user) return;
    const dirty = [...dirtyCloudIds];
    const deleted = [...deletedCloudIds];
    if (!dirty.length && !deleted.length) return;
    dirtyCloudIds.clear();
    deletedCloudIds.clear();
    set({ cloudStatus: 'syncing' });
    try {
      for (const id of deleted) await deleteCloudProject(user.id, id);
      const projects = get().projects;
      for (const id of dirty) {
        const proj = projects.find((x) => x.id === id);
        if (proj) await upsertCloudProject(user.id, proj);
      }
      set({ cloudStatus: 'synced', lastSyncedAt: new Date().toISOString() });
    } catch (e) {
      dirty.forEach((id) => dirtyCloudIds.add(id));
      deleted.forEach((id) => deletedCloudIds.add(id));
      set({ cloudStatus: 'error' });
      get().logMsg(`Cloud sync failed: ${(e as Error).message} — your local copy is safe and will retry on the next save.`, 'error');
    }
  };

  const pullAndMerge = async (user: CloudUser) => {
    set({ cloudStatus: 'syncing' });
    try {
      const remote = await fetchCloudProjects(user.id);
      const res = mergeProjectLists(get().projects, remote);
      set({
        projects: res.merged, saveStatus: 'saved', lastSavedAt: new Date().toISOString(),
        cloudStatus: 'synced', lastSyncedAt: new Date().toISOString(),
      });
      try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(res.merged)); } catch { /* local write retried by persist() */ }
      res.merged.forEach((proj) => dirtyCloudIds.add(proj.id));
      get().logMsg(
        `Cloud sync complete: ${res.addedFromCloud} downloaded, ${res.updatedFromCloud} updated from cloud, ${res.keptLocal} local project(s) kept and uploading.`,
        'success',
      );
      scheduleCloudSync();
    } catch (e) {
      set({ cloudStatus: 'error' });
      get().logMsg(`Could not download cloud projects: ${(e as Error).message} Local projects are unchanged.`, 'error');
    }
  };

  const handleAuthUser = (user: CloudUser | null) => {
    const prev = get().user;
    set({ user, authReady: true });
    if (user) {
      if (prev?.id !== user.id) {
        get().logMsg(`Signed in as ${user.email}. Syncing your cloud projects…`, 'success');
        void pullAndMerge(user);
      }
    } else if (isSupabaseConfigured) {
      set({ cloudStatus: 'signed-out' });
    }
  };

  const scheduleSave = () => {
    set({ saveStatus: 'saving' });
    const aid = get().activeId;
    if (aid) dirtyCloudIds.add(aid);
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => get().persist(), 350);
  };

  const mutateActive = (fn: (p: Ga1aProject) => Ga1aProject) => {
    const { projects, activeId } = get();
    if (!activeId) return;
    const next = projects.map((p) => (p.id === activeId ? { ...fn(p), updatedAt: new Date().toISOString() } : p));
    set({ projects: next });
    scheduleSave();
  };

  const withHistory = (label: string, fn: () => void) => {
    get().beginHistory();
    fn();
    get().logMsg(label, 'success');
  };

  return {
    projects: [],
    pinnedIds: [],
    activeId: null,
    selectedId: null,
    // Honest status: persistence in this build is the browser's local storage.
    // It is never labelled a server/cloud save until Supabase sync is configured.
    saveStatus: 'not-configured-cloud',
    lastSavedAt: null,
    log: [],
    past: [],
    future: [],
    showGrid: true,
    showAxes: true,
    snap: true,
    workspaceTab: '3d',
    cameraCmd: null,
    assistantOpen: false,
    user: null,
    authReady: false,
    booted: false,
    bootStep: 'Loading your workspace…',
    cloudStatus: isSupabaseConfigured ? 'signed-out' : 'not-configured',
    lastSyncedAt: null,
    authOpen: false,
    screenshotNonce: 0,
    leftOpen: true,
    rightOpen: true,
    generatorOpen: false,
    customiseOpen: false,

    init: () => {
      if (initPromise) return initPromise;
      initPromise = (async () => {
        try {
          set({ bootStep: 'Loading your workspace…' });
          const raw = localStorage.getItem(PROJECTS_KEY);
          const parsed: unknown[] = raw ? (JSON.parse(raw) as unknown[]) : [];
          // Normalise through the validator so older saves gain environment/customisation defaults.
          const valid = parsed
            .map((entry) => validateProject(entry))
            .filter((r) => r.ok && r.project)
            .map((r) => r.project as Ga1aProject);
          let ui: { pinnedIds?: string[]; leftOpen?: boolean; rightOpen?: boolean } = {};
          try { ui = JSON.parse(localStorage.getItem(UI_KEY) ?? '{}'); } catch { ui = {}; }
          set({
            projects: valid,
            pinnedIds: Array.isArray(ui.pinnedIds) ? ui.pinnedIds : [],
            leftOpen: ui.leftOpen !== false,
            rightOpen: ui.rightOpen !== false,
            saveStatus: valid.length ? 'saved' : 'not-configured-cloud',
            lastSavedAt: valid.length ? new Date().toISOString() : null,
          });
          get().logMsg(valid.length ? `Restored ${valid.length} project${valid.length === 1 ? '' : 's'} from this browser.` : 'No local projects yet — create your first one.', 'info');
        } catch {
          set({ saveStatus: 'error' });
          get().logMsg('Could not read saved projects from this browser.', 'error');
        }

        if (isSupabaseConfigured) {
          try {
            set({ bootStep: 'Checking your cloud session…' });
            const existing = await getSessionUser().catch(() => null);
            if (existing) handleAuthUser(existing);
            else set({ user: null, authReady: true, cloudStatus: 'signed-out' });
            authUnsubscribe ??= onAuthChange(handleAuthUser);
            get().logMsg('Cloud sign-in is available — your projects sync to your account when you sign in.', 'info');
          } catch {
            set({ authReady: true, cloudStatus: 'signed-out' });
          }
        } else {
          set({ authReady: true, cloudStatus: 'not-configured' });
        }

        // Keep the branded loading screen up briefly so boot feels intentional, not flickery.
        set({ bootStep: 'Preparing the 3D viewport…' });
        await delay(1000);
        set({ booted: true, bootStep: '' });
      })();
      return initPromise;
    },

    persist: () => {
      try {
        localStorage.setItem(PROJECTS_KEY, JSON.stringify(get().projects));
        localStorage.setItem(UI_KEY, JSON.stringify({ pinnedIds: get().pinnedIds, leftOpen: get().leftOpen, rightOpen: get().rightOpen }));
        set({ saveStatus: 'saved', lastSavedAt: new Date().toISOString() });
        scheduleCloudSync();
      } catch (e) {
        set({ saveStatus: 'error' });
        get().logMsg(`Save failed: ${(e as Error).message}`, 'error');
      }
    },

    createNewProject: (name, studio, template, units, environment) => {
      const project = createProject(name, studio, template, units, environment);
      set((s) => ({ projects: [project, ...s.projects], activeId: project.id, selectedId: project.objects[0]?.id ?? null, past: [], future: [], workspaceTab: '3d' }));
      scheduleSave();
      get().logMsg(`Created “${project.name}” (${project.objects.length} objects).`, 'success');
      return project.id;
    },

    importProjectData: (text, filename) => {
      const result = parseProjectFile(text);
      if (!result.ok || !result.project) {
        get().logMsg(`Import failed${filename ? ` (${filename})` : ''}: ${result.errors.join(' ')}`, 'error');
        return false;
      }
      const project = { ...result.project, id: createId('prj') };
      set((s) => ({ projects: [project, ...s.projects], activeId: project.id, selectedId: project.objects[0]?.id ?? null, past: [], future: [] }));
      scheduleSave();
      get().logMsg(`Imported “${project.name}” with ${project.objects.length} objects.`, 'success');
      return true;
    },

    openProject: (id) => {
      const target = get().projects.find((x) => x.id === id);
      const cust = getCustomisation(target ?? null);
      set({ activeId: id, selectedId: null, past: [], future: [], workspaceTab: '3d', assistantOpen: false, generatorOpen: false, customiseOpen: false, showGrid: cust.showGrid, showAxes: cust.showAxes });
      const p = target;
      if (p) get().logMsg(`Opened “${p.name}”.`, 'info');
    },
    closeStudio: () => set({ activeId: null, selectedId: null, past: [], future: [], assistantOpen: false }),

    deleteProject: (id) => {
      const p = get().projects.find((x) => x.id === id);
      deletedCloudIds.add(id);
      dirtyCloudIds.delete(id);
      set((s) => ({
        projects: s.projects.filter((x) => x.id !== id),
        pinnedIds: s.pinnedIds.filter((x) => x !== id),
        activeId: s.activeId === id ? null : s.activeId,
      }));
      scheduleSave();
      get().logMsg(`Deleted project “${p?.name ?? id}”.`, 'warn');
    },
    duplicateProject: (id) => {
      const src = get().projects.find((x) => x.id === id);
      if (!src) return;
      const copy: Ga1aProject = {
        ...src,
        id: createId('prj'),
        name: `${src.name} (copy)`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        objects: cloneObjects(src.objects).map((o) => ({ ...o, id: createId('obj') })),
        checkpoints: [],
      };
      dirtyCloudIds.add(copy.id);
      set((s) => ({ projects: [copy, ...s.projects] }));
      scheduleSave();
      get().logMsg(`Duplicated “${src.name}”.`, 'success');
    },
    togglePin: (id) => {
      set((s) => ({ pinnedIds: s.pinnedIds.includes(id) ? s.pinnedIds.filter((x) => x !== id) : [id, ...s.pinnedIds] }));
      scheduleSave();
    },
    renameActive: (name) => mutateActive((p) => ({ ...p, name: name.trim() || p.name })),
    setProjectUnits: (units) => { mutateActive((p) => ({ ...p, units })); get().logMsg(`Display units: ${units === 'metric' ? 'metres' : 'feet/inches'} (stored canonically in metres).`, 'info'); },
    setProjectStudio: (studio) => { mutateActive((p) => ({ ...p, studio })); get().logMsg(`Studio: ${studio}. Template objects are unchanged.`, 'info'); },

    select: (id) => set({ selectedId: id }),
    setTab: (workspaceTab) => set({ workspaceTab }),
    setShowGrid: (showGrid) => set({ showGrid }),
    setShowAxes: (showAxes) => set({ showAxes }),
    setSnap: (snap) => set({ snap }),
    setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
    requestCamera: (view) => set((s) => ({ cameraCmd: { view, nonce: s.cameraCmd ? s.cameraCmd.nonce + 1 : 1 } })),

    beginHistory: () => {
      const active = get().projects.find((p) => p.id === get().activeId);
      if (!active) return;
      set((s) => ({ past: [...s.past.slice(-HISTORY_LIMIT + 1), cloneObjects(active.objects)], future: [] }));
    },

    addObject: (kind, overrides) => {
      const id = createId('obj');
      const existing = get().projects.find((p) => p.id === get().activeId)?.objects.length ?? 0;
      const activeNow = get().projects.find((p) => p.id === get().activeId);
      const cust = getCustomisation(activeNow ?? null);
      const obj = makeObject(kind, { color: cust.defaultColor, layer: cust.defaultLayer, ...overrides });
      obj.id = id;
      // Stagger new primitives so they don't perfectly overlap the previous one.
      obj.position = [
        overrides?.position?.[0] ?? (existing % 5 - 2) * 0.9,
        overrides?.position?.[1] ?? obj.position[1],
        overrides?.position?.[2] ?? (Math.floor(existing / 5) % 3 - 1) * 1.1,
      ];
      withHistory(`Added ${obj.name}.`, () => {
        mutateActive((p) => ({ ...p, objects: [...p.objects, obj] }));
      });
      set({ selectedId: id });
      return id;
    },

    patchObject: (id, patch, opts) => {
      if (opts?.commit !== false) get().beginHistory();
      mutateActive((p) => ({
        ...p,
        objects: p.objects.map((o) => {
          if (o.id !== id) return o;
          const next: SceneObject = { ...o, ...patch };
          if (patch.size) next.size = normalizeSize(o.kind, patch.size);
          if (patch.scale) next.scale = patch.scale.map((v) => Math.min(50, Math.max(0.01, Number.isFinite(v) ? v : 1))) as Vec3;
          if (patch.position) next.position = patch.position.map((v, i) => (Number.isFinite(v) ? v : o.position[i])) as Vec3;
          if (patch.rotationDeg) next.rotationDeg = patch.rotationDeg.map((v) => (Number.isFinite(v) ? v : 0)) as Vec3;
          return next;
        }),
      }));
    },

    deleteObject: (id) => {
      const target = get().projects.find((p) => p.id === get().activeId)?.objects.find((o) => o.id === id);
      if (target?.locked) { get().logMsg(`“${target.name}” is locked — unlock it to delete.`, 'warn'); return; }
      withHistory(`Deleted ${target?.name ?? 'object'}.`, () => {
        mutateActive((p) => ({ ...p, objects: p.objects.filter((o) => o.id !== id) }));
      });
      if (get().selectedId === id) set({ selectedId: null });
    },

    duplicateObject: (id) => {
      const src = get().projects.find((p) => p.id === get().activeId)?.objects.find((o) => o.id === id);
      if (!src) return null;
      const copy: SceneObject = {
        ...cloneObjects([src])[0],
        id: createId('obj'),
        name: `${src.name} copy`,
        position: [src.position[0] + 0.8, src.position[1], src.position[2] + 0.8],
        locked: false,
      };
      withHistory(`Duplicated ${src.name}.`, () => mutateActive((p) => ({ ...p, objects: [...p.objects, copy] })));
      set({ selectedId: copy.id });
      return copy.id;
    },

    clearObjects: () => {
      withHistory('Cleared all objects (undo to restore).', () =>
        mutateActive((p) => ({ ...p, objects: [] })));
      set({ selectedId: null });
    },

    applyProposal: (proposal) => {
      withHistory(proposal.summary, () => {
        mutateActive((p) => {
          let objects = p.objects;
          if (proposal.deleteSelected && get().selectedId) {
            objects = objects.filter((o) => o.id !== get().selectedId);
          }
          if (proposal.patchSelected && get().selectedId) {
            objects = objects.map((o) => (o.id === get().selectedId ? { ...o, ...proposal.patchSelected } : o));
          }
          if (proposal.addObjects.length) {
            objects = [...objects, ...cloneObjects(proposal.addObjects).map((o, i) => ({ ...o, id: createId('obj'), name: proposal.addObjects.length > 1 && o.name === '' ? o.name : `${o.name}${proposal.addObjects.length > 1 ? '' : ''}`, position: [o.position[0] + (i === 0 ? 0 : 0), o.position[1], o.position[2]] as Vec3 }))];
          }
          return { ...p, objects };
        });
      });
      if (proposal.addObjects.length === 1) set({ selectedId: null });
    },

    addObjectsBatch: (objects, opts) => {
      if (!objects.length) return;
      const copies = cloneObjects(objects).map((o) => ({
        ...o,
        id: createId('obj'),
        size: normalizeSize(o.kind, o.size),
      }));
      withHistory(opts.label, () => {
        mutateActive((p) => ({ ...p, objects: opts.replace ? copies : [...p.objects, ...copies] }));
      });
      set({ selectedId: copies[0]?.id ?? null });
    },

    setEnvironment: (env) => {
      mutateActive((p) => ({ ...p, environment: env }));
      get().logMsg(`Environment: ${env} (visualisation context — not part of model exports).`, 'info');
    },

    patchCustomisation: (patch) => {
      mutateActive((p) => ({ ...p, customisation: getCustomisation({ customisation: { ...getCustomisation(p), ...patch } }) }));
      if (patch.showGrid !== undefined) set({ showGrid: patch.showGrid });
      if (patch.showAxes !== undefined) set({ showAxes: patch.showAxes });
    },

    resetCustomisation: () => {
      mutateActive((p) => ({ ...p, customisation: { ...DEFAULT_CUSTOMISATION } }));
      const cust = DEFAULT_CUSTOMISATION;
      set({ showGrid: cust.showGrid, showAxes: cust.showAxes });
      get().logMsg('Customisation reset to GA1A defaults.', 'info');
    },

    setLeftOpen: (v) => { set({ leftOpen: v }); scheduleSave(); },
    setRightOpen: (v) => { set({ rightOpen: v }); scheduleSave(); },
    setGeneratorOpen: (v) => set({ generatorOpen: v }),
    setCustomiseOpen: (v) => set({ customiseOpen: v }),

    undo: () => {
      const { past, future, activeId, projects } = get();
      const prev = past[past.length - 1];
      const active = projects.find((p) => p.id === activeId);
      if (!prev || !active) { get().logMsg('Nothing to undo.', 'info'); return; }
      set({
        past: past.slice(0, -1),
        future: [cloneObjects(active.objects), ...future],
        projects: projects.map((p) => (p.id === activeId ? { ...p, objects: cloneObjects(prev), updatedAt: new Date().toISOString() } : p)),
      });
      scheduleSave();
      get().logMsg('Undo.', 'info');
    },
    redo: () => {
      const { past, future, activeId, projects } = get();
      const next = future[0];
      const active = projects.find((p) => p.id === activeId);
      if (!next || !active) { get().logMsg('Nothing to redo.', 'info'); return; }
      set({
        future: future.slice(1),
        past: [...past, cloneObjects(active.objects)],
        projects: projects.map((p) => (p.id === activeId ? { ...p, objects: cloneObjects(next), updatedAt: new Date().toISOString() } : p)),
      });
      scheduleSave();
      get().logMsg('Redo.', 'info');
    },

    addCheckpoint: (label) => {
      const active = get().projects.find((p) => p.id === get().activeId);
      if (!active) return;
      mutateActive((p) => ({
        ...p,
        checkpoints: [...p.checkpoints, { id: createId('chk'), label: label.trim() || `Checkpoint ${p.checkpoints.length + 1}`, at: new Date().toISOString(), objects: cloneObjects(p.objects) }],
      }));
      get().logMsg('Checkpoint saved. Restore never overwrites without a history step.', 'success');
      const userNow = get().user;
      const activeNow = get().projects.find((x) => x.id === get().activeId);
      if (userNow && activeNow) {
        void insertCheckpointRevision(userNow.id, activeNow.id, label.trim() || `Checkpoint ${activeNow.checkpoints.length}`, activeNow)
          .then(() => get().logMsg('Checkpoint backed up to the cloud.', 'success'))
          .catch((e: Error) => get().logMsg(`Checkpoint cloud backup failed: ${e.message} (local checkpoint kept).`, 'warn'));
      }
    },
    restoreCheckpoint: (checkpointId) => {
      const active = get().projects.find((p) => p.id === get().activeId);
      const chk = active?.checkpoints.find((c) => c.id === checkpointId);
      if (!chk || !active) return;
      withHistory(`Restored checkpoint “${chk.label}” (undo returns here).`, () =>
        mutateActive((p) => ({ ...p, objects: cloneObjects(chk.objects) })));
    },

    setAuthOpen: (authOpen) => set({ authOpen }),
    requestScreenshot: () => set((s) => ({ screenshotNonce: s.screenshotNonce + 1 })),
    signInUser: async (email, password) => signInWithEmail(email, password),
    signUpUser: async (email, password) => signUpWithEmail(email, password),
    signInGoogleUser: async () => signInWithGoogle(),
    resetPasswordUser: async (email) => sendPasswordReset(email),
    signOut: async () => {
      await signOutUser();
      set({ user: null, cloudStatus: isSupabaseConfigured ? 'signed-out' : 'not-configured' });
      get().logMsg('Signed out. Your projects remain saved in this browser — sign in again any time to sync.', 'info');
    },
    syncNow: async () => {
      const user = get().user;
      if (!user) { get().logMsg('Sign in to sync with the cloud.', 'warn'); return; }
      get().projects.forEach((proj) => dirtyCloudIds.add(proj.id));
      await pullAndMerge(user);
    },

    logMsg: (text, tone = 'info') => {
      const entry: LogEntry = { id: createId('log'), at: new Date().toISOString(), text, tone };
      set((s) => ({ log: [entry, ...s.log].slice(0, 60) }));
    },
  };
});

export function getActiveProject(): Ga1aProject | undefined {
  const s = useGa1a.getState();
  return s.projects.find((p) => p.id === s.activeId);
}

export function projectExportName(p: Ga1aProject): string {
  return serializeProject(p).length.toString();
}
