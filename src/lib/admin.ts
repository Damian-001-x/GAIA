/**
 * Admin operations — the pure logic behind the admin console:
 * project integrity scanning, conservative repairs, full-workspace
 * backup/restore, storage accounting, and the auth self-check checklist.
 *
 * Repairs are deliberately conservative: they fix structural corruption
 * (duplicate/missing ids, non-finite numbers, unknown kinds/materials,
 * broken sketches) and report every change in plain language. They never
 * delete objects, never guess at design intent, and the result is always
 * re-checked with the schema validator before it is saved.
 */
import type { Ga1aProject, SceneObject, Vec3 } from './domain';
import { PRIMITIVE_KINDS, createId, validateProject } from './domain';
import { MATERIAL_PROFILES } from './materials';
import { validateFeature } from './features';
import type { CapturedError } from './reporting';

export interface ProjectIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  objectId?: string;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const AXES = ['x', 'y', 'z'] as const;
const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Optional build-time allowlist (comma-separated emails in VITE_ADMIN_EMAILS).
 *  Empty = open on this device. This is an accident-prevention gate for a
 *  single-operator workspace, NOT a security boundary — Supabase RLS is what
 *  stops one account reaching another account's cloud rows. */
export const ADMIN_ALLOWLIST: string[] = ((import.meta.env.VITE_ADMIN_EMAILS as string | undefined) ?? '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null): boolean {
  if (ADMIN_ALLOWLIST.length === 0) return true;
  return email !== null && ADMIN_ALLOWLIST.includes(email.toLowerCase());
}

/** Structural integrity scan of one project (non-mutating). */
export function scanProject(project: Ga1aProject): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  const objects = project.objects ?? [];

  const seenIds = new Set<string>();
  const groupCounts = new Map<string, number>();
  for (const o of objects) {
    if (!o.id) issues.push({ severity: 'error', code: 'missing-object-id', message: 'An object has no id.', objectId: o.id });
    else if (seenIds.has(o.id)) issues.push({ severity: 'error', code: 'duplicate-object-id', message: `Duplicate object id “${o.id}” (${o.name || 'unnamed'}).`, objectId: o.id });
    seenIds.add(o.id);

    if (!PRIMITIVE_KINDS.includes(o.kind) && o.kind !== 'feature') {
      issues.push({ severity: 'error', code: 'unknown-kind', message: `“${o.name || o.id}” has unknown kind “${String(o.kind)}”.`, objectId: o.id });
    }
    if (o.kind === 'feature') {
      if (!o.feature) {
        issues.push({ severity: 'error', code: 'feature-missing-spec', message: `“${o.name || o.id}” is a feature object without a parametric spec.`, objectId: o.id });
      } else {
        try {
          const v = validateFeature(o.feature);
          if (!v.ok) issues.push({ severity: 'error', code: 'feature-invalid', message: `“${o.name || o.id}” feature solid failed topology validation: ${v.issues.join(' ')}`, objectId: o.id });
        } catch (e) {
          issues.push({ severity: 'error', code: 'feature-build-failed', message: `“${o.name || o.id}” feature spec cannot be tessellated: ${(e as Error).message}`, objectId: o.id });
        }
      }
    }
    if (!o.name?.trim()) issues.push({ severity: 'warning', code: 'empty-name', message: `Object ${o.id} (${o.kind}) has no name.`, objectId: o.id });

    for (const field of ['position', 'rotationDeg', 'scale', 'size'] as const) {
      const vec = o[field] as unknown as unknown[] | undefined;
      for (let i = 0; i < 3; i += 1) {
        if (!isFiniteNum(vec?.[i])) {
          issues.push({ severity: 'error', code: 'non-finite-number', message: `“${o.name || o.id}” ${field}.${AXES[i]} is not a finite number.`, objectId: o.id });
        }
      }
    }
    if (o.size) {
      for (let i = 0; i < 3; i += 1) {
        const v = o.size[i];
        if (isFiniteNum(v) && v < 0) issues.push({ severity: 'error', code: 'negative-size', message: `“${o.name || o.id}” has a negative size on the ${AXES[i]} axis.`, objectId: o.id });
        if (v === 0) issues.push({ severity: 'warning', code: 'zero-size', message: `“${o.name || o.id}” has zero size on the ${AXES[i]} axis (invisible or degenerate geometry).`, objectId: o.id });
      }
    }
    if (o.scale) {
      for (let i = 0; i < 3; i += 1) {
        const v = o.scale[i];
        if (isFiniteNum(v) && v <= 0) issues.push({ severity: 'error', code: 'invalid-scale', message: `“${o.name || o.id}” has a non-positive scale on the ${AXES[i]} axis.`, objectId: o.id });
      }
    }
    if (o.materialProfile && !(o.materialProfile in MATERIAL_PROFILES)) {
      issues.push({ severity: 'error', code: 'unknown-material-profile', message: `“${o.name || o.id}” references unknown material profile “${o.materialProfile}”.`, objectId: o.id });
    }
    if (o.groupId) groupCounts.set(o.groupId, (groupCounts.get(o.groupId) ?? 0) + 1);
  }

  const singletons = [...groupCounts.values()].filter((n) => n === 1).length;
  if (singletons > 0) {
    issues.push({ severity: 'warning', code: 'singleton-groups', message: `${singletons} group(s) contain a single object — harmless, but consider ungrouping.` });
  }

  const sketchIds = new Set<string>();
  for (const sk of project.sketches ?? []) {
    if (!sk.id || sketchIds.has(sk.id)) {
      issues.push({ severity: 'error', code: 'duplicate-sketch-id', message: `Sketch “${sk.name || sk.id}” has a missing or duplicate id.` });
    }
    sketchIds.add(sk.id);
    for (const pt of sk.points ?? []) {
      if (!isFiniteNum(pt.x) || !isFiniteNum(pt.z)) {
        issues.push({ severity: 'error', code: 'non-finite-sketch-point', message: `Sketch “${sk.name || sk.id}” has a point with a non-finite coordinate.` });
        break;
      }
    }
    if (sk.kind === 'circle' && sk.radius !== undefined && (!isFiniteNum(sk.radius) || sk.radius <= 0)) {
      issues.push({ severity: 'error', code: 'invalid-sketch-radius', message: `Sketch circle “${sk.name || sk.id}” has an invalid radius.` });
    }
  }

  const levelIds = new Set<string>();
  for (const lv of project.levels ?? []) {
    if (!lv.id || levelIds.has(lv.id)) issues.push({ severity: 'error', code: 'duplicate-level-id', message: `Level “${lv.name || lv.id}” has a missing or duplicate id.` });
    levelIds.add(lv.id);
  }

  if (objects.length > 5000) {
    issues.push({ severity: 'error', code: 'object-cap', message: `Project has ${objects.length} objects — over the 5,000-object safety cap. Split the project before further saves.` });
  }

  return issues;
}

