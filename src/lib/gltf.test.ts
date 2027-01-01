import { describe, expect, it, vi } from 'vitest';
// GLTFExporter uses FileReader (browser API) for buffer packing — polyfill for Node.
if (typeof globalThis.FileReader === 'undefined') {
  class FileReaderPolyfill {
    result: ArrayBuffer | string | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;
    async readAsArrayBuffer(blob: Blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
    readAsDataURL(blob: Blob) {
      void blob.arrayBuffer().then((b) => {
        let bin = '';
        const bytes = new Uint8Array(b);
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        this.result = `data:application/octet-stream;base64,${btoa(bin)}`;
        this.onloadend?.();
      });
    }
  }
  vi.stubGlobal('FileReader', FileReaderPolyfill);
}

import { makeObject, type Ga1aProject, type SceneObject } from './domain';
import { buildGlb, parseGlb, GLB_MAX_BYTES } from './gltf';

function project(objects: SceneObject[]): Ga1aProject {
  return {
    id: 'p1', name: 'GLB test', studio: 'core', template: 'blank', units: 'metric', environment: 'studio',
    schemaVersion: 1, createdAt: '2027-01-01T00:00:00.000Z', updatedAt: '2027-01-01T00:00:00.000Z', objects, sketches: [], checkpoints: [],
  } as unknown as Ga1aProject;
}

describe('GLB export/import', () => {
  it('round-trips boxes/cylinders as editable primitives with summaries', async () => {
    const objs = [
      makeObject('box', { name: 'Wall segment', position: [0, 1.5, 0], size: [4, 3, 0.2], color: '#e7e5e4', material: 'Masonry (visual)' }),
      makeObject('cylinder', { name: 'Column', position: [2, 1.5, 1], size: [0.4, 3, 0.4], color: '#94a3b8', material: 'Concrete (visual)' }),
    ];
    const p = project(objs);
    const blob = await buildGlb(p, objs);
    expect(blob.size).toBeGreaterThan(500);
    expect(blob.size).toBeLessThan(GLB_MAX_BYTES);
    const buffer = await blob.arrayBuffer();
    // GLB magic header
    expect(new TextDecoder().decode(buffer.slice(0, 4))).toBe('glTF');
    const result = await parseGlb(buffer, 'roundtrip.glb');
    expect(result.objects.length).toBeGreaterThanOrEqual(2);
    expect(result.summary.join(' ')).toMatch(/import/i);
    const wall = result.objects.find((o) => /Wall/.test(o.name));
    expect(wall).toBeTruthy();
    expect(wall!.size[0]).toBeCloseTo(4, 0);
  });

  it('reports unsupported content honestly on empty input', async () => {
    const p = project([]);
    const blob = await buildGlb(p, []);
    const result = await parseGlb(await blob.arrayBuffer(), 'empty.glb');
    expect(result.objects).toHaveLength(0);
    expect(result.summary.length).toBeGreaterThan(0);
  });
});
