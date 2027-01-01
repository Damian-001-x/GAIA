import type { Ga1aProject } from './domain';
import { validateProject } from './domain';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

/**
 * Cloud storage + auth (Supabase). Everything here is optional at runtime:
 * without VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY the app stays in honest
 * local-browser mode and every function below no-ops or returns null.
 *
 * Rows live in `ga1a_projects` (see supabase/migrations/): the full .ga1a
 * document is stored in `data`, and `local_id` mirrors the in-document
 * project id so cloud rows can be matched to local projects and upserted
 * idempotently. Owner-only access is enforced by Row Level Security.
 */

export interface CloudUser {
  id: string;
  email: string;
}

export type AuthResult = { error: string | null; notice?: string };

// --------------------------------------------------------------------- auth

export async function getSessionUser(): Promise<CloudUser | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  const u = data.session?.user;
  return u ? { id: u.id, email: u.email ?? 'Signed-in user' } : null;
}

/** Subscribe to auth changes; returns an unsubscribe function. */
export function onAuthChange(cb: (user: CloudUser | null) => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => undefined;
  const { data } = sb.auth.onAuthStateChange((_event, session) => {
    const u = session?.user;
    cb(u ? { id: u.id, email: u.email ?? 'Signed-in user' } : null);
  });
  return () => data.subscription.unsubscribe();
}

export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Cloud sign-in is not configured in this build.' };
  const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
  return { error: error ? friendlyAuthError(error.message) : null };
}

export async function signUpWithEmail(email: string, password: string): Promise<AuthResult> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Cloud sign-up is not configured in this build.' };
  const { data, error } = await sb.auth.signUp({
    email: email.trim(),
    password,
    options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}#/app` },
  });
  if (error) return { error: friendlyAuthError(error.message) };
  if (!data.session) {
    return { error: null, notice: 'Account created — check your email to confirm, then sign in.' };
  }
  return { error: null };
}

export async function signInWithGoogle(): Promise<AuthResult> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Cloud sign-in is not configured in this build.' };
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${window.location.origin}${window.location.pathname}#/app` },
  });
  return { error: error ? friendlyAuthError(error.message) : null };
}

export async function sendPasswordReset(email: string): Promise<AuthResult> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Cloud accounts are not configured in this build.' };
  const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: `${window.location.origin}${window.location.pathname}#/app`,
  });
  return { error: error ? friendlyAuthError(error.message) : null, notice: error ? undefined : 'Password reset email sent — check your inbox.' };
}

export async function updatePassword(newPassword: string): Promise<AuthResult> {
  const sb = getSupabaseClient();
  if (!sb) return { error: 'Cloud accounts are not configured in this build.' };
  const { error } = await sb.auth.updateUser({ password: newPassword });
  return {
    error: error ? friendlyAuthError(error.message) : null,
    notice: error ? undefined : 'Password updated — you are signed in with your new password.',
  };
}

/**
 * Subscribe to the PASSWORD_RECOVERY auth event (fires when a user lands
 * from a "reset password" email link and a recovery session is established).
 * Returns an unsubscribe function. The store flips `passwordRecovery` so the
 * auth panel can show a "set new password" form instead of stranding the
 * user signed-in-but-unable-to-change-password.
 */
export function onPasswordRecovery(cb: () => void): () => void {
  const sb = getSupabaseClient();
  if (!sb) return () => undefined;
  const { data } = sb.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') cb();
  });
  return () => data.subscription.unsubscribe();
}

export async function signOutUser(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid login credentials')) return 'Incorrect email or password. If you are new here, create an account below.';
  if (m.includes('email not confirmed')) return 'Please confirm your email first (check your inbox), then sign in.';
  if (m.includes('user already registered')) return 'That email already has an account — sign in instead.';
  if (m.includes('password should be')) return 'Password is too short — use at least 6 characters.';
  if (m.includes('failed to fetch') || m.includes('network')) return 'Could not reach the cloud service — check your connection and try again.';
  if (m.includes('provider is not enabled') || m.includes('unsupported provider') || m.includes('oauth')) return 'Google sign-in is not enabled on this cloud project yet — please use email and password.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Too many attempts or emails sent recently — wait a few minutes, then try again.';
  if (m.includes('session not found') || m.includes('not authenticated') || m.includes('no session')) return 'Your reset link has expired — request a new password reset email.';
  return message;
}

// ----------------------------------------------------------------- projects

/** Normalise a cloud row's `data` jsonb into a validated project (or null). */
export function rowToProject(data: unknown): Ga1aProject | null {
  const r = validateProject(data);
  return r.ok && r.project ? r.project : null;
}

export interface MergeResult {
  merged: Ga1aProject[];
  addedFromCloud: number;
  updatedFromCloud: number;
  keptLocal: number;
}