export interface RepairResult {
  project: Ga1aProject;
  fixes: string[];
}

/** Conservative structural repair. Never deletes objects; reports every fix. */
export function repairProject(input: Ga1aProject): RepairResult {
  const project = clone(input);
  const fixes: string[] = [];
  project.objects = Array.isArray(project.objects) ? project.objects : [];
  project.sketches = Array.isArray(project.sketches) ? project.sketches : [];

  const usedIds = new Set<string>();
  const uniqueId = (base: string): string => {
    let candidate = base;
    let n = 2;
    while (usedIds.has(candidate)) { candidate = `${base}-r${n}`; n += 1; }
    usedIds.add(candidate);
    return candidate;
  };

  for (const o of project.objects as SceneObject[]) {
    const label = o.name?.trim() || o.id || '(unnamed)';
    if (!o.id) {
      o.id = createId('obj');
      fixes.push(`Assigned a new id to “${label}”.`);
    } else if (usedIds.has(o.id)) {
      const fresh = uniqueId(o.id);
      fixes.push(`Renamed duplicate object id “${o.id}” (“${label}”) to “${fresh}” so both objects survive.`);
      o.id = fresh;
    } else {
      usedIds.add(o.id);
    }

    if (!PRIMITIVE_KINDS.includes(o.kind) && o.kind !== 'feature') {
      fixes.push(`Changed “${label}” from unknown kind “${String(o.kind)}” to box (geometry preserved approximately — review it).`);
      o.kind = 'box';
    }
    if (o.kind === 'feature') {
      let broken = !o.feature;
      if (o.feature) {
        try { broken = !validateFeature(o.feature).ok; } catch { broken = true; }
      }
      if (broken) {
        fixes.push(`Removed the broken parametric feature from “${label}” and fell back to a box of its bounding size (review the shape).`);
        delete o.feature;
        o.kind = 'box';
      }
    }
    if (!o.name?.trim()) {
      o.name = `Untitled ${o.kind}`;
      fixes.push(`Named an unnamed ${o.kind} “${o.name}”.`);
    }

    const fixVec = (vec: unknown, fallback: number, field: string): Vec3 => {
      const arr = Array.isArray(vec) ? (vec as unknown[]) : [];
      const out: Vec3 = [fallback, fallback, fallback];
      for (let i = 0; i < 3; i += 1) {
        const raw = arr[i];
        if (isFiniteNum(raw)) out[i] = raw;
        else fixes.push(`Reset “${label}” ${field}.${AXES[i]} (not a finite number) to ${fallback}.`);
      }
      return out;
    };
    o.position = fixVec(o.position, 0, 'position');
    o.rotationDeg = fixVec(o.rotationDeg, 0, 'rotationDeg');
    o.scale = fixVec(o.scale, 1, 'scale');
    o.size = fixVec(o.size, 1, 'size');

    for (let i = 0; i < 3; i += 1) {
      if (o.size[i] < 0) {
        fixes.push(`Made “${label}” size.${AXES[i]} positive (was ${o.size[i]}).`);
        o.size[i] = Math.abs(o.size[i]);
      }
      if (o.scale[i] <= 0) {
        fixes.push(`Reset “${label}” scale.${AXES[i]} (was ${o.scale[i]}) to 1.`);
        o.scale[i] = 1;
      }
    }

    if (o.materialProfile && !(o.materialProfile in MATERIAL_PROFILES)) {
      fixes.push(`Cleared unknown material profile “${o.materialProfile}” from “${label}” (falls back to its material label).`);
      delete o.materialProfile;
    }
    if (typeof o.groupId === 'string' && o.groupId.trim() === '') {
      delete o.groupId;
      fixes.push(`Removed an empty group id from “${label}”.`);
    }
  }

  const usedSketchIds = new Set<string>();
  for (const sk of project.sketches) {
    const label = sk.name?.trim() || sk.id || '(unnamed sketch)';
    if (!sk.id || usedSketchIds.has(sk.id)) {
      const fresh = createId('sk');
      fixes.push(`Assigned sketch “${label}” a fresh id “${fresh}”.`);
      sk.id = fresh;
    }
    usedSketchIds.add(sk.id);
    const before = sk.points?.length ?? 0;
    sk.points = (sk.points ?? []).filter((pt) => isFiniteNum(pt.x) && isFiniteNum(pt.z));
    if (sk.points.length !== before) fixes.push(`Removed ${before - sk.points.length} sketch point(s) with invalid coordinates from “${label}”.`);
    if (sk.kind === 'circle' && sk.radius !== undefined && (!isFiniteNum(sk.radius) || sk.radius <= 0)) {
      fixes.push(`Reset radius of sketch circle “${label}” to 0.5 m.`);
      sk.radius = 0.5;
    }
  }

  const usedLevelIds = new Set<string>();
  for (const lv of project.levels ?? []) {
    if (!lv.id || usedLevelIds.has(lv.id)) {
      const fresh = createId('level');
      fixes.push(`Assigned level “${lv.name || '(unnamed)'}” a fresh id.`);
      lv.id = fresh;
    }
    usedLevelIds.add(lv.id);
  }

  project.updatedAt = new Date().toISOString();
  return { project, fixes };
}

