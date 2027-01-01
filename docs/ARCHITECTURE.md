# GA1A Architecture

Companion to the product spec (`docs/product-spec.md`, §7–8, §18).

## Layers

| Layer | Where | Responsibility |
|---|---|---|
| Domain model | `src/lib/domain.ts` | Project/scene-object types, templates, unit conversion, validation. No React, no Three.js. |
| Operations/store | `src/lib/store.ts` | All mutations go through typed store actions (see operation map). Undo snapshots, checkpoints, debounced autosave. |
| Tessellation | `src/lib/geometry3d.ts` | The single mapping from primitive kind+size → display mesh. Shared by viewport **and** STL export, so export ≡ view. |
| Feature solids | `src/lib/features.ts` | Parametric modelling engine (extrude/revolution/sweep/loft + profile generators + topology validation). All generator output is feature-based; `geometry3d.objectGeometry()` tessellates specs identically for view and STL/OBJ/GLB export (ADR-0004). |
| Renderer | `src/components/Viewport3D.tsx` | Three.js scene, camera, picking, drag-move. Reads the model; never owns it. |
| Drawing/export | `src/components/PlanDrawing.tsx`, `src/lib/exporters.ts` | Projections + `.ga1a`/STL/SVG generation from the live model. |
| Assistant | `src/lib/assistant.ts` | Text → inspectable `Proposal` → existing store operations. Confirm-before-apply. |
| Persistence (now) | localStorage `ga1a.projects.v1` | Debounced; UI status is `Saving → Saved (local)` only after write succeeds. |
| Persistence (next) | Supabase `ga1a_projects.data` (jsonb) | Migration ready: `supabase/migrations/20270101000000_ga1a_core.sql`. Owner RLS. Auth first. |

## Operation map (spec §18 → store)

`project.create` → `createNewProject` · `project.open` → `openProject` ·
`project.save` → `persist` (debounced) · `project.revision.create` →
`addCheckpoint` · `scene.object.create` → `addObject` / `applyProposal` ·
`scene.object.updateTransform` / `updateProperties` → `patchObject` ·
`scene.object.delete` → `deleteObject` · `scene.object.setVisibility` →
`patchObject({visible})` · `export.create` → `src/lib/exporters.ts` ·
`drawing.view.generate` → `buildDrawingSheetSvg` (regenerated per render) ·
`scene.generate` → `generateModel` (src/lib/generator.ts, seeded) ·
`scene.autocomplete` → `completeSelectedAs` / `planSceneCompletion` (explainable rules) ·
`project.customise` → `patchCustomisation` (stored on the project).

Every mutating op: validates inputs (finite numbers, coherent sizes, lock
state), pushes an undo snapshot *before* changing (drag/typing transactions
snapshot once, on focus/pointer-down), and writes through the debounced
autosave. Failures surface in the console/log panel — never silent.

## Native project format `.ga1a` (schemaVersion 1)

JSON document; canonical units **metres**; rotations in **degrees** (XYZ).

```jsonc
{
  "schemaVersion": 1,
  "id": "prj-…", "name": "Harbour workshop concept",
  "studio": "core", "units": "metric",
  "createdAt": "2027-01-01T…Z", "updatedAt": "2027-01-01T…Z",
  "objects": [{
    "id": "obj-…", "name": "Box 123", "kind": "box/.sphere/cylinder/cone/plane/torus",
    "layer": "Layer 1", "color": "#38bdf8", "material": "Concept material — unassigned",
    "visible": true, "locked": false,
    "position": [0, 0.5, 0], "rotationDeg": [0,0,0], "scale": [1,1,1],
    "size": [1.6, 1, 1.2]
  }],
  "checkpoints": [{ "id": "chk-…", "label": "…", "at": "…", "objects": [ … ] }],
  "environment": "studio",            // additive v1 field: visualisation only
  "customisation": {                  // additive v1 field: travels with the file
    "theme": "dark", "accent": "#22d3ee", "density": "comfortable",
    "snapStep": 0.25, "shadows": true, "showGrid": true, "showAxes": true,
    "envIntensity": 0.7, "defaultColor": "#38bdf8", "defaultLayer": "Layer 1"
  }
}
```

`environment`/`customisation` are additive optional v1 fields: older files
without them validate and receive defaults via `getCustomisation()`.

`size` semantics are per-kind (documented on `SceneObject` in `domain.ts`)
and kept coherent by `normalizeSize` (spheres stay spherical, cylinder/cone
diameter is uniform, etc.). Import runs `validateProject` and rejects
anything malformed with per-field errors; imported files are treated as
untrusted data (type/size checks happen in the file-picker accept filter +
JSON schema validation).

## Service boundaries (future extraction, spec §7.3)

Today: one static web app. Planned extractions when justified — **not** before:
geometry service (OCCT tessellation/STEP, worker), drawing service
(DXF/PDF server-side), job service (large imports/exports), collaboration
(presence/comments) behind Supabase. Vercel hosts the website and light APIs
only; CPU-heavy geometry must live on dedicated compute.

## Performance notes

- Meshes are rebuilt only when kind/size changes (signature-keyed cache);
  transforms/colours update in place.
- Dragging patches the model transiently and renders from the same store —
  no geometry rebuild per move.
- Scenes >250 objects show a complexity pill. LOD/workers are Phase 3+.