/**
 * Last-write-wins merge by project id, comparing `updatedAt`:
 * cloud-only projects are added, conflicts keep the newer side,
 * local-only projects are kept (and will be pushed on the next sync).
 * Pure and unit-tested — no network involved.
 */
export function mergeProjectLists(local: Ga1aProject[], remote: Ga1aProject[]): MergeResult {
  const byId = new Map<string, Ga1aProject>();
  for (const p of local) byId.set(p.id, p);
  let addedFromCloud = 0;
  let updatedFromCloud = 0;
  for (const r of remote) {
    const existing = byId.get(r.id);
    if (!existing) {
      byId.set(r.id, r);
      addedFromCloud++;
    } else if (r.updatedAt > existing.updatedAt) {
      byId.set(r.id, r);
      updatedFromCloud++;
    }
  }
  const merged = [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return { merged, addedFromCloud, updatedFromCloud, keptLocal: merged.length - addedFromCloud };
}

export async function fetchCloudProjects(userId: string): Promise<Ga1aProject[]> {
  const sb = getSupabaseClient();
  if (!sb) return [];
  const { data, error } = await sb
    .from('ga1a_projects')
    .select('local_id,data,updated_at')
    .eq('owner_id', userId)
    .order('updated_at', { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const projects: Ga1aProject[] = [];
  for (const row of data ?? []) {
    const p = rowToProject((row as { data: unknown }).data);
    if (p) projects.push(p);
  }
  return projects;
}

export async function upsertCloudProject(userId: string, project: Ga1aProject): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { error } = await sb.from('ga1a_projects').upsert(
    {
      owner_id: userId,
      local_id: project.id,
      name: project.name.slice(0, 200),
      studio: project.studio,
      units: project.units,
      data: project,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id,local_id' },
  );
  if (error) throw new Error(error.message);
}

export async function deleteCloudProject(userId: string, localId: string): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { error } = await sb.from('ga1a_projects').delete().eq('owner_id', userId).eq('local_id', localId);
  if (error) throw new Error(error.message);
}

/** Mirror a checkpoint into `ga1a_revisions` as a cloud backup snapshot. */
export async function insertCheckpointRevision(
  userId: string,
  localId: string,
  label: string,
  snapshot: Ga1aProject,
): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  const { data, error: lookupError } = await sb
    .from('ga1a_projects')
    .select('id')
    .eq('owner_id', userId)
    .eq('local_id', localId)
    .maybeSingle();
  if (lookupError) throw new Error(lookupError.message);
  const rowId = (data as { id?: string } | null)?.id;
  if (!rowId) return; // project not pushed yet — checkpoint still exists locally
  const { error } = await sb.from('ga1a_revisions').insert({
    project_id: rowId,
    author_id: userId,
    label: label.slice(0, 200),
    data: snapshot,
  });
  if (error) throw new Error(error.message);
}

// ----------------------------------------------------------------- presence

export interface PresenceState { id: string; name: string; role: string; selectedId: string | null; at: number }
export interface PresenceHandle { update: (state: PresenceState) => void; leave: () => void }

/**
 * Supabase Realtime presence for one project (ephemeral; nothing persisted).
 * Returns null when the cloud client is unavailable — callers fall back to
 * cross-tab BroadcastChannel presence. Best-effort by design: failures leave
 * presence empty rather than breaking editing.
 */
export function joinProjectPresence(
  projectId: string,
  initial: PresenceState,
  onPeers: (peers: PresenceState[]) => void,
): PresenceHandle | null {
  const sb = getSupabaseClient();
  if (!sb) return null;
  try {
    const channel = sb.channel(`ga1a-presence-${projectId}`, {
      config: { presence: { key: initial.id } },
    });
    channel.on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState() as Record<string, unknown[]>;
      const peers: PresenceState[] = [];
      for (const entries of Object.values(state)) {
        for (const raw of entries) {
          const r = raw as Partial<PresenceState>;
          if (r && typeof r.id === 'string') {
            peers.push({ id: r.id, name: typeof r.name === 'string' ? r.name : 'User', role: typeof r.role === 'string' ? r.role : 'viewer', selectedId: typeof r.selectedId === 'string' ? r.selectedId : null, at: typeof r.at === 'number' ? r.at : Date.now() });
          }
        }
      }
      onPeers(peers);
    });
    void channel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') { try { await channel.track(initial); } catch { /* presence is best-effort */ } }
    });
    return {
      update: (state) => { void channel.track(state).catch(() => undefined); },
      leave: () => { void sb.removeChannel(channel).catch(() => undefined); },
    };
  } catch {
    return null;
  }
}

export { isSupabaseConfigured };