// ------------------------------------------------------------- backup/restore

export interface FullBackup {
  app: 'GA1A';
  kind: 'ga1a-full-backup';
  version: 1;
  exportedAt: string;
  projects: Ga1aProject[];
  errors: CapturedError[];
  note: string;
}

/**
 * Whole-workspace backup (all local projects + captured errors).
 * AI provider credentials are deliberately NOT included — re-enter keys in
 * the admin console after a restore (keys are per-browser secrets).
 */
export function buildFullBackup(projects: Ga1aProject[], errors: CapturedError[]): string {
  const backup: FullBackup = {
    app: 'GA1A',
    kind: 'ga1a-full-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    projects,
    errors,
    note: 'GA1A full-workspace backup. Contains projects and the local error log only — no account credentials or AI API keys.',
  };
  return JSON.stringify(backup, null, 2);
}

export function parseFullBackup(text: string): { projects: Ga1aProject[]; errors: CapturedError[]; warnings: string[] } {
  const warnings: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { projects: [], errors: [], warnings: ['Backup file is not valid JSON.'] };
  }
  const env = parsed as Partial<FullBackup>;
  if (env?.app !== 'GA1A' || env?.kind !== 'ga1a-full-backup') {
    // Be forgiving: a bare array of projects is also accepted.
    if (Array.isArray(parsed)) {
      const projects: Ga1aProject[] = [];
      (parsed as unknown[]).forEach((entry, i) => {
        const r = validateProject(entry);
        if (r.ok && r.project) projects.push(r.project);
        else warnings.push(`Entry ${i + 1} skipped: ${(r.errors ?? []).join(' ') || 'invalid project'}`);
      });
      return { projects, errors: [], warnings };
    }
    return { projects: [], errors: [], warnings: ['Not a GA1A full-workspace backup file.'] };
  }
  const projects: Ga1aProject[] = [];
  (env.projects ?? []).forEach((entry, i) => {
    const r = validateProject(entry);
    if (r.ok && r.project) projects.push(r.project);
    else warnings.push(`Project ${i + 1} skipped: ${(r.errors ?? []).join(' ') || 'invalid project'}`);
  });
  const errors = Array.isArray(env.errors)
    ? env.errors.filter((e) => e && typeof (e as CapturedError).message === 'string') as CapturedError[]
    : [];
  return { projects, errors, warnings };
}

