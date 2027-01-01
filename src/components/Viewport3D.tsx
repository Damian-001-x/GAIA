import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { EnvId, SceneObject, Vec3 } from '../lib/domain';
import { dimensions, environmentById } from '../lib/domain';
import { createRng } from '../lib/generator';
import { primitiveGeometry } from '../lib/geometry3d';
import { useGa1a, type CameraView } from '../lib/store';
import { downloadFile } from '../lib/exporters';

type EngineState = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  meshes: Map<string, THREE.Mesh>;
  signatures: Map<string, string>;
  selectionBox: THREE.BoxHelper | null;
  grid: THREE.GridHelper;
  axes: THREE.AxesHelper;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  ground: THREE.Mesh;
  envGroup: THREE.Group | null;
  dragging: { id: string; plane: THREE.Plane; offset: THREE.Vector3 } | null;
  downAt: { x: number; y: number; hit: boolean } | null;
};

interface Props {
  objects: SceneObject[];
  selectedId: string | null;
  showGrid: boolean;
  showAxes: boolean;
  cameraCmd: { view: CameraView; nonce: number } | null;
  environment: EnvId;
  envIntensity: number;
  shadows: boolean;
  snapStep: number;
  /** Increment to capture a PNG of the current view. */
  screenshotNonce?: number;
  projectName?: string;
}

/**
 * Interactive 3D viewport (spec §5.1/5.2): orbit/pan/zoom, click-select,
 * drag-to-move on the ground plane (snap optional), hover cursor feedback,
 * standard camera views. The model lives in the store — this component only
 * tessellates and renders it, and reports transient drag patches that become
 * a single undo step on pointer-up.
 */
