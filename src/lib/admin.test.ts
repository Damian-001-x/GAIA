import { describe, expect, it } from 'vitest';
import { createProject, makeObject, validateProject, type Ga1aProject } from './domain';
import {
  authChecklist, buildFullBackup, isAdminEmail, parseFullBackup, repairProject,
  scanProject, storageUsage,
} from './admin';
import type { CapturedError } from './reporting';

function fixture(): Ga1aProject {
  const p = createProject('Admin fixture', 'core', 'blank', 'metric');
  const a = makeObject('box', { name: 'Beam', position: [0, 0.5, 0], size: [4, 0.5, 0.5] });
  const b = makeObject('cylinder', { name: 'Post', position: [2, 0.5, 0], size: [0.4, 1, 0.4] });
  p.objects = [a, b];
  return p;
}

describe('project integrity scan', () => {
  it('finds nothing to fix in a clean project', () => {
    expect(scanProject(fixture()).filter((i) => i.severity === 'error')).toEqual([]);
  });

  it('detects duplicates, unknown kinds/materials, bad numbers and bad scale', () => {
    const p = fixture();
    const [a, b] = p.objects;
    b.id = a.id;
    (b as unknown as { kind: string }).kind = 'pyramid';
    b.position = [Number.NaN, 0, 0] as unknown as typeof b.position;
    b.size = [-1, 1, 1] as unknown as typeof b.size;
    b.scale = [0, 1, 1] as unknown as typeof b.scale;
    b.materialProfile = 'unobtainium';
    b.name = '';
    const issues = scanProject(p);
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('duplicate-object-id');
    expect(codes).toContain('unknown-kind');
    expect(codes).toContain('non-finite-number');
    expect(codes).toContain('negative-size');
    expect(codes).toContain('invalid-scale');
    expect(codes).toContain('unknown-material-profile');
    expect(codes).toContain('empty-name');
  });

  it('detects broken sketch points and singleton groups', () => {
    const p = fixture();
    p.objects[0].groupId = 'solo-group';
    p.sketches = [{
      id: 'sk1', kind: 'line', name: 'Trace', layer: '0', visible: true, locked: false, color: '#fff',
      points: [{ x: 0, z: 0 }, { x: Number.POSITIVE_INFINITY, z: 1 }], constraints: [],
    }];
    const codes = scanProject(p).map((i) => i.code);
    expect(codes).toContain('non-finite-sketch-point');
    expect(codes).toContain('singleton-groups');
  });
});

describe('conservative repair', () => {
  it('repairs corruption, keeps every object, and passes schema validation', () => {
    const p = fixture();
    const [a, b] = p.objects;
    const aId = a.id;
    b.id = a.id;
    (b as unknown as { kind: string }).kind = 'pyramid';
    b.position = [Number.NaN, 0, 0] as unknown as typeof b.position;
    b.size = [-1, 1, 1] as unknown as typeof b.size;
    b.scale = [0, 1, 1] as unknown as typeof b.scale;
    b.materialProfile = 'unobtainium';
    p.sketches = [{
      id: 'sk1', kind: 'circle', name: 'Round', layer: '0', visible: true, locked: false, color: '#fff',
      points: [{ x: 0, z: 0 }], radius: -3, constraints: [],
    }];

    const { project, fixes } = repairProject(p);
    expect(project.objects).toHaveLength(2);
    expect(new Set(project.objects.map((o) => o.id)).size).toBe(2);
    expect(project.objects[0].id).toBe(aId);
    expect(project.objects[1].kind).toBe('box');
    expect(project.objects[1].size[0]).toBe(1);
    expect(project.objects[1].scale[0]).toBe(1);
    expect(Number.isFinite(project.objects[1].position[0])).toBe(true);
    expect(project.objects[1].materialProfile).toBeUndefined();
    expect(project.sketches?.[0].radius).toBe(0.5);
    expect(fixes.length).toBeGreaterThanOrEqual(5);
    expect(scanProject(project).filter((i) => i.severity === 'error')).toEqual([]);
    expect(validateProject(project).ok).toBe(true);

    // Idempotent: a second pass has nothing left to fix.
    expect(repairProject(project).fixes).toEqual([]);
  });

  it('does not mutate the input project', () => {
    const p = fixture();
    p.objects[1].id = p.objects[0].id;
    const before = p.objects[1].id;
    repairProject(p);
    expect(p.objects[1].id).toBe(before);
  });
});