// ------------------------------------------------------------------- storage

export const GA1A_STORAGE_KEYS = ['ga1a.projects.v1', 'ga1a.ui.v1', 'ga1a.errors.v1', 'ga1a.ai.v1'];

export function storageUsage(storage: Pick<Storage, 'getItem' | 'length' | 'key'> | null): { totalBytes: number; entries: { key: string; bytes: number }[] } {
  if (!storage) return { totalBytes: 0, entries: [] };
  const keys = new Set<string>(GA1A_STORAGE_KEYS);
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k?.startsWith('ga1a.')) keys.add(k);
    }
  } catch { /* storage enumeration unavailable — known keys still reported */ }
  const entries = [...keys].map((key) => {
    let bytes = 0;
    try { bytes = (storage.getItem(key) ?? '').length * 2; } catch { /* unreadable */ }
    return { key, bytes };
  }).filter((e) => e.bytes > 0).sort((a, b) => b.bytes - a.bytes);
  return { totalBytes: entries.reduce((sum, e) => sum + e.bytes, 0), entries };
}

export async function estimateStorageQuota(): Promise<{ usage: number | null; quota: number | null }> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return { usage: null, quota: null };
    const est = await navigator.storage.estimate();
    return { usage: est.usage ?? null, quota: est.quota ?? null };
  } catch {
    return { usage: null, quota: null };
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// --------------------------------------------------------------- auth checks

export interface AuthChecklistItem {
  label: string;
  status: 'ok' | 'warn' | 'info';
  hint: string;
}

/**
 * Self-service sign-up diagnosis for the admin console. Everything here is
 * derivable client-side; server-only settings (autoconfirm, SMTP) are called
 * out as "check in Supabase" guidance rather than guessed.
 */
export function authChecklist(input: {
  configured: boolean;
  origin: string;
  googleEnabled: boolean;
  signedInEmail: string | null;
}): AuthChecklistItem[] {
  const items: AuthChecklistItem[] = [];
  const origin = input.origin.replace(/\/+$/, '');

  if (input.configured) {
    items.push({ label: 'Cloud accounts configured in this build', status: 'ok', hint: 'VITE_SUPABASE_URL + publishable key are present, so email sign-up/sign-in and cloud sync are available.' });
  } else {
    items.push({ label: 'Cloud accounts NOT configured in this build', status: 'warn', hint: 'This build runs browser-local only. Set the Supabase env vars (see CLOUD.md) and redeploy to enable accounts.' });
  }

  const isPreviewHost = /-damian-001-xs-projects\.vercel\.app$/.test(origin) && !origin.startsWith('https://ga1a.vercel.app');
  const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  if (isPreviewHost) {
    items.push({ label: 'You are on a Vercel preview deployment', status: 'info', hint: `Auth redirects from ${origin} are covered by the wildcard allow-list entry in Supabase → Authentication → URL Configuration. Email confirmation/reset links still land on the site URL if a redirect is not allow-listed — check there first if sign-up “does nothing”.` });
  } else if (isLocalhost) {
    items.push({ label: 'You are on a local dev origin', status: 'info', hint: 'localhost origins must be in the Supabase redirect allow-list (5173 and 4173 are added).' });
  } else {
    items.push({ label: 'Production origin', status: 'ok', hint: 'This origin is the Supabase site URL — redirects land here.' });
  }

  if (input.googleEnabled) {
    items.push({ label: 'Google sign-in offered', status: 'ok', hint: 'VITE_GOOGLE_OAUTH=true — also make sure the Google provider is enabled in Supabase with matching client credentials.' });
  } else {
    items.push({ label: 'Google sign-in hidden', status: 'warn', hint: 'The Google provider is not enabled on the Supabase project, so the button is hidden. To enable: Supabase → Authentication → Providers → Google (add OAuth client id/secret), then set VITE_GOOGLE_OAUTH=true and redeploy.' });
  }

  if (input.signedInEmail) {
    items.push({ label: `Signed in as ${input.signedInEmail}`, status: 'ok', hint: 'Cloud sync is active for this account; projects upload automatically after edits and on “Sync now”.' });
  } else if (input.configured) {
    items.push({ label: 'Signed out', status: 'info', hint: 'Use “Create account” in the sign-in dialog. With email auto-confirm on, you are signed in immediately — no email round-trip. If sign-up appears to do nothing, check Supabase → Authentication → Audit/events and confirm “Allow new users to sign up” is on.' });
  }

  items.push({ label: 'Password-reset emails use Supabase’s built-in mailer', status: 'info', hint: 'Built-in email is rate-limited (fine for low volume). For production volume, configure custom SMTP in Supabase → Project Settings → Auth → SMTP.' });

  return items;
}
