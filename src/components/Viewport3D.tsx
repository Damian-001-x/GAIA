import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { SceneObject, Vec3 } from '../lib/domain';
import { primitiveGeometry } from '../lib/geometry3d';
import { useGa1a, type CameraView } from '../lib/store';

type EngineState = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  meshes: Map<string, THREE.Mesh>;
  signatures: Map<string, string>;
  selectionBox: THREE.BoxHelper | null;
  grid: THREE.GridHelper;
  axes: THREE.AxesHelper;
  dragging: { id: string; plane: THREE.Plane; offset: THREE.Vector3 } | null;
  downAt: { x: number; y: number; hit: boolean } | null;
};

interface Props {
  objects: SceneObject[];
  selectedId: string | null;
  showGrid: boolean;
  showAxes: boolean;
  cameraCmd: { view: CameraView; nonce: number } | null;
}

/**
 * Interactive 3D viewport (spec §5.1/5.2): orbit/pan/zoom, click-select,
 * drag-to-move on the ground plane (snap optional), hover cursor feedback,
 * standard camera views. The model lives in the store — this component only
 * tessellates and renders it, and reports transient drag patches that become
 * a single undo step on pointer-up.
 */
export default function Viewport3D({ objects, selectedId, showGrid, showAxes, cameraCmd }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<EngineState | null>(null);

  // ---- engine lifecycle (once) -------------------------------------------
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0x0b0f16, 34, 80);

    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 300);
    camera.position.set(9, 7.5, 9);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    host.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = 'none';

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.8, 0);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 1.5;
    controls.maxDistance = 70;

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.1);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(9, 15, 7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -14; sun.shadow.camera.right = 14;
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14;
    sun.shadow.camera.far = 50;
    sun.shadow.bias = -0.0004;
    scene.add(sun);
    const rim = new THREE.DirectionalLight(0x67e8f9, 0.55);
    rim.position.set(-10, 6, -8);
    scene.add(rim);

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(30, 64),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.95, metalness: 0.05 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    ground.name = '__ground__';
    scene.add(ground);

    const grid = new THREE.GridHelper(36, 36, 0x475569, 0x273449);
    grid.position.y = 0.012;
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.55;
    scene.add(grid);

    const axes = new THREE.AxesHelper(3.2);
    axes.position.set(-5.2, 0.02, 5.2);
    scene.add(axes);

    const engine: EngineState = {
      scene, camera, controls,
      meshes: new Map<string, THREE.Mesh>(),
      signatures: new Map<string, string>(),
      selectionBox: null,
      grid, axes,
      dragging: null, downAt: null,
    };
    engineRef.current = engine;

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const hitPoint = new THREE.Vector3();

    const castAt = (ev: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const targets = [...engine.meshes.values()].filter((m) => m.visible);
      const hits = raycaster.intersectObjects(targets, false);
      return hits[0] as THREE.Intersection | undefined;
    };

    const onDown = (ev: PointerEvent) => {
      const hit = castAt(ev);
      engine.downAt = { x: ev.clientX, y: ev.clientY, hit: Boolean(hit) };
      if (!hit) return;
      const id = hit.object.userData.id as string;
      const obj = useGa1a.getState().projects
        .find((p) => p.id === useGa1a.getState().activeId)?.objects.find((o) => o.id === id);
      useGa1a.getState().select(id);
      if (!obj || obj.locked) return;
      useGa1a.getState().beginHistory();
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -obj.position[1]);
      engine.dragging = {
        id,
        plane,
        offset: hit.point.clone().sub(new THREE.Vector3(...obj.position)),
      };
      controls.enabled = false;
      renderer.domElement.setPointerCapture(ev.pointerId);
      renderer.domElement.style.cursor = 'grabbing';
    };

    const onMove = (ev: PointerEvent) => {
      if (engine.dragging) {
        const rect = renderer.domElement.getBoundingClientRect();
        pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(pointer, camera);
        if (raycaster.ray.intersectPlane(engine.dragging.plane, hitPoint)) {
          const snapOn = useGa1a.getState().snap;
          const snapV = (v: number) => (snapOn ? Math.round(v / 0.25) * 0.25 : v);
          const pos: Vec3 = [
            snapV(hitPoint.x - engine.dragging.offset.x),
            useGa1a.getState().projects.find((p) => p.id === useGa1a.getState().activeId)?.objects.find((o) => o.id === engine.dragging!.id)?.position[1] ?? 0,
            snapV(hitPoint.z - engine.dragging.offset.z),
          ];
          useGa1a.getState().patchObject(engine.dragging.id, { position: pos }, { commit: false });
        }
        return;
      }
      const hit = castAt(ev);
      renderer.domElement.style.cursor = hit ? 'grab' : '';
    };

    const onUp = (ev: PointerEvent) => {
      const wasDragging = Boolean(engine.dragging);
      if (engine.dragging) {
        const id = engine.dragging.id;
        const obj = useGa1a.getState().projects.find((p) => p.id === useGa1a.getState().activeId)?.objects.find((o) => o.id === id);
        if (obj) useGa1a.getState().logMsg(`${obj.name} moved to [${obj.position.map((n) => n.toFixed(2)).join(', ')}] m.`, 'info');
        useGa1a.getState().persist();
      }
      engine.dragging = null;
      controls.enabled = true;
      renderer.domElement.style.cursor = '';
      if (!wasDragging && engine.downAt && !engine.downAt.hit) {
        const moved = Math.hypot(ev.clientX - engine.downAt.x, ev.clientY - engine.downAt.y);
        if (moved < 5) useGa1a.getState().select(null);
      }
      engine.downAt = null;
    };

    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointermove', onMove);
    renderer.domElement.addEventListener('pointerup', onUp);

    const resize = () => {
      const w = host.clientWidth || 1;
      const h = host.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(host);

    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      controls.update();
      if (engine.selectionBox) engine.selectionBox.update();
      renderer.render(scene, camera);
    };
    loop();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointermove', onMove);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      for (const m of engine.meshes.values()) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
      engineRef.current = null;
    };
  }, []);

  // ---- sync meshes from the model -----------------------------------------
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const { scene, meshes, signatures } = engine;
    const seen = new Set<string>();

    for (const o of objects) {
      seen.add(o.id);
      const signature = `${o.kind}:${o.size.map((n) => n.toFixed(4)).join(',')}`;
      let mesh = meshes.get(o.id);
      if (!mesh || signatures.get(o.id) !== signature) {
        if (mesh) {
          scene.remove(mesh);
          mesh.geometry.dispose();
          (mesh.material as THREE.Material).dispose();
        }
        mesh = new THREE.Mesh(
          primitiveGeometry(o.kind, o.size),
          new THREE.MeshStandardMaterial({ color: new THREE.Color(o.color), roughness: 0.55, metalness: 0.18 }),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.id = o.id;
        scene.add(mesh);
        meshes.set(o.id, mesh);
        signatures.set(o.id, signature);
      }
      mesh.position.set(...o.position);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(o.rotationDeg[0]),
        THREE.MathUtils.degToRad(o.rotationDeg[1]),
        THREE.MathUtils.degToRad(o.rotationDeg[2]),
      );
      mesh.scale.set(...o.scale);
      mesh.visible = o.visible;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      mat.color.set(o.color);
      const isSelected = o.id === selectedId;
      mat.emissive.set(isSelected ? '#b45309' : '#000000');
      mat.emissiveIntensity = isSelected ? 0.45 : 0;
      mat.opacity = o.locked ? 0.72 : 1;
      mat.transparent = o.locked;
    }

    for (const [id, mesh] of [...meshes.entries()]) {
      if (!seen.has(id)) {
        scene.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        meshes.delete(id);
        signatures.delete(id);
      }
    }

    if (engine.selectionBox) {
      scene.remove(engine.selectionBox);
      engine.selectionBox.geometry.dispose();
      engine.selectionBox = null;
    }
    const selected = objects.find((o) => o.id === selectedId && o.visible);
    const selectedMesh = selectedId ? meshes.get(selectedId) : undefined;
    if (selected && selectedMesh) {
      const box = new THREE.BoxHelper(selectedMesh, 0xfbbf24);
      (box.material as THREE.LineBasicMaterial).transparent = true;
      (box.material as THREE.LineBasicMaterial).opacity = 0.95;
      scene.add(box);
      engine.selectionBox = box;
    }
    engine.grid.visible = showGrid;
    engine.axes.visible = showAxes;
  }, [objects, selectedId, showGrid, showAxes]);

  // ---- camera presets -------------------------------------------------------
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine || !cameraCmd) return;
    const { camera, controls } = engine;
    const target = new THREE.Vector3(0, 0.8, 0);
    const views: Record<CameraView, THREE.Vector3> = {
      iso: new THREE.Vector3(9, 7.5, 9),
      'persp-reset': new THREE.Vector3(9, 7.5, 9),
      top: new THREE.Vector3(0, 16, 0.001),
      front: new THREE.Vector3(0, 2.2, 13),
      right: new THREE.Vector3(13, 2.2, 0),
    };
    camera.position.copy(views[cameraCmd.view]);
    controls.target.copy(target);
    controls.update();
  }, [cameraCmd]);

  return <div ref={hostRef} className="viewport3d" role="application" aria-label="Interactive 3D viewport. Drag empty space to orbit, drag an object to move it on the ground plane, scroll to zoom." />;
}
