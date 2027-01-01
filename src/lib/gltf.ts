import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Ga1aProject, PrimitiveKind, SceneObject } from './domain';
import { dimensions, makeObject } from './domain';
import { effectiveScale, objectGeometry } from './geometry3d';
import { profileForObject } from './materials';
import { annotateObjects } from './realism';

/**
 * glTF/GLB interchange (spec §9.1 MVP): binary GLB export from the same
 * tessellation + PBR profiles the viewport renders, and GLB/glTF import
 * decomposed into editable GA1A primitives (bounding-box sized, named,
 * coloured from the source material). Import reports what it could not
 * carry (skins, morphs, textures, animations are summarised, §9.2).
 */

export async function buildGlb(project: Ga1aProject, objects: SceneObject[]): Promise<Blob> {
  const scene = new THREE.Scene();
  scene.name = project.name;
  for (const o of objects.filter((x) => x.visible)) {
    const prof = profileForObject(o);
    const mat = new THREE.MeshStandardMaterial({
      name: `mat_${o.materialProfile ?? prof.id}`,
      color: new THREE.Color(o.color),
      roughness: prof.roughness,
      metalness: prof.metalness,
      transparent: prof.transparent,
      opacity: prof.opacity,
    });
    const mesh = new THREE.Mesh(objectGeometry(o), mat);
    mesh.name = o.name;
    mesh.position.set(...o.position);
    mesh.rotation.set(
      THREE.MathUtils.degToRad(o.rotationDeg[0]),
      THREE.MathUtils.degToRad(o.rotationDeg[1]),
      THREE.MathUtils.degToRad(o.rotationDeg[2]),
    );
    mesh.scale.set(...effectiveScale(o));
    scene.add(mesh);
  }
  const exporter = new GLTFExporter();
  const result = await exporter.parseAsync(scene, { binary: true, trs: true });
  const buf = result as ArrayBuffer;
  return new Blob([buf], { type: 'model/gltf-binary' });
}

export const GLB_MAX_BYTES = 25 * 1024 * 1024;

export interface GlbImport { objects: SceneObject[]; summary: string[] }

const KIND_BY_GEOMETRY: [RegExp, PrimitiveKind][] = [
  [/sphere/i, 'sphere'], [/cylinder/i, 'cylinder'], [/cone/i, 'cone'], [/torus/i, 'torus'],
];

function kindFor(mesh: THREE.Mesh): PrimitiveKind {
  const type = (mesh.geometry as THREE.BufferGeometry)?.type ?? '';
  for (const [re, k] of KIND_BY_GEOMETRY) if (re.test(type)) return k;
  return 'box';
}

export async function parseGlb(data: ArrayBuffer | string, sourceName = 'import.glb'): Promise<GlbImport> {
  const loader = new GLTFLoader();
  const gltf = await loader.parseAsync(data as ArrayBuffer, '');
  const objects: SceneObject[] = [];
  const skipped: string[] = [];
  const worldPos = new THREE.Vector3();
  const worldQuat = new THREE.Quaternion();
  const worldScale = new THREE.Vector3();
  const euler = new THREE.Euler();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) {
      if ((node as THREE.Light)?.isLight) skipped.push(`light "${node.name || 'unnamed'}"`);
      return;
    }
    const geo = mesh.geometry as THREE.BufferGeometry;
    geo.computeBoundingBox();
    const bb = geo.boundingBox;
    if (!bb) { skipped.push(`mesh "${mesh.name || 'unnamed'}" (no bounds)`); return; }
    const size = new THREE.Vector3();
    bb.getSize(size);
    mesh.matrixWorld.decompose(worldPos, worldQuat, worldScale);
    euler.setFromQuaternion(worldQuat, 'XYZ');
    const sx = Math.max(0.01, size.x * Math.abs(worldScale.x));
    const sy = Math.max(0.01, size.y * Math.abs(worldScale.y));
    const sz = Math.max(0.01, size.z * Math.abs(worldScale.z));
    const kind = kindFor(mesh);
    const mat = mesh.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[] | undefined;
    const firstMat = Array.isArray(mat) ? mat[0] : mat;
    const color = firstMat?.color ? `#${firstMat.color.getHexString()}` : '#94a3b8';
    const materialLabel = firstMat?.name ? `Imported glTF: ${firstMat.name}` : 'Imported glTF (material data not carried)';
    if (Array.isArray(mat) && mat.length > 1) skipped.push(`multi-material mesh "${mesh.name}" approximated to one colour`);
    objects.push(makeObject(kind, {
      name: mesh.name || `${sourceName} mesh ${objects.length + 1}`,
      color,
      material: materialLabel,
      layer: 'Imported glTF',
      position: [worldPos.x, worldPos.y, worldPos.z],
      rotationDeg: [THREE.MathUtils.radToDeg(euler.x), THREE.MathUtils.radToDeg(euler.y), THREE.MathUtils.radToDeg(euler.z)],
      scale: [1, 1, 1],
      size: [sx, sy, sz],
      role: 'imported',
      confidence: 'estimated',
      notes: 'Imported from glTF bounding geometry — internal mesh detail summarised into one primitive.',
    }));
  });
  const summary = [
    `glTF import: ${objects.length} editable primitive(s) created from ${sourceName}.`,
    ...(gltf.animations?.length ? [`Animations: ${gltf.animations.length} clip(s) present in source — not carried into GA1A (static concept model).`] : []),
    ...(skipped.length ? [`Skipped/approximated: ${skipped.slice(0, 6).join('; ')}${skipped.length > 6 ? ` (+${skipped.length - 6} more)` : ''}.`] : []),
    'Textures, skins and morph targets are not carried; colours come from material base colour.',
  ];
  return { objects: annotateObjects(objects), summary };
}

/** Bounding dimensions helper (used for import summaries/tests). */
export function glbObjectSpan(objects: SceneObject[]): [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (const o of objects) { const d = dimensions(o); x = Math.max(x, d[0]); y = Math.max(y, d[1]); z = Math.max(z, d[2]); }
  return [x, y, z];
}
