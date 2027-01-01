import { describe, expect, it } from 'vitest';
import { createProject, makeObject } from './domain';
import { buildObj, buildStl } from './exporters';

describe('buildObj', () => {
  it('emits Wavefront OBJ with object groups, vertices, faces and material colours', () => {
    const project = createProject('OBJ test', 'core', 'blank', 'metric');
    const box = makeObject('box', { name: 'Crate', color: '#38bdf8' });
    const obj = buildObj(project, [box]);
    expect(obj).toContain('# GA1A OBJ export');
    expect(obj).toContain('o Crate');
    expect(obj).toContain('usemtl mat_Crate');
    expect(obj).toContain('#38bdf8');
    expect(obj).toContain('Kd 0.220');
    const vertices = obj.split('\n').filter((l) => l.startsWith('v '));
    const faces = obj.split('\n').filter((l) => l.startsWith('f '));
    // Boxes now tessellate as rounded boxes (bevelled edges), so counts are
    // structural rather than exact: non-indexed corners, 3 vertices/face,
    // and strictly more triangles than a plain 12-triangle box.
    expect(vertices.length).toBeGreaterThan(36);
    expect(faces.length).toBeGreaterThan(12);
    expect(faces.length * 3).toBe(vertices.length);
    expect(faces[0]).toContain('//');
  });

  it('skips hidden objects and offsets face indices across objects', () => {
    const project = createProject('OBJ test 2', 'core', 'blank', 'metric');
    const a = makeObject('box', { name: 'Shown' });
    const hidden = { ...makeObject('sphere', { name: 'Secret' }), visible: false };
    const b = makeObject('box', { name: 'Second' });
    const obj = buildObj(project, [a, hidden, b]);
    expect(obj).toContain('o Shown');
    expect(obj).not.toContain('o Secret');
    expect(obj).toContain('o Second');
    const lines = obj.split('\n');
    const secondGroupAt = lines.findIndex((l) => l === 'o Second');
    const firstVerts = lines.slice(0, secondGroupAt).filter((l) => l.startsWith('v ')).length;
    const secondFaces = lines.slice(secondGroupAt).filter((l) => l.startsWith('f '));
    // Second box starts after the first box's vertices → indices offset by that count.
    expect(secondFaces[0]).toMatch(new RegExp(`^f ${firstVerts + 1}//${firstVerts + 1} `));
  });
});

describe('buildStl (regression)', () => {
  it('still produces ASCII STL solids', () => {
    const stl = buildStl([makeObject('box', { name: 'Crate' })]);
    expect(stl).toContain('solid Crate');
    expect(stl).toContain('facet normal');
    expect(stl).toContain('endsolid Crate');
  });
});
