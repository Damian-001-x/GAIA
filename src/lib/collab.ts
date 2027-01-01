import type { AccessRole, ProjectComment } from './domain';

/**
 * Collaboration rules (spec §10.4): sharing roles, anchored comments and
 * presence. Comments/roles/presence state live in the project document (and
 * therefore sync through the existing per-account cloud sync); presence is
 * ephemeral — Supabase Realtime when signed in, BroadcastChannel across tabs
 * of the same browser otherwise. Editing gates are enforced in the store.
 */
export type CollabAction = 'view' | 'edit' | 'comment' | 'share' | 'manage';

export const ROLE_PERMISSIONS: Record<AccessRole, CollabAction[]> = {
  owner: ['view', 'edit', 'comment', 'share', 'manage'],
  editor: ['view', 'edit', 'comment'],
  reviewer: ['view', 'comment'],
  viewer: ['view'],
};

export function canPerform(role: AccessRole, action: CollabAction): boolean {
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function roleLabel(role: AccessRole): string {
  return { owner: 'Owner', editor: 'Editor', reviewer: 'Reviewer', viewer: 'Viewer' }[role];
}

export function openComments(comments: ProjectComment[]): ProjectComment[] {
  return comments.filter((c) => !c.resolved);
}

export interface PresencePeer {
  /** Stable peer id (account id, or tab id for local presence). */
  id: string;
  name: string;
  role: AccessRole;
  selectedId: string | null;
  at: number;
}

const PRESENCE_TTL_MS = 12_000;

/** Keep peers seen within the TTL, newest per id, excluding self. */
export function mergePresence(peers: PresencePeer[], selfId: string, now = Date.now()): PresencePeer[] {
  const byId = new Map<string, PresencePeer>();
  for (const p of peers) {
    if (p.id === selfId) continue;
    if (now - p.at > PRESENCE_TTL_MS) continue;
    const prev = byId.get(p.id);
    if (!prev || p.at > prev.at) byId.set(p.id, p);
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Human-readable presence line for the UI ("Teddy is editing Wall — north"). */
export function describePeer(peer: PresencePeer, objectName?: string): string {
  return objectName ? `${peer.name} · viewing ${objectName}` : `${peer.name} · ${peer.role}`;
}
