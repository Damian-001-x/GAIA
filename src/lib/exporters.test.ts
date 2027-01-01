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
    // A box tessellates to 12 triangles / 36 corner vertices.
    expect(vertices).toHaveLength(36);
    expect(faces).toHaveLength(12);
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
    const secondFaces = obj.split('\n').filter((l) => l.startsWith('f ')).slice(12);
    // Second box starts after the first box's 36 vertices → first index is 37.
    expect(secondFaces[0]).toMatch(/^f 37\/\/37 /);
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
