import { create } from 'zustand';
import type { AccessRole, EnvId, Ga1aProject, PrimitiveKind, ProjectComment, ProjectCustomisation, ProjectLevel, SceneObject, ShareLink, SketchEntity, StudioId, UnitSystem, Vec3 } from './domain';
import {
  DEFAULT_CUSTOMISATION, cloneObjects, createId, createProject, getCustomisation, makeObject, normalizeSize,
  parseProjectFile, serializeProject, validateProject,
} from './domain';
import { alignPositions, distributePositions, type AlignMode } from './analysis';
import { canPerform, mergePresence, type PresencePeer } from './collab';
import { isLocale, type Locale } from './i18n';
import { extrudeSketch } from './sketch';
import { joinProjectPresence, type PresenceHandle } from './cloud';
import type { Proposal } from './assistant';
import {
  deleteCloudProject, fetchCloudProjects, getSessionUser, insertCheckpointRevision, mergeProjectLists,
  onAuthChange, onPasswordRecovery, sendPasswordReset, signInWithEmail, signInWithGoogle,
  signOutUser, signUpWithEmail, updatePassword, upsertCloudProject, type AuthResult, type CloudUser,
} from './cloud';
import { isSupabaseConfigured } from './supabase';
import { loadAiConfig, saveAiConfig as writeAiConfig, type AiConfig } from './aiConfig';

const PROJECTS_KEY = 'ga1a.projects.v1';
const UI_KEY = 'ga1a.ui.v1';
const HISTORY_LIMIT = 80;

/** Cloud sync bookkeeping (module-level so it survives StrictMode remounts). */
const dirtyCloudIds = new Set<string>();
const deletedCloudIds = new Set<string>();
let initPromise: Promise<void> | null = null;
let authUnsubscribe: (() => void) | null = null;
let recoveryUnsubscribe: (() => void) | null = null;

export interface LogEntry { id: string; at: string; text: string; tone: 'info' | 'success' | 'warn' | 'error' }

/** One undo step: objects + sketches together (sketch edits undo too). */
export interface HistorySnapshot { objects: SceneObject[]; sketches: SketchEntity[] }

export function cloneSketches(sketches: SketchEntity[] = []): SketchEntity[] {
  return sketches.map((sk) => ({ ...sk, points: sk.points.map((pt) => ({ ...pt })), constraints: (sk.constraints ?? []).map((c) => ({ ...c })) }));
}

/** Friendly label for a group id of form `Name::rand` (see groupObjects). */
export function groupLabel(groupId?: string | null): string {
  if (!groupId) return '';
  return groupId.includes('::') ? groupId.split('::')[0] : groupId;
}

const TAB_ID = `tab-${Math.random().toString(36).slice(2, 10)}`;
let presenceHandle: PresenceHandle | null = null;
let presenceChannel: BroadcastChannel | null = null;
let presenceTimer: ReturnType<typeof setInterval> | null = null;

