import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { PrimitiveKind, SceneObject, Vec3 } from './domain';
import { buildFeatureMesh, meshBounds } from './features';

/**
 * Display-mesh tessellation — the ONLY place primitive semantics become
 * Three.js geometry, shared by the viewport and the STL exporter so what
 * you export is what you saw. This is NOT a CAD kernel (spec §7.2):
 * precise B-rep/STEP is a later geometry-service milestone.
 */
export function primitiveGeometry(kind: PrimitiveKind, size: Vec3, segments = 28): THREE.BufferGeometry {
  const [a, b, c] = size;
  const seg = Math.max(6, Math.min(48, Math.round(segments)));
  switch (kind) {
    case 'box': {
      // Slightly softened edges catch highlights like real parts (Universal
      // Realism visual tier) instead of razor-sharp CG boxes. Radius is
      // capped by the thinnest dimension so slabs/doors stay valid.
      const r = Math.max(0.001, Math.min(0.03, Math.min(a, b, c) * 0.12));
      return new RoundedBoxGeometry(Math.max(a, r * 2.01), Math.max(b, r * 2.01), Math.max(c, r * 2.01), 2, r);
    }
    case 'sphere': return new THREE.SphereGeometry(a / 2, seg, Math.max(8, Math.round(seg * 0.7)));
    case 'cylinder': return new THREE.CylinderGeometry(a / 2, a / 2, b, seg);
    case 'cone': return new THREE.ConeGeometry(a / 2, b, seg);
    // A "plane" displays/exports as a thin slab so it has a real footprint + volume.
    case 'plane': return new THREE.BoxGeometry(a, Math.max(0.03, b), c);
    case 'feature': return new THREE.BoxGeometry(a, b, c); // never used directly — objectGeometry dispatches features
    case 'torus': {
      const tube = Math.max(0.02, b / 2);
      const ring = Math.max(0.02, a / 2 - tube);
      const g = new THREE.TorusGeometry(ring, tube, Math.max(6, Math.round(seg / 2)), seg);
      g.rotateX(Math.PI / 2); // ring flat in XZ, height = tube diameter
      return g;
    }
  }
}

/**
 * Display/export geometry for any object: parametric feature solids come
 * from the feature engine; primitives use the kernel tessellation. This is
 * the single dispatch the viewport and every exporter share, so what you
 * see is what exports.
 */
export function objectGeometry(o: SceneObject, segments = 28): THREE.BufferGeometry {
  if (o.kind === 'feature' && o.feature) {
    const mesh = buildFeatureMesh(o.feature);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(mesh.positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(mesh.normals, 3));
    geo.setIndex(mesh.indices);
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    return geo;
  }
  return primitiveGeometry(o.kind, o.size, segments);
}

/**
 * Effective mesh scale: `scale` for primitives; for feature solids the mesh
 * is generated at spec size, so `size` acts as a stretch ratio over the
 * spec bounds (editing size in Properties stretches the profile).
 */
export function effectiveScale(o: SceneObject): Vec3 {
  if (o.kind === 'feature' && o.feature) {
    const b = meshBounds(buildFeatureMesh(o.feature).positions);
    return [0, 1, 2].map((i) => (o.scale[i] * o.size[i]) / Math.max(1e-6, b.size[i])) as Vec3;
  }
  return o.scale;
}

export function objectMatrix(o: SceneObject): THREE.Matrix4 {
  const e = new THREE.Euler(
    THREE.MathUtils.degToRad(o.rotationDeg[0]),
    THREE.MathUtils.degToRad(o.rotationDeg[1]),
    THREE.MathUtils.degToRad(o.rotationDeg[2]),
    'XYZ',
  );
  const q = new THREE.Quaternion().setFromEuler(e);
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...o.position),
    q,
    new THREE.Vector3(...effectiveScale(o)),
  );
}