export default function Viewport3D({ objects, selectedId, showGrid, showAxes, cameraCmd, environment, envIntensity, shadows, snapStep, screenshotNonce = 0, projectName = 'ga1a' }: Props) {
  const snapStepRef = useRef(snapStep);
  snapStepRef.current = snapStep;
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

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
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
      renderer, scene, camera, controls, sun, hemi, ground, envGroup: null,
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
          const step = snapStepRef.current || 0.25;
          const snapV = (v: number) => (snapOn ? Math.round(v / step) * step : v);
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
      if (engine.envGroup) {
        engine.envGroup.traverse((n) => {
          const mesh = n as THREE.Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
          const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose()); else mat?.dispose();
        });
        scene.remove(engine.envGroup);
      }
      for (const m of engine.meshes.values()) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
      renderer.dispose();
      renderer.domElement.remove();
      engineRef.current = null;
    };
  }, []);

  // ---- PNG screenshot on demand -------------------------------------------
  useEffect(() => {
    if (!screenshotNonce) return;
    const engine = engineRef.current;
    if (!engine) return;
    engine.controls.update();
    engine.renderer.render(engine.scene, engine.camera);
    engine.renderer.domElement.toBlob((blob) => {
      if (!blob) { useGa1a.getState().logMsg('PNG screenshot failed in this browser.', 'error'); return; }
      const filename = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ga1a'}-view.png`;
      downloadFile(filename, blob, 'image/png');
      useGa1a.getState().logMsg('Exported PNG screenshot of the 3D view.', 'success');
    }, 'image/png');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenshotNonce]);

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

  const envRadiusKey = Math.round(
    objects.reduce((acc, o) => {
      const d = dimensions(o);
      return Math.max(acc, Math.hypot(o.position[0], o.position[2]) + Math.max(d[0], d[2]) / 2);
    }, 6),
  );

  // ---- real-world environment context (visualisation only) ----------------
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const { scene, sun, hemi, ground } = engine;
    const meta = environmentById(environment);

    // sky gradient (studio keeps the CSS backdrop)
    if (environment === 'studio') {
      scene.background = null;
    } else {
      const key = `sky-${environment}`;
      let tex = (scene.background as THREE.Texture | null)?.userData?.key === key
        ? (scene.background as THREE.Texture)
        : null;
      if (!tex) {
        const cv = document.createElement('canvas');
        cv.width = 4; cv.height = 256;
        const g = cv.getContext('2d')!;
        const grad = g.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, meta.skyTop);
        grad.addColorStop(1, meta.skyBottom);
        g.fillStyle = grad;
        g.fillRect(0, 0, 4, 256);
        tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.userData.key = key;
      }
      scene.background = tex;
    }
    if (scene.fog) scene.fog.color.set(meta.fog);
    sun.color.set(meta.sunColor);
    sun.intensity = meta.sunIntensity;
    sun.castShadow = shadows;
    hemi.intensity = meta.hemiIntensity;
    (ground.material as THREE.MeshStandardMaterial).color.set(meta.ground);
    const gs = environment === 'studio' ? 1 : 2.4;
    ground.scale.set(gs, gs, 1);

    // rebuild context
    if (engine.envGroup) {
      engine.envGroup.traverse((n) => {
        const mesh = n as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose()); else mat?.dispose();
      });
      scene.remove(engine.envGroup);
      engine.envGroup = null;
    }
    if (environment === 'studio' || envIntensity <= 0.02) return;

    const group = new THREE.Group();
    group.name = `__env_${environment}__`;
    const radius = objects.reduce((acc, o) => {
      const d = dimensions(o);
      return Math.max(acc, Math.hypot(o.position[0], o.position[2]) + Math.max(d[0], d[2]) / 2);
    }, 6);
    const rng = createRng(`env:${environment}:${Math.round(radius)}`);
    const f = 0.25 + envIntensity * 1.35; // context density from customisation
    const mat = (color: string, rough = 0.9, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
      new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: rough, metalness: 0.02, ...extra });
    const ringPos = (extra: number) => {
      const a = rng() * Math.PI * 2;
      const dist = radius + extra + rng() * 20;
      return { x: Math.cos(a) * dist, z: Math.sin(a) * dist };
    };
    const addMesh = (geo: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, cast = true) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.castShadow = cast;
      group.add(m);
      return m;
    };
    const tree = (x: number, z: number, s: number, snowG = false) => {
      const trunkH = 1.1 * s;
      addMesh(new THREE.CylinderGeometry(0.09 * s, 0.13 * s, trunkH, 7), mat('#6b4423'), x, trunkH / 2, z);
      if (snowG) {
        for (let i = 0; i < 3; i += 1) {
          addMesh(new THREE.ConeGeometry((1.05 - i * 0.26) * s, 1.15 * s, 9), mat(i === 2 ? '#5b7d63' : '#24513a'), x, trunkH + 0.55 * s + i * 0.72 * s, z);
        }
      } else {
        const fol = mat(rng() > 0.5 ? '#2f7a33' : '#3c8a3a');
        const a = addMesh(new THREE.SphereGeometry(0.85 * s, 10, 8), fol, x, trunkH + 0.85 * s, z);
        a.scale.y = 1.15;
        const b = addMesh(new THREE.SphereGeometry(0.55 * s, 10, 8), fol, x + 0.4 * s, trunkH + 0.45 * s, z + 0.25 * s);
        b.scale.y = 1.1;
      }
    };
    const lamp = (x: number, z: number) => {
      addMesh(new THREE.CylinderGeometry(0.05, 0.07, 2.4, 6), mat('#2b3442', 0.6), x, 1.2, z, false);
      addMesh(new THREE.SphereGeometry(0.14, 10, 8),
        new THREE.MeshStandardMaterial({ color: new THREE.Color('#ffd27a'), emissive: new THREE.Color('#ffbe55'), emissiveIntensity: 2.2 }),
        x, 2.5, z, false);
    };

    if (environment === 'outdoor') {
      const n = Math.round(16 * f);
      for (let i = 0; i < n; i += 1) { const p = ringPos(3.5); tree(p.x, p.z, 0.8 + rng() * 1.1); }
      for (let i = 0; i < Math.round(6 * f); i += 1) {
        const p = ringPos(2.5);
        const rock = addMesh(new THREE.SphereGeometry(0.4 + rng() * 0.7, 8, 6), mat('#8a8f96'), p.x, 0.15, p.z);
        rock.scale.y = 0.55;
      }
      for (let i = 0; i < Math.round(5 * f); i += 1) {
        const cx = (rng() - 0.5) * 90, cz = (rng() - 0.5) * 90, cy = 15 + rng() * 7;
        const cloudMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), transparent: true, opacity: 0.82 });
        for (let j = 0; j < 4; j += 1) {
          const puff = addMesh(new THREE.SphereGeometry(1.6 + rng() * 1.6, 10, 8), cloudMat, cx + (rng() - 0.5) * 4, cy + (rng() - 0.5), cz + (rng() - 0.5) * 3, false);
          puff.scale.y = 0.45;
        }
      }
    } else if (environment === 'city' || environment === 'night') {
      const night = environment === 'night';
      const n = Math.round(14 * f);
      const cols = night ? ['#101827', '#131e30', '#0d1526'] : ['#8fa3b8', '#a7b6c4', '#7e93a8', '#b9c4ce'];
      for (let i = 0; i < n; i += 1) {
        const p = ringPos(9);
        const h = 3 + rng() * (night ? 13 : 11);
        addMesh(new THREE.BoxGeometry(3 + rng() * 3.5, h, 3 + rng() * 3.5), mat(cols[Math.floor(rng() * cols.length)]), p.x, h / 2, p.z);
      }
      // roads through the scene centre
      const roadMat = mat('#22262d', 1);
      const r1 = addMesh(new THREE.PlaneGeometry(180, 7), roadMat, 0, 0.02, 0, false);
      r1.rotation.x = -Math.PI / 2; r1.receiveShadow = true;
      const r2 = addMesh(new THREE.PlaneGeometry(180, 7), roadMat, 0, 0.021, 0, false);
      r2.rotation.x = -Math.PI / 2; r2.rotation.z = Math.PI / 2; r2.receiveShadow = true;
      const dashMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8e4d8') });
      for (let x = -80; x <= 80; x += 4) {
        if (Math.abs(x) < radius + 2) continue;
        const d1 = addMesh(new THREE.BoxGeometry(1.8, 0.02, 0.18), dashMat, x, 0.035, 0, false);
        const d2 = addMesh(new THREE.BoxGeometry(0.18, 0.02, 1.8), dashMat, 0, 0.035, x, false);
        void d1; void d2;
      }
      for (let i = 0; i < Math.round(8 * f); i += 1) {
        const side = i % 2 === 0 ? 1 : -1;
        const along = (Math.floor(i / 2) + 1) * (radius + 5 + rng() * 9) * side;
        lamp(along, 4.1); lamp(4.1, along * 0.9);
      }
      if (night) {
        const starGeo = new THREE.BufferGeometry();
        const pts: number[] = [];
        for (let i = 0; i < 420; i += 1) {
          const a = rng() * Math.PI * 2, e = Math.acos(rng() * 0.95);
          pts.push(Math.cos(a) * Math.sin(e) * 110, Math.cos(e) * 110 + 4, Math.sin(a) * Math.sin(e) * 110);
        }
        starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: new THREE.Color('#dbeafe'), size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.9 }));
        group.add(stars);
        const moon = addMesh(new THREE.SphereGeometry(2.2, 20, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e8eefc') }), -32, 26, -46, false);
        void moon;
      }
    } else if (environment === 'desert') {
      const n = Math.round(9 * f);
      for (let i = 0; i < n; i += 1) {
        const p = ringPos(13);
        const dune = addMesh(new THREE.ConeGeometry(7 + rng() * 9, 2 + rng() * 3, 12), mat(rng() > 0.5 ? '#e3c188' : '#d3ab68'), p.x, 0.4, p.z, false);
        dune.scale.y = 0.5;
      }
      for (let i = 0; i < Math.round(6 * f); i += 1) {
        const p = ringPos(3);
        const rock = addMesh(new THREE.DodecahedronGeometry(0.35 + rng() * 0.6), mat('#9a6b44'), p.x, 0.2, p.z);
        rock.rotation.set(rng(), rng() * 3, rng());
      }
      for (let i = 0; i < Math.round(4 * f); i += 1) {
        const p = ringPos(5);
        addMesh(new THREE.CylinderGeometry(0.22, 0.26, 1.7, 8), mat('#2f7a44'), p.x, 0.85, p.z);
        addMesh(new THREE.CylinderGeometry(0.11, 0.11, 0.7, 7), mat('#2f7a44'), p.x + 0.42, 1.0, p.z, false)
          .rotation.z = Math.PI / 2.4;
      }
    } else if (environment === 'snow') {
      const n = Math.round(15 * f);
      for (let i = 0; i < n; i += 1) { const p = ringPos(4); tree(p.x, p.z, 0.9 + rng() * 1.1, true); }
      for (let i = 0; i < Math.round(7 * f); i += 1) {
        const p = ringPos(2.5);
        const mound = addMesh(new THREE.SphereGeometry(1 + rng() * 1.8, 10, 8), mat('#f2f6fa'), p.x, 0, p.z, false);
        mound.scale.y = 0.3;
      }
    }
    scene.add(group);
    engine.envGroup = group;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment, envIntensity, shadows, envRadiusKey]);


  return <div ref={hostRef} className="viewport3d" role="application" aria-label="Interactive 3D viewport. Drag empty space to orbit, drag an object to move it on the ground plane, scroll to zoom." />;
}