export type CameraView = 'iso' | 'top' | 'front' | 'right' | 'persp-reset' | 'tour';
export type WorkspaceTab = '3d' | 'plan' | 'drawing' | 'sketch';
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
  past: HistorySnapshot[];
  future: HistorySnapshot[];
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
  /** Full selection (selectedId is the primary). Shift/extended selection. */
  selectedIds: string[];
  /** Your access role for the open project (collaboration gate, §10.4). */
  collabRole: AccessRole;
  /** Active datum level for studio-tool placement. */
  activeLevelId: string | null;
  locale: Locale;
  /** Live presence peers (Supabase Realtime + cross-tab BroadcastChannel). */
  peers: PresencePeer[];
  /** Measure tool: next viewport clicks define a measurement. */
  measureMode: boolean;
  /** True between landing from a password-reset email and setting a new password. */
  passwordRecovery: boolean;
  /** BYOK AI provider registry + task bindings (keys stay in this browser). */
  aiConfig: AiConfig;

  init: () => Promise<void>;
  setAuthOpen: (v: boolean) => void;
  signInUser: (email: string, password: string) => Promise<AuthResult>;
  signUpUser: (email: string, password: string) => Promise<AuthResult>;
  signInGoogleUser: () => Promise<AuthResult>;
  resetPasswordUser: (email: string) => Promise<AuthResult>;
  setNewPassword: (password: string) => Promise<AuthResult>;
  clearPasswordRecovery: () => void;
  setAiConfig: (cfg: AiConfig) => void;
  /** Admin console: replace one project's data (post-repair), keeping selection sane. */
  replaceProjectData: (project: Ga1aProject) => void;
  /** Admin console: restore projects from a backup (same-id projects are overwritten). */
  importProjectsBatch: (projects: Ga1aProject[]) => number;
  /** Admin console danger zone: clear the local workspace (backup first!). */
  resetLocalWorkspace: () => void;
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

  select: (id: string | null, opts?: { additive?: boolean }) => void;
  setSelectedIds: (ids: string[]) => void;
  setCollabRole: (role: AccessRole) => void;
  setLocale: (locale: Locale) => void;
  setActiveLevel: (id: string) => void;
  setMeasureMode: (v: boolean) => void;
  beginPresence: () => void;
  updatePresence: () => void;
  endPresence: () => void;
  patchObjects: (ids: string[], patch: Partial<SceneObject> | ((o: SceneObject) => Partial<SceneObject>), opts?: { commit?: boolean }) => void;
  deleteObjects: (ids: string[]) => void;
  duplicateObjects: (ids: string[]) => string[];
  groupObjects: (ids: string[], name?: string) => void;
  ungroupObjects: (ids: string[]) => void;
  alignSelected: (mode: AlignMode) => void;
  distributeSelected: (axis: 0 | 1 | 2) => void;
  explodeSelected: () => void;
  addSketch: (sketch: SketchEntity) => string;
  addSketchesBatch: (sketches: SketchEntity[], label: string) => void;
  patchSketch: (id: string, patch: Partial<SketchEntity>, opts?: { commit?: boolean }) => void;
  deleteSketch: (id: string) => void;
  extrudeSketchById: (id: string, heightM?: number) => void;
  addMeasurement: (a: Vec3, b: Vec3, label?: string) => void;
  deleteMeasurement: (id: string) => void;
  addLevel: (name: string, elevation: number) => void;
  patchLevel: (id: string, patch: Partial<ProjectLevel>) => void;
  deleteLevel: (id: string) => void;
  addComment: (body: string, objectId?: string | null) => void;
  toggleCommentResolved: (id: string) => void;
  deleteComment: (id: string) => void;
  addShareLink: (role: Exclude<AccessRole, 'owner'>, label?: string) => void;
  removeShareLink: (id: string) => void;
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
  lastSavedAt: string | null; lastSyncedAt: string | null; offline?: boolean;
}): string {
  if (s.offline && s.hasUser) return 'Offline — saved locally, will sync when back';
  if (s.offline && !s.hasUser) return 'Offline — saved locally in this browser';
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

  /** Collaboration gate (§10.4): viewers/reviewers cannot mutate geometry. */
  const guardEdit = (what: string): boolean => {
    if (canPerform(get().collabRole, 'edit')) return true;
    get().logMsg(`“${what}” needs Editor access — your role is ${get().collabRole}. Switch role in the topbar to keep editing.`, 'warn');
    return false;
  };

  const activeProjectNow = () => get().projects.find((x) => x.id === get().activeId);

  const snapshotNow = (): HistorySnapshot => {
    const a = activeProjectNow();
    return { objects: a ? cloneObjects(a.objects) : [], sketches: cloneSketches(a?.sketches ?? []) };
  };

  const pruneSelection = (objects: SceneObject[]) => {
    const ids = new Set(objects.map((o) => o.id));
    const kept = get().selectedIds.filter((id) => ids.has(id));
    const cur = get().selectedId;
    const primary: string | null = cur && ids.has(cur) ? cur : (kept[0] ?? null);
    set({ selectedIds: primary ? (kept.includes(primary) ? kept : [primary, ...kept]) : kept, selectedId: primary });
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
    selectedIds: [],
    collabRole: 'owner',
    activeLevelId: 'level-0',
    locale: 'en',
    peers: [],
    measureMode: false,
    passwordRecovery: false,
    aiConfig: loadAiConfig(),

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
          let ui: { pinnedIds?: string[]; leftOpen?: boolean; rightOpen?: boolean; locale?: string } = {};
          try { ui = JSON.parse(localStorage.getItem(UI_KEY) ?? '{}'); } catch { ui = {}; }
          set({
            projects: valid,
            pinnedIds: Array.isArray(ui.pinnedIds) ? ui.pinnedIds : [],
            leftOpen: ui.leftOpen !== false,
            rightOpen: ui.rightOpen !== false,
            locale: isLocale(ui.locale) ? ui.locale : 'en',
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
            recoveryUnsubscribe ??= onPasswordRecovery(() => {
              set({ passwordRecovery: true, authOpen: true });
              get().logMsg('Password reset link opened — set a new password to finish.', 'info');
            });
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
        localStorage.setItem(UI_KEY, JSON.stringify({ pinnedIds: get().pinnedIds, leftOpen: get().leftOpen, rightOpen: get().rightOpen, locale: get().locale }));
        set({ saveStatus: 'saved', lastSavedAt: new Date().toISOString() });
        scheduleCloudSync();
      } catch (e) {
        set({ saveStatus: 'error' });
        get().logMsg(`Save failed: ${(e as Error).message}`, 'error');
      }
    },

    createNewProject: (name, studio, template, units, environment) => {
      const project = createProject(name, studio, template, units, environment);
      set((s) => ({ projects: [project, ...s.projects], activeId: project.id, selectedId: project.objects[0]?.id ?? null, selectedIds: project.objects[0] ? [project.objects[0].id] : [], past: [], future: [], workspaceTab: '3d' }));
      scheduleSave();
      get().logMsg(`Created “${project.name}” (${project.objects.length} objects).`, 'success');
      return project.id;
    },

    importProjectData: (text, filename) => {
      if (text.length > 10 * 1024 * 1024) {
        get().logMsg(`Import failed${filename ? ` (${filename})` : ''}: file exceeds the 10 MB safety limit.`, 'error');
        return false;
      }
      const result = parseProjectFile(text);
      if (!result.ok || !result.project) {
        get().logMsg(`Import failed${filename ? ` (${filename})` : ''}: ${result.errors.join(' ')}`, 'error');
        return false;
      }
      const project = { ...result.project, id: createId('prj') };
      set((s) => ({ projects: [project, ...s.projects], activeId: project.id, selectedId: project.objects[0]?.id ?? null, selectedIds: project.objects[0] ? [project.objects[0].id] : [], past: [], future: [] }));
      scheduleSave();
      get().logMsg(`Imported “${project.name}” with ${project.objects.length} objects.`, 'success');
      return true;
    },

    openProject: (id) => {
      const target = get().projects.find((x) => x.id === id);
      const cust = getCustomisation(target ?? null);
      set({ activeId: id, selectedId: null, selectedIds: [], activeLevelId: target?.levels?.[0]?.id ?? 'level-0', collabRole: 'owner', past: [], future: [], workspaceTab: '3d', assistantOpen: false, generatorOpen: false, customiseOpen: false, showGrid: cust.showGrid, showAxes: cust.showAxes });
      const p = target;
      if (p) get().logMsg(`Opened “${p.name}”.`, 'info');
    },
    closeStudio: () => { get().endPresence(); set({ activeId: null, selectedId: null, selectedIds: [], past: [], future: [], assistantOpen: false, measureMode: false }); },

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

    select: (id, opts) => {
      if (id === null) { set({ selectedId: null, selectedIds: [] }); return; }
      if (opts?.additive) {
        const cur = get().selectedIds;
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
        set({ selectedIds: next, selectedId: next[next.length - 1] ?? null });
      } else {
        set({ selectedId: id, selectedIds: [id] });
      }
    },
    setSelectedIds: (ids) => {
      const uniq = [...new Set(ids)];
      set({ selectedIds: uniq, selectedId: uniq[uniq.length - 1] ?? get().selectedId });
    },
    setCollabRole: (role) => { set({ collabRole: role }); get().logMsg(`Access role: ${role}. ${role === 'owner' || role === 'editor' ? 'Editing enabled.' : role === 'reviewer' ? 'You can comment and view, but not edit geometry.' : 'View-only: you can inspect but not edit.'}`, 'info'); },
    setLocale: (locale) => { set({ locale }); scheduleSave(); },
    setActiveLevel: (id) => set({ activeLevelId: id }),
    setMeasureMode: (measureMode) => set({ measureMode }),
    setTab: (workspaceTab) => set({ workspaceTab }),
    setShowGrid: (showGrid) => set({ showGrid }),
    setShowAxes: (showAxes) => set({ showAxes }),
    setSnap: (snap) => set({ snap }),
    setAssistantOpen: (assistantOpen) => set({ assistantOpen }),
    requestCamera: (view) => set((s) => ({ cameraCmd: { view, nonce: s.cameraCmd ? s.cameraCmd.nonce + 1 : 1 } })),

    beginHistory: () => {
      if (!activeProjectNow()) return;
      const snap = snapshotNow();
      set((s) => ({ past: [...s.past.slice(-HISTORY_LIMIT + 1), snap], future: [] }));
    },

    addObject: (kind, overrides) => {
      if (!guardEdit('Add object')) return '';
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
      set({ selectedId: id, selectedIds: [id] });
      return id;
    },

    patchObject: (id, patch, opts) => {
      if (!guardEdit('Edit object')) return;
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
      if (!guardEdit('Delete object')) return;
      const target = get().projects.find((p) => p.id === get().activeId)?.objects.find((o) => o.id === id);
      if (target?.locked) { get().logMsg(`“${target.name}” is locked — unlock it to delete.`, 'warn'); return; }
      withHistory(`Deleted ${target?.name ?? 'object'}.`, () => {
        mutateActive((p) => ({ ...p, objects: p.objects.filter((o) => o.id !== id) }));
      });
      pruneSelection(get().projects.find((p) => p.id === get().activeId)?.objects ?? []);
    },

    duplicateObject: (id) => {
      if (!guardEdit('Duplicate object')) return null;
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
      set({ selectedId: copy.id, selectedIds: [copy.id] });
      return copy.id;
    },

    clearObjects: () => {
      if (!guardEdit('Clear scene')) return;
      withHistory('Cleared all objects (undo to restore).', () =>
        mutateActive((p) => ({ ...p, objects: [] })));
      set({ selectedId: null, selectedIds: [] });
    },

    applyProposal: (proposal) => {
      if (!guardEdit('Apply assistant proposal')) return;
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
      if (!objects.length || !guardEdit('Place objects')) return;
      const copies = cloneObjects(objects).map((o) => ({
        ...o,
        id: createId('obj'),
        size: normalizeSize(o.kind, o.size),
      }));
      withHistory(opts.label, () => {
        mutateActive((p) => ({ ...p, objects: opts.replace ? copies : [...p.objects, ...copies] }));
      });
      set({ selectedId: copies[0]?.id ?? null, selectedIds: copies[0] ? [copies[0].id] : [] });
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
        future: [snapshotNow(), ...future],
        projects: projects.map((p) => (p.id === activeId ? { ...p, objects: cloneObjects(prev.objects), sketches: cloneSketches(prev.sketches), updatedAt: new Date().toISOString() } : p)),
      });
      scheduleSave();
      pruneSelection(prev.objects);
      get().logMsg('Undo.', 'info');
    },
    redo: () => {
      const { past, future, activeId, projects } = get();
      const next = future[0];
      const active = projects.find((p) => p.id === activeId);
      if (!next || !active) { get().logMsg('Nothing to redo.', 'info'); return; }
      set({
        future: future.slice(1),
        past: [...past, snapshotNow()],
        projects: projects.map((p) => (p.id === activeId ? { ...p, objects: cloneObjects(next.objects), sketches: cloneSketches(next.sketches), updatedAt: new Date().toISOString() } : p)),
      });
      scheduleSave();
      pruneSelection(next.objects);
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

    patchObjects: (ids, patch, opts) => {
      if (!ids.length) return;
      if (!guardEdit('Edit objects')) return;
      if (opts?.commit !== false) get().beginHistory();
      const idSet = new Set(ids);
      mutateActive((pr) => ({
        ...pr,
        objects: pr.objects.map((o) => {
          if (!idSet.has(o.id) || o.locked) return o;
          const applied = typeof patch === 'function' ? patch(o) : patch;
          const next: SceneObject = { ...o, ...applied };
          if (applied.size) next.size = normalizeSize(o.kind, applied.size);
          if (applied.scale) next.scale = applied.scale.map((v) => Math.min(50, Math.max(0.01, Number.isFinite(v) ? v : 1))) as Vec3;
          if (applied.position) next.position = applied.position.map((v, i) => (Number.isFinite(v) ? v : o.position[i])) as Vec3;
          if (applied.rotationDeg) next.rotationDeg = applied.rotationDeg.map((v) => (Number.isFinite(v) ? v : 0)) as Vec3;
          return next;
        }),
      }));
    },

    deleteObjects: (ids) => {
      if (!ids.length || !guardEdit('Delete objects')) return;
      const active = activeProjectNow();
      const deletable = ids.filter((id) => { const o = active?.objects.find((x) => x.id === id); return o && !o.locked; });
      const lockedCount = ids.length - deletable.length;
      if (!deletable.length) { get().logMsg('Nothing deleted (locked or already gone).', 'warn'); return; }
      withHistory(`Deleted ${deletable.length} object(s)${lockedCount ? ` (${lockedCount} locked kept)` : ''}.`, () =>
        mutateActive((pr) => ({ ...pr, objects: pr.objects.filter((o) => !deletable.includes(o.id)) })));
      pruneSelection(activeProjectNow()?.objects ?? []);
    },

    duplicateObjects: (ids) => {
      if (!ids.length || !guardEdit('Duplicate objects')) return [];
      const active = activeProjectNow();
      if (!active) return [];
      const copies: SceneObject[] = [];
      for (const id of ids) {
        const src = active.objects.find((o) => o.id === id);
        if (!src) continue;
        copies.push({ ...cloneObjects([src])[0], id: createId('obj'), name: `${src.name} copy`, position: [src.position[0] + 0.8, src.position[1], src.position[2] + 0.8] as Vec3, locked: false });
      }
      if (!copies.length) return [];
      withHistory(`Duplicated ${copies.length} object(s).`, () => mutateActive((pr) => ({ ...pr, objects: [...pr.objects, ...copies] })));
      set({ selectedIds: copies.map((c) => c.id), selectedId: copies[copies.length - 1].id });
      return copies.map((c) => c.id);
    },

    groupObjects: (ids, name) => {
      const targets = ids.length ? ids : get().selectedIds;
      if (targets.length < 2 || !guardEdit('Group objects')) return;
      const gid = `${(name?.trim() || 'Group').slice(0, 40)}::${Math.random().toString(36).slice(2, 8)}`;
      const idSet = new Set(targets);
      withHistory(`Grouped ${targets.length} objects as “${groupLabel(gid)}”.`, () =>
        mutateActive((pr) => ({ ...pr, objects: pr.objects.map((o) => (idSet.has(o.id) && !o.locked ? { ...o, groupId: gid } : o)) })));
    },

    ungroupObjects: (ids) => {
      if (!guardEdit('Ungroup objects')) return;
      const active = activeProjectNow();
      const idSet = new Set(ids.length ? ids : get().selectedIds);
      const groups = new Set<string>();
      for (const o of active?.objects ?? []) if (idSet.has(o.id) && o.groupId) groups.add(o.groupId);
      if (!groups.size) { get().logMsg('Selected objects are not in a group.', 'warn'); return; }
      withHistory(`Ungrouped ${[...groups].map(groupLabel).join(', ')}.`, () =>
        mutateActive((pr) => ({ ...pr, objects: pr.objects.map((o) => (o.groupId && groups.has(o.groupId) ? { ...o, groupId: undefined } : o)) })));
    },

    alignSelected: (mode) => {
      if (!guardEdit('Align objects')) return;
      const active = activeProjectNow();
      const sel = (active?.objects ?? []).filter((o) => get().selectedIds.includes(o.id) && !o.locked);
      if (sel.length < 2) { get().logMsg('Select at least 2 unlocked objects to align.', 'warn'); return; }
      const positions = alignPositions(sel, mode);
      withHistory(`Aligned ${sel.length} objects (${mode}).`, () =>
        mutateActive((pr) => ({ ...pr, objects: pr.objects.map((o) => (positions.has(o.id) ? { ...o, position: positions.get(o.id)! } : o)) })));
    },

    distributeSelected: (axis) => {
      if (!guardEdit('Distribute objects')) return;
      const active = activeProjectNow();
      const sel = (active?.objects ?? []).filter((o) => get().selectedIds.includes(o.id) && !o.locked);
      if (sel.length < 3) { get().logMsg('Select at least 3 unlocked objects to distribute.', 'warn'); return; }
      const positions = distributePositions(sel, axis);
      withHistory(`Distributed ${sel.length} objects along ${'XYZ'[axis]}.`, () =>
        mutateActive((pr) => ({ ...pr, objects: pr.objects.map((o) => (positions.has(o.id) ? { ...o, position: positions.get(o.id)! } : o)) })));
    },

    explodeSelected: () => {
      if (!guardEdit('Explode assembly')) return;
      const active = activeProjectNow();
      if (!active) return;
      let sel = active.objects.filter((o) => get().selectedIds.includes(o.id) && !o.locked);
      if (sel.length < 2) {
        const primary = active.objects.find((o) => o.id === get().selectedId);
        if (primary?.groupId) sel = active.objects.filter((o) => o.groupId === primary.groupId && !o.locked);
      }
      if (sel.length < 2) { get().logMsg('Select 2+ objects (or one grouped part) to explode the assembly. Undo re-assembles.', 'warn'); return; }
      const cx = sel.reduce((n, o) => n + o.position[0], 0) / sel.length;
      const cz = sel.reduce((n, o) => n + o.position[2], 0) / sel.length;
      const cy = sel.reduce((n, o) => n + o.position[1], 0) / sel.length;
      withHistory(`Exploded assembly of ${sel.length} parts (undo re-assembles).`, () =>
        mutateActive((pr) => ({
          ...pr,
          objects: pr.objects.map((o) => {
            if (!sel.some((x) => x.id === o.id)) return o;
            const dx = o.position[0] - cx, dz = o.position[2] - cz, dy = o.position[1] - cy;
            const dist = Math.hypot(dx, dz);
            const push = 0.55 + dist * 0.3;
            return { ...o, position: [o.position[0] + (dist > 1e-6 ? (dx / dist) * push : push), o.position[1] + Math.abs(dy) * 0.18 + 0.08, o.position[2] + (dist > 1e-6 ? (dz / dist) * push : 0)] as Vec3 };
          }),
        })));
    },

    addSketch: (sketch) => {
      if (!guardEdit('Add sketch entity')) return '';
      const copy: SketchEntity = { ...sketch, id: createId('sk'), points: sketch.points.map((pt) => ({ ...pt })), constraints: (sketch.constraints ?? []).map((c) => ({ ...c })) };
      withHistory(`Added sketch ${copy.name}.`, () =>
        mutateActive((pr) => ({ ...pr, sketches: [...(pr.sketches ?? []), copy] })));
      return copy.id;
    },

    addSketchesBatch: (sketches, label) => {
      if (!sketches.length || !guardEdit('Import sketches')) return;
      const copies = sketches.map((sk) => ({ ...sk, id: createId('sk'), points: sk.points.map((pt) => ({ ...pt })), constraints: (sk.constraints ?? []).map((c) => ({ ...c })) }));
      withHistory(label, () => mutateActive((pr) => ({ ...pr, sketches: [...(pr.sketches ?? []), ...copies] })));
    },

    patchSketch: (id, patch, opts) => {
      if (!guardEdit('Edit sketch entity')) return;
      if (opts?.commit !== false) get().beginHistory();
      mutateActive((pr) => ({ ...pr, sketches: (pr.sketches ?? []).map((sk) => (sk.id === id ? { ...sk, ...patch } : sk)) }));
    },

    deleteSketch: (id) => {
      if (!guardEdit('Delete sketch entity')) return;
      withHistory('Deleted sketch entity (undo to restore).', () =>
        mutateActive((pr) => ({ ...pr, sketches: (pr.sketches ?? []).filter((sk) => sk.id !== id) })));
    },

    extrudeSketchById: (id, heightM = 0.6) => {
      if (!guardEdit('Extrude sketch')) return;
      const sk = (activeProjectNow()?.sketches ?? []).find((x) => x.id === id);
      if (!sk) return;
      const obj = extrudeSketch(sk, heightM);
      if (!obj) { get().logMsg(`“${sk.name}” (${sk.kind}) cannot be extruded — use a rectangle or circle sketch.`, 'warn'); return; }
      withHistory(`Extruded “${sk.name}” to ${obj.name} (${heightM} m assumed height).`, () =>
        mutateActive((pr) => ({ ...pr, objects: [...pr.objects, obj] })));
      set({ selectedId: obj.id, selectedIds: [obj.id] });
    },

    addMeasurement: (a, b, label) => {
      mutateActive((pr) => ({ ...pr, measurements: [...(pr.measurements ?? []), { id: createId('msr'), label: label?.trim() || 'Measure', a: [...a] as Vec3, b: [...b] as Vec3, createdAt: new Date().toISOString() }] }));
    },

    deleteMeasurement: (id) => {
      mutateActive((pr) => ({ ...pr, measurements: (pr.measurements ?? []).filter((m) => m.id !== id) }));
    },

    addLevel: (name, elevation) => {
      if (!guardEdit('Add level')) return;
      const lvl: ProjectLevel = { id: createId('lvl'), name: name.trim() || 'Level', elevation: Number.isFinite(elevation) ? elevation : 0 };
      mutateActive((pr) => ({ ...pr, levels: [...(pr.levels ?? []), lvl].sort((x, y) => x.elevation - y.elevation) }));
      set({ activeLevelId: lvl.id });
      get().logMsg(`Level “${lvl.name}” at ${lvl.elevation.toFixed(2)} m is now active for studio tools.`, 'success');
    },

    patchLevel: (id, patch) => {
      if (!guardEdit('Edit level')) return;
      mutateActive((pr) => ({ ...pr, levels: (pr.levels ?? []).map((l) => (l.id === id ? { ...l, ...patch } : l)).sort((x, y) => x.elevation - y.elevation) }));
    },

    deleteLevel: (id) => {
      const levels = activeProjectNow()?.levels ?? [];
      if (levels.length <= 1) { get().logMsg('Keep at least one level.', 'warn'); return; }
      if (!guardEdit('Delete level')) return;
      mutateActive((pr) => ({ ...pr, levels: (pr.levels ?? []).filter((l) => l.id !== id) }));
      if (get().activeLevelId === id) set({ activeLevelId: levels.find((l) => l.id !== id)?.id ?? 'level-0' });
    },

    addComment: (body, objectId) => {
      const text = body.trim();
      if (!text) return;
      if (!canPerform(get().collabRole, 'comment')) { get().logMsg(`Your role (${get().collabRole}) cannot comment.`, 'warn'); return; }
      const comment: ProjectComment = {
        id: createId('cm'), objectId: objectId ?? get().selectedId, author: get().user?.email ?? 'Guest (local)',
        body: text.slice(0, 2000), resolved: false, createdAt: new Date().toISOString(),
      };
      mutateActive((pr) => ({ ...pr, comments: [...(pr.comments ?? []), comment] }));
      get().logMsg(objectId || get().selectedId ? 'Comment added on the selected object.' : 'Comment added to the project.', 'success');
    },

    toggleCommentResolved: (id) => {
      if (!canPerform(get().collabRole, 'comment')) { get().logMsg('Your role cannot update comments.', 'warn'); return; }
      mutateActive((pr) => ({ ...pr, comments: (pr.comments ?? []).map((c) => (c.id === id ? { ...c, resolved: !c.resolved } : c)) }));
    },

    deleteComment: (id) => {
      if (!canPerform(get().collabRole, 'manage') && !canPerform(get().collabRole, 'comment')) return;
      mutateActive((pr) => ({ ...pr, comments: (pr.comments ?? []).filter((c) => c.id !== id) }));
    },

    addShareLink: (role, label) => {
      if (!canPerform(get().collabRole, 'share')) { get().logMsg('Only the owner can create share links.', 'warn'); return; }
      const link: ShareLink = { id: createId('shr'), role, label: label?.trim() || `${role} link`, createdAt: new Date().toISOString() };
      mutateActive((pr) => ({ ...pr, sharing: [...(pr.sharing ?? []), link] }));
      get().logMsg(`Share link created (${role}). Anyone opening it joins with ${role} access, stored in this project file.`, 'success');
    },

    removeShareLink: (id) => {
      if (!canPerform(get().collabRole, 'share')) return;
      mutateActive((pr) => ({ ...pr, sharing: (pr.sharing ?? []).filter((l) => l.id !== id) }));
    },

    beginPresence: () => {
      get().endPresence();
      const projectId = get().activeId;
      if (!projectId) return;
      const selfState = () => ({
        id: get().user?.id ?? TAB_ID,
        name: get().user?.email ?? 'Guest tab',
        role: get().collabRole,
        selectedId: get().selectedId,
        at: Date.now(),
      });
      const mergeCloud = (raw: { id: string; name: string; role: string; selectedId: string | null; at: number }[]) => {
        const peers: PresencePeer[] = raw.map((p) => ({ id: p.id, name: p.name, role: (['owner', 'editor', 'reviewer', 'viewer'].includes(p.role) ? p.role : 'viewer') as AccessRole, selectedId: p.selectedId, at: p.at }));
        set((s) => ({ peers: mergePresence([...peers, ...s.peers], get().user?.id ?? TAB_ID) }));
      };
      // Cross-device: Supabase Realtime (when signed in + configured).
      if (get().user && isSupabaseConfigured) {
        presenceHandle = joinProjectPresence(projectId, selfState(), mergeCloud);
      }
      // Cross-tab (same browser): BroadcastChannel heartbeat.
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          presenceChannel = new BroadcastChannel('ga1a-presence-v1');
          presenceChannel.onmessage = (ev) => {
            const d = ev.data as { projectId?: string; peer?: PresencePeer } | null;
            if (!d || d.projectId !== get().activeId || !d.peer) return;
            set((s) => ({ peers: mergePresence([...s.peers, d.peer!], get().user?.id ?? TAB_ID) }));
          };
          const beat = () => { try { presenceChannel?.postMessage({ projectId: get().activeId, peer: selfState() }); } catch { /* closed */ } };
          beat();
          presenceTimer = setInterval(beat, 3000);
        }
      } catch { presenceChannel = null; }
    },

    updatePresence: () => {
      const state = { id: get().user?.id ?? TAB_ID, name: get().user?.email ?? 'Guest tab', role: get().collabRole, selectedId: get().selectedId, at: Date.now() };
      try { presenceHandle?.update(state); } catch { /* best effort */ }
      try { presenceChannel?.postMessage({ projectId: get().activeId, peer: state }); } catch { /* best effort */ }
    },

    endPresence: () => {
      try { presenceHandle?.leave(); } catch { /* best effort */ }
      presenceHandle = null;
      try { presenceChannel?.close(); } catch { /* best effort */ }
      presenceChannel = null;
      if (presenceTimer) clearInterval(presenceTimer);
      presenceTimer = null;
      if (get().peers.length) set({ peers: [] });
    },

    setAuthOpen: (authOpen) => set({ authOpen }),
    requestScreenshot: () => set((s) => ({ screenshotNonce: s.screenshotNonce + 1 })),
    signInUser: async (email, password) => signInWithEmail(email, password),
    signUpUser: async (email, password) => signUpWithEmail(email, password),
    signInGoogleUser: async () => signInWithGoogle(),
    resetPasswordUser: async (email) => sendPasswordReset(email),
    setNewPassword: async (password) => {
      const res = await updatePassword(password);
      if (!res.error) {
        set({ passwordRecovery: false });
        get().logMsg('Password updated successfully.', 'success');
      }
      return res;
    },
    clearPasswordRecovery: () => set({ passwordRecovery: false }),
    setAiConfig: (cfg) => {
      writeAiConfig(cfg);
      set({ aiConfig: cfg });
    },
    replaceProjectData: (project) => {
      set((s) => ({ projects: s.projects.map((x) => (x.id === project.id ? project : x)) }));
      if (get().activeId === project.id) pruneSelection(project.objects);
      dirtyCloudIds.add(project.id);
      scheduleSave();
      get().logMsg(`“${project.name}” updated (admin repair).`, 'success');
    },
    importProjectsBatch: (incoming) => {
      const byId = new Map(get().projects.map((x) => [x.id, x]));
      for (const proj of incoming) {
        byId.set(proj.id, proj);
        dirtyCloudIds.add(proj.id);
      }
      set({ projects: [...byId.values()] });
      scheduleSave();
      get().logMsg(`Restored ${incoming.length} project(s) from backup (same-id projects overwritten).`, 'success');
      return incoming.length;
    },
    resetLocalWorkspace: () => {
      const hadUser = Boolean(get().user);
      get().projects.forEach((proj) => { deletedCloudIds.add(proj.id); dirtyCloudIds.delete(proj.id); });
      set({ projects: [], activeId: null, selectedId: null, selectedIds: [], past: [], future: [] });
      get().persist();
      get().logMsg(
        hadUser
          ? 'Local workspace reset. Cloud copies will be deleted on the next sync — restore from backup if that was a mistake.'
          : 'Local workspace reset. This browser no longer holds any projects.',
        'warn',
      );
    },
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
