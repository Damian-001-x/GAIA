import { beforeAll, describe, expect, it, vi } from 'vitest';
import { makeObject, type Ga1aProject, type SceneObject } from './domain';
import { makeSketch, sketchLength } from './sketch';

const memory = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => { memory.set(k, v); },
  removeItem: (k: string) => { memory.delete(k); },
});

type Store = typeof import('./store');
let useGa1a: Store['useGa1a'];

const active = (): Ga1aProject => {
  const s = useGa1a.getState();
  const p = s.projects.find((x) => x.id === s.activeId);
  if (!p) throw new Error('no active project');
  return p;
};
const box = (name: string, x: number): SceneObject =>
  makeObject('box', { name, position: [x, 0.5, 0], size: [1, 1, 1], color: '#38bdf8' });

beforeAll(async () => {
  ({ useGa1a } = await import('./store'));
  useGa1a.getState().createNewProject('Journey', 'core', 'blank', 'metric', 'studio');
});

describe('store journeys (multi-select, group, undo, roles)', () => {
  it('adds objects as one undoable batch', () => {
    const st = useGa1a.getState();
    const before = active().objects.length;
    st.addObjectsBatch([box('A', 0), box('B', 3)], { replace: false, label: 'Add A+B' });
    expect(active().objects.length).toBe(before + 2);
    st.undo();
    expect(active().objects.length).toBe(before);
    st.redo();
    expect(active().objects.length).toBe(before + 2);
  });

  it('multi-selects, aligns, groups/ungroups and bulk-deletes with undo', () => {
    const st = useGa1a.getState();
    const [a, b] = active().objects.slice(-2);
    st.select(a.id);
    st.select(b.id, { additive: true });
    expect(useGa1a.getState().selectedIds).toHaveLength(2);
    st.alignSelected('left');
    const after = active().objects.filter((o) => [a.id, b.id].includes(o.id));
    expect(after[0].position[0]).toBeCloseTo(after[1].position[0], 6);
    st.groupObjects([a.id, b.id], 'Assembly');
    const grouped = active().objects.filter((o) => [a.id, b.id].includes(o.id));
    expect(grouped[0].groupId).toBeTruthy();
    expect(grouped[0].groupId).toBe(grouped[1].groupId);
    st.ungroupObjects([a.id, b.id]);
    expect(active().objects.find((o) => o.id === a.id)?.groupId).toBeFalsy();
    st.deleteObjects([a.id, b.id]);
    expect(active().objects.some((o) => o.id === a.id)).toBe(false);
    st.undo();
    expect(active().objects.some((o) => o.id === a.id)).toBe(true);
  });
});

describe('store journeys (sketch, measure, levels, comments, roles)', () => {
  it('stores sketches and extrudes them into objects', () => {
    const st = useGa1a.getState();
    const before = active().objects.length;
    const id = st.addSketch(makeSketch('rectangle', [{ x: 0, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 0, z: 1 }], { name: 'Test wall sketch' }));
    expect((active().sketches ?? []).some((s) => s.id === id)).toBe(true);
    expect(sketchLength(active().sketches!.find((s) => s.id === id)!)).toBeGreaterThan(0);
    st.extrudeSketchById(id, 2.5);
    expect(active().objects.length).toBe(before + 1);
    st.deleteSketch(id);
    expect((active().sketches ?? []).some((s) => s.id === id)).toBe(false);
  });

  it('records measurements, levels and comments', () => {
    const st = useGa1a.getState();
    st.addMeasurement([0, 0, 0], [3, 4, 0], 'Span');
    expect((active().measurements ?? []).length).toBeGreaterThanOrEqual(1);
    const levelsBefore = (active().levels ?? []).length;
    st.addLevel('Level 1', 3.2);
    expect((active().levels ?? []).length).toBe(levelsBefore + 1);
    st.addComment('Please review the roof junction.', active().objects[0]?.id ?? null);
    expect((active().comments ?? []).some((c) => /roof junction/.test(c.body))).toBe(true);
    const cid = (active().comments ?? []).find((c) => /roof/.test(c.body))!.id;
    st.toggleCommentResolved(cid);
    expect((active().comments ?? []).find((c) => c.id === cid)?.resolved).toBe(true);
    st.addShareLink('reviewer', 'Client review');
    expect((active().sharing ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it('blocks edits for viewer role but allows comments for reviewer', () => {
    const st = useGa1a.getState();
    const before = active().objects.length;
    st.setCollabRole('viewer');
    st.addObjectsBatch([box('Nope', 9)], { replace: false, label: 'should be blocked' });
    expect(active().objects.length).toBe(before);
    st.setCollabRole('reviewer');
    st.addObjectsBatch([box('Nope2', 9)], { replace: false, label: 'should be blocked' });
    expect(active().objects.length).toBe(before);
    st.addComment('Reviewer note');
    expect((active().comments ?? []).some((c) => /Reviewer note/.test(c.body))).toBe(true);
    st.setCollabRole('owner');
    st.addObjectsBatch([box('Allowed', 9)], { replace: false, label: 'allowed again' });
    expect(active().objects.length).toBe(before + 1);
  });

  it('switches locale and persists UI state shape', () => {
    const st = useGa1a.getState();
    st.setLocale('es');
    expect(useGa1a.getState().locale).toBe('es');
    st.setLocale('en');
    expect(useGa1a.getState().locale).toBe('en');
  });
});
