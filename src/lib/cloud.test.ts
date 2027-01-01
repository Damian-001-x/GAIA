import { describe, expect, it } from 'vitest';
import { createProject, type Ga1aProject } from './domain';
import { mergeProjectLists, rowToProject } from './cloud';
import { savePillLabel } from './store';

function project(name: string, updatedAt: string): Ga1aProject {
  const p = createProject(name, 'core', 'blank', 'metric');
  return { ...p, updatedAt };
}

describe('mergeProjectLists (cloud last-write-wins)', () => {
  it('adds cloud-only projects', () => {
    const local = project('Local', '2027-01-01T00:00:00.000Z');
    const remote = project('From cloud', '2027-01-02T00:00:00.000Z');
    const res = mergeProjectLists([local], [remote]);
    expect(res.addedFromCloud).toBe(1);
    expect(res.merged.map((p) => p.name).sort()).toEqual(['From cloud', 'Local']);
  });

  it('keeps the newer side on conflict', () => {
    const local = project('Old local', '2027-01-01T00:00:00.000Z');
    const remoteNewer: Ga1aProject = { ...local, name: 'Newer cloud', updatedAt: '2027-01-03T00:00:00.000Z' };
    const res = mergeProjectLists([local], [remoteNewer]);
    expect(res.updatedFromCloud).toBe(1);
    expect(res.merged).toHaveLength(1);
    expect(res.merged[0].name).toBe('Newer cloud');

    const localNewer: Ga1aProject = { ...local, name: 'Newer local', updatedAt: '2027-01-05T00:00:00.000Z' };
    const res2 = mergeProjectLists([localNewer], [remoteNewer]);
    expect(res2.updatedFromCloud).toBe(0);
    expect(res2.merged[0].name).toBe('Newer local');
  });

  it('keeps local-only projects for upload and sorts newest first', () => {
    const a = project('A older', '2027-01-01T00:00:00.000Z');
    const b = project('B newer', '2027-01-04T00:00:00.000Z');
    const res = mergeProjectLists([a, b], []);
    expect(res.keptLocal).toBe(2);
    expect(res.merged.map((p) => p.name)).toEqual(['B newer', 'A older']);
  });

  it('is idempotent for identical lists', () => {
    const a = project('Same', '2027-01-01T00:00:00.000Z');
    const res = mergeProjectLists([a], [{ ...a }]);
    expect(res.addedFromCloud).toBe(0);
    expect(res.updatedFromCloud).toBe(0);
    expect(res.merged).toHaveLength(1);
  });
});

describe('rowToProject', () => {
  it('validates a cloud data payload', () => {
    const p = project('Cloud row', '2027-01-01T00:00:00.000Z');
    expect(rowToProject(JSON.parse(JSON.stringify(p)))?.name).toBe('Cloud row');
  });

  it('rejects garbage payloads', () => {
    expect(rowToProject(null)).toBeNull();
    expect(rowToProject({ nope: true })).toBeNull();
    expect(rowToProject('string')).toBeNull();
  });
});

describe('savePillLabel', () => {
  const base = { saveStatus: 'saved' as const, cloudStatus: 'synced' as const, hasUser: true, lastSavedAt: null, lastSyncedAt: null };

  it('reports cloud sync honestly when signed in', () => {
    expect(savePillLabel(base)).toContain('cloud synced');
    expect(savePillLabel({ ...base, cloudStatus: 'syncing' })).toContain('Syncing to cloud');
    expect(savePillLabel({ ...base, cloudStatus: 'error' })).toContain('cloud sync failed');
    expect(savePillLabel({ ...base, saveStatus: 'saving' })).toContain('Saving locally');
  });

  it('labels local-only saves without claiming cloud', () => {
    const label = savePillLabel({ ...base, hasUser: false, cloudStatus: 'signed-out' });
    expect(label).toContain('Saved locally');
    expect(label).not.toContain('cloud synced');
  });
});