describe('full-workspace backup', () => {
  const err: CapturedError = { id: 'e1', at: '2027-01-01T00:00:00.000Z', message: 'boom', source: 'test' };

  it('round-trips projects and errors', () => {
    const p = fixture();
    const text = buildFullBackup([p], [err]);
    const parsed = parseFullBackup(text);
    expect(parsed.projects).toHaveLength(1);
    expect(parsed.projects[0].name).toBe('Admin fixture');
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.warnings).toEqual([]);
  });

  it('accepts a bare project array and rejects garbage with warnings', () => {
    const p = fixture();
    expect(parseFullBackup(JSON.stringify([p])).projects).toHaveLength(1);
    expect(parseFullBackup('{"nope":true}').warnings.length).toBeGreaterThan(0);
    expect(parseFullBackup('not json').warnings[0]).toContain('not valid JSON');
  });

  it('never embeds AI credentials in a backup', () => {
    const text = buildFullBackup([fixture()], []);
    expect(text).not.toContain('apiKey');
    expect(text).not.toContain('sk-');
  });
});

describe('storage accounting + auth checklist', () => {
  it('sums ga1a.* keys only (UTF-16 byte estimate)', () => {
    const data = new Map<string, string>([
      ['ga1a.projects.v1', 'x'.repeat(100)],
      ['ga1a.errors.v1', 'y'.repeat(10)],
      ['unrelated.key', 'z'.repeat(1000)],
    ]);
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => { data.set(k, v); },
      get length() { return data.size; },
      key: (i: number) => [...data.keys()][i] ?? null,
    };
    const usage = storageUsage(storage);
    expect(usage.totalBytes).toBe(220);
    expect(usage.entries.map((e) => e.key)).toEqual(['ga1a.projects.v1', 'ga1a.errors.v1']);
  });

  it('checklist adapts to origin and sign-in state', () => {
    const preview = authChecklist({ configured: true, origin: 'https://ga1a-abc123-damian-001-xs-projects.vercel.app', googleEnabled: false, signedInEmail: null });
    expect(preview.some((i) => i.label.includes('preview deployment'))).toBe(true);
    expect(preview.some((i) => i.status === 'warn' && i.label.includes('Google'))).toBe(true);

    const local = authChecklist({ configured: false, origin: 'http://localhost:5173', googleEnabled: false, signedInEmail: null });
    expect(local.some((i) => i.status === 'warn' && i.label.includes('NOT configured'))).toBe(true);

    const signedIn = authChecklist({ configured: true, origin: 'https://ga1a.vercel.app', googleEnabled: true, signedInEmail: 'a@b.co' });
    expect(signedIn.some((i) => i.status === 'ok' && i.label.includes('Signed in'))).toBe(true);
  });

  it('admin gate is open when no allowlist is configured (test env)', () => {
    expect(isAdminEmail(null)).toBe(true);
    expect(isAdminEmail('anyone@example.com')).toBe(true);
  });
});

describe('feature-solid integrity (B-rep-style validation in admin)', () => {
  it('accepts a healthy feature object; flags broken ones; repair falls back to a box', () => {
    const p = fixture();
    const good = makeObject('feature', {
      name: 'Body shell', position: [0, 0.5, 0], size: [3, 1, 1.6],
      feature: { type: 'extrude', segments: 24, profile: [[-1.5, -0.5], [1.5, -0.5], [1.5, 0.5], [-1.5, 0.5]], depth: 1.6 },
    });
    p.objects.push(good);
    expect(scanProject(p).filter((i) => i.severity === 'error' && i.code.startsWith('feature'))).toEqual([]);

    const broken = makeObject('feature', { name: 'Bad feature', position: [5, 0.5, 0], size: [1, 1, 1] });
    p.objects.push(broken);
    const codes = scanProject(p).map((i) => i.code);
    expect(codes).toContain('feature-missing-spec');

    const { project: repaired } = repairProject(p);
    const fixed = repaired.objects.find((o) => o.id === broken.id);
    expect(fixed?.kind).toBe('box');
    expect(fixed?.feature).toBeUndefined();
    expect(scanProject(repaired).filter((i) => i.severity === 'error')).toEqual([]);
  });
});
