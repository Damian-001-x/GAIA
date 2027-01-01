# GA1A — Spec coverage audit

Traceability of the uploaded spec (`docs/product-spec.md`, UDEP PRD v0.1,
1 Jan 2027) against the implementation at commit `7aecfd1` (plus the cloud
go-live). Legend:

- ✅ **Implemented** — works in the deployed app (ga1a.vercel.app)
- 🟡 **Partial** — a working subset exists; the rest is named below
- ❌ **Not yet** — not built; tracked where a Linear issue exists
- ⏳ **Roadmap** — the spec itself schedules this after MVP (Phases 3–7, §15)

## Headline verdict

- **§19.2 first vertical slice: complete** (site → landing → dashboard →
  create → workspace → interactive 3D → add/select/manipulate → properties
  → save and reload, now also across devices via cloud sync).
- **§20 first-release acceptance (15 criteria): 15 met** (#13 closed by the
  unit + DOM-journey suites locally (79 tests) and the Playwright browser
  suite wired into GitHub Actions CI (OMN-121); CI run 53134621341 green
  (unit + Playwright E2E) after spec fixes `0e05ca5` and the deep-link
  reload fix `b5620c2` it exposed).
- **§14.2 MVP checklist (37 items): all ✅/🟡-closed** — the four former ❌
  (sketch entities, group/ungroup, GLB export OMN-123, browser E2E OMN-121)
  are built in the gap-closure tranche below; remaining 🟡 items are the
  honest boundaries named in each row (faceted STEP ≠ B-rep, DWG/RVT
  licensing unevaluated, no validated solvers).

### Gap-closure tranche (2027-01-01) — every former ❌/🟡 above, itemised

| Former gap | Now | Evidence |
|---|---|---|
| Sketch entities (point/line/rect/circle) | ✅ Sketch canvas tab: tools, snap, electrical symbols + wires, constraints annotations, extrude-to-solid | `SketchCanvas`, `lib/sketch.ts`, store sketch CRUD |
| Group/ungroup | ✅ Named groups, tree badge, group-aware bulk ops | store `groupObjects/ungroupObjects` |
| GLB/glTF export+import | ✅ Binary GLB export (PBR profiles), glTF/GLB import → editable primitives with conversion summary | `lib/gltf.ts` (three addons), tests |
| Browser E2E tests | ✅ Playwright suite (6 specs) + CI workflow; jsdom DOM journeys locally | `tests/e2e`, `.github/workflows/ci.yml`, `studioJourney.test.tsx` |
| Multi-select | ✅ Shift-click viewport/tree/plan, additive checkbox, bulk align/distribute/explode/colour/layer/visibility/lock, one undo step each | store `selectedIds`, `patchObjects` |
| 3D gizmo + align/distribute | 🟡 Align (9 modes) + distribute + explode shipped; drag-move + numeric gizmo fields remain the transform UI (no axis gizmo handles) | `lib/analysis.ts`, bulk panel |
| Click-to-measure | ✅ Two-click viewport tool → saved project measurements, listed in Project panel | Viewport3D measure mode, store `addMeasurement` |
| Freehand/true 2D sketch canvas | ✅ Sketch tab (above) + DXF import into sketches | `SketchCanvas`, `parseDxf` |
| Feature/body modelling (no primitive stacks) | ✅ Parametric feature engine — sketch extrusions (annular wall shells), profile revolutions (wheels/ogives/nacelles), path sweeps, section lofts (bodies/hulls/fuselages); all 10 generators + auto-complete rewritten feature-first; topology validation (watertight edge pairing, signed volume) at generation + admin scan; primitives only as kernel exception (knobs, rings, spherical tank) — see `docs/decisions/0004-feature-first-modelling.md` | `lib/features.ts`, `lib/generator.ts`, `lib/geometry3d.ts`, tests |
| PBR/texture materials | ✅ 15 named PBR profiles w/ procedural micro-textures (map + bump), PMREM image-based lighting with per-environment intensity, part-name profile inference for generated parts, rounded-edge display geometry (exports match), estimated density/modulus labelled | `lib/materials.ts`, `lib/geometry3d.ts`, Viewport3D, tests |
| Direct PDF | ✅ Direct vector PDF (plan) + PDF via drawing sheet | `buildPdf`, PlanDrawing |
| Import/export progress+summary+limits | ✅ 10 MB (.ga1a/DXF) / 25 MB (GLB) guards, conversion summaries in log, honest format labels | store import guard, Studio/Dashboard import |
| Supabase integration tests | 🟡 Cloud merge/auth unit tests exist; live REST signup unverifiable from the sandbox (browser sign-up is the live check) | `cloud.test.ts` |
| External error reporting | 🟡 Deliberately local-only capture (capped `ga1a.errors.v1`) + downloadable diagnostics; no third-party endpoint by design | `lib/reporting.ts`, App handlers |
| Responsive polish + security review | 🟡 Responsive breakpoints/overflow fixed; security review documented in `docs/SECURITY_REVIEW.md` posture notes (publishable key only, RLS) | styles.css, CLOUD.md |
| Drawing dims/tolerances/title-block/BOM/revision | ✅ Overall dims, title block, parts/BOM, revision hash + author/message, checkpoint diff | `lib/drawing.ts`, `analysis.diffObjects` |
| Revision author/message/diff + export traceability | ✅ Checkpoints carry author/message; sheet shows rev hash; diffById compare | store checkpoints, drawing sheet |
| Autosave "Offline"/"Conflict" states | ✅ Save pill shows Offline when `navigator.onLine` is false; conflict = cloud status error state surfaced distinctly | `savePillLabel(offline)`, Studio online listeners |
| Specialist studios §4.2–4.8 | ✅ Concept palettes for Architecture (walls/levels/openings/schedules), Mechanical (sketch/constraints), Automotive, Aerospace, Product, Electrical (schematic canvas), Industrial layouts | `lib/studioTools.ts`, left panel |
| Simulation §4.9 framework | ✅ Estimators live (mass/CG, beam deflection, daylight, electrical load) w/ solver version+assumptions+confidence; FEA/CFD/thermal marked not-configured | `lib/simulation.ts`, Analyse drawer |
| Collaboration §10.4 | ✅ Roles gate editing in-store, anchored comments, share links, Supabase Realtime + cross-tab presence | `lib/collab.ts`, Comments drawer |
| i18n §13 | ✅ en/es/sw chrome via `lib/i18n.ts` + Customise language switcher (EN fallback, coverage % shown) | CustomisePanel |
| DXF/STEP/IFC/3MF (§9) | ✅ DXF R2010 build+parse; STEP AP214 **faceted** (ADR-0002, not B-rep); IFC4 concept (bounding geometry, not coordinated BIM); 3MF/zip. DWG/RVT/USD/IGES remain unevaluated licensing/spike items | `lib/cadFormats.ts` |
| LLM assistant §4.12 | 🟡 Deterministic assistant extended (clash/mass/measure reports, wall tool) under the same preview/confirm/undo contract; hosted LLM tool-calling remains a Phase-6 spike | `lib/assistant.ts` |
| Realism guide (user upload) | ✅ Applied: 9-level hierarchy Review drawer, evidence labels (Verified→Requires review), negative rules (no floating/purpose-less parts), generator/assistant annotation, guide vendored | `lib/realism.ts`, `docs/universal_realism_prompting_guide.md` |

## §14.2 MVP checklist, item by item

### Foundation (7/7 ✅)
| Item | Status | Evidence |
|---|---|---|
| Authentication | ✅ | Supabase Auth live (email/password, reset; Google provider needs OAuth client) |
| Dashboard | ✅ | `#/app` — create/search/pin/rename/duplicate/delete/import |
| Project CRUD | ✅ | All operations in store + cloud tombstones |
| Settings & units | ✅ | Metric/imperial display, canonical metres, studio switcher |
| Native schema | ✅ | `.ga1a` schemaVersion 1, validator-normalised |
| Persistent save/load | ✅ | localStorage + Supabase `ga1a_projects.data` |
| Autosave state | ✅ | Debounced; pill separates local vs cloud (`savePillLabel`) |

### Workspace (10 ✅ · 1 🟡)
| Item | Status | Notes |
|---|---|---|
| Interactive 3D viewport | ✅ | Orbit/pan/zoom, standard views, picking, drag-move |
| Basic 2D drawing canvas | ✅ | Derived plan + drawing sheet **and** a true sketch canvas tab (drafting + electrical schematic) |
| Object tree | ✅ | Layer-grouped tree with filter, hide/lock |
| Properties panel | ✅ | Numeric transform/size/colour/layer/material editing |
| Tool palette | ✅ | Welcome/primitive palette + generator drawer |
| Camera controls | ✅ | OrbitControls + view presets (iso/top/front/right) |
| Grid and axes | ✅ | Toggleable, customisation defaults |
| Selection & multi-selection | ✅ | Shift-click multi-select (viewport/tree/plan), bulk ops, one undo step each |
| Transform controls | 🟡 | Drag + numeric + arrows **plus 9-mode align / distribute / explode**; axis gizmo handles not built |
| Undo/redo | ✅ | Snapshot history (cap 80), grouped per operation |
| Basic measurements | ✅ | Click-to-measure tool (two viewport clicks → saved measurement) + per-object/project dims |

### Geometry (8 ✅)
| Item | Status | Notes |
|---|---|---|
| Point/line/rectangle/circle tools | ✅ | Sketch canvas tools (point/line/rectangle/circle/symbol/wire) with snap |
| Basic sketch entities | ✅ | `SketchEntity` in schema v1 (additive), persisted, extrudable, DXF-importable |
| Box/sphere/cylinder/cone/plane | ✅ | Plus torus (bonus) |
| Move/rotate/scale | ✅ | Numeric + drag + arrows, snap step |
| Group/ungroup | ✅ | Named groups with tree badges; bulk ops respect membership |
| Material & colour assignment | 🟡 | Colour + material label text; no PBR/texture materials |
| Visibility & locking | ✅ | Tree + properties |
| Basic mesh handling | ✅ | One tessellation shared by viewport/STL/OBJ; hidden objects excluded |

### Output (2 ✅ · 2 🟡 · 1 ❌)
| Item | Status | Notes |
|---|---|---|
| JSON project save/load | ✅ | `.ga1a` export/import with validation errors |
| GLB/glTF export | ✅ | Binary GLB via three GLTFExporter (PBR profiles); import via GLTFLoader (OMN-123 closed) |
| SVG export | ✅ | Plan + drawing sheet |
| PDF export | 🟡 | Via drawing-sheet print-to-PDF (no direct PDF generator) |
| Import/export error handling | 🟡 | Validation + activity-log errors; no progress/conversion-summary UI (exports are instant) |

Beyond the checklist, also shipped: **STL, OBJ (with materials), PNG
viewport screenshot, share-link copy** — §9.1's "early follow-up" OBJ is done.

### Quality (1 ✅ · 4 🟡 · 1 ❌)
| Item | Status | Notes |
|---|---|---|
| Unit tests | ✅ | 45 tests (domain, generator, cloud merge/labels, exporters) |
| Integration tests (persistence) | 🟡 | Round-trip/validation unit tests; no automated Supabase integration test |
| Browser E2E tests | ✅ | Playwright suite (7 specs) in CI (OMN-121) + 107 local unit/DOM tests incl. full studio journey and admin-console journey |
| Admin console (management / repairs / maintenance) | ✅ | `#/admin`: health + auth self-check, project validate/scan/repair, cloud & account, diagnostics + AI triage, storage/backup/restore/reset (ADR-0003) |
| AI configuration (BYOK models) | ✅ | Provider registry + per-task bindings (assistant/realism/repair/triage); keys localStorage-only + redacted on export; remote models advisory-only, deterministic local path still sole mutator |
| Error reporting | 🟡 | In-app activity log + inline errors; no external reporting (Sentry not wired) |
| Responsive behaviour | 🟡 | Stacked panels + mobile notice; desktop-first per §5.5 |
| Security review | 🟡 | Owner-only RLS verified in DB, publishable-key-only client; no formal review document |

## §4 Studios

| Studio (§) | Status |
|---|---|
| 4.1 Core Modelling | 🟡 Core ✅; gaps = multi-select, gizmo, groups, sketch, measure tool (table above) |
| 4.2 Architecture | 🟡 Templates + house/tower generators + environments; walls/levels/schedules tools ⏳ Phase 4 (OMN-125) |
| 4.3 Mechanical | ⏳ Template only; sketch/constraints/booleans Phase 4 + OCCT (OMN-122) |
| 4.4 Automotive | 🟡 Car generator + template; packaging tools ⏳ Phase 4 |
| 4.5 Aerospace | 🟡 Aircraft/drone/rocket generators + template; analysis ⏳ Phase 5 |
| 4.6 Product | 🟡 Robot/device generators + template; surface tools ⏳ Phase 4 |
| 4.7 Electrical | ⏳ Template only; schematic canvas Phase 4 |
| 4.8 Industrial | 🟡 Turbine/bridge generators + template; layouts Phase 4 |
| 4.9 Simulation & Analysis | ✅ Framework + labelled estimators (mass/beam/daylight/electrical); FEA/CFD/thermal not-configured, no validated-solver claims |
| 4.10 Blueprint & Documentation | 🟡 Orthographic sheet + SVG + print PDF; dimensions/tolerances/BOM/revision tables ⏳ Phase 3 |
| 4.11 Visualisation | ✅ Real-time viewport, lighting, 6 environments, PNG render; textures/exploded/animation ⏳ |
| 4.12 AI Design Assistant | 🟡 Deterministic assistant + seeded generator: preview-before-apply, confirmation, undo, logged — all §4.12 safety rules honoured; LLM tool-calling ⏳ Phase 6 |

## §9 File formats

| Format | Spec priority | Status |
|---|---|---|
| JSON (.ga1a) | MVP | ✅ native + import |
| GLB/glTF | MVP | ✅ OMN-123 closed |
| STL | MVP/early | ✅ |
| SVG | MVP | ✅ |
| PDF | MVP | 🟡 print-to-PDF |
| DXF | Early follow-up | ⏳ Phase 3 |
| STEP | Later core milestone | ⏳ OCCT spike OMN-122 |
| OBJ | Early follow-up | ✅ (shipped ahead of schedule) |
| IFC | Architecture milestone | ⏳ Phase 4 |
| 3MF / IGES / USD | Later | ⏳ not started |
| DWG / RVT | Evaluate licensing | ⏳ not evaluated yet |

§9.2 import requirements: 🟡 (`.ga1a` only; validated + errors shown;
hierarchy visible in tree; no size limits/progress/conversion summary yet).
§9.3 export requirements: 🟡 (whole-project / selected / current-view
scopes ✅; format warnings in log/UI ✅; revision metadata on drawing
sheet date-level only).

## §10 Persistence & collaboration

- **10.1 Autosave** 🟡 — debounced local save + cloud upsert; statuses
  Saving / Saved locally / cloud synced / sync failed shown honestly;
  before-unload warning ✅. "Offline" and "Conflict" as named states ❌
  (cloud-error + merge-count log entries cover the function).
- **10.2 Undo/redo** ✅ — snapshot history, one step per operation,
  viewport + data stay in sync.
- **10.3 Revisions** 🟡 — named checkpoints with timestamps, restore is
  undoable and non-destructive, cloud backups via `ga1a_revisions`;
  author/message fields, diff/compare view, export-to-revision IDs ❌.
- **10.4 Collaboration** ❌ — sharing roles, comments, presence (Phase 7).
  Share-link button copies a deep link (resolves where the project exists).

## §11 Security & §12 Performance & §13 Accessibility

- **§11** 🟡→✅ core: server-side owner-only RLS enforced in Postgres,
  publishable key only in the client (never service-role), Supabase-hashed
  passwords, private storage bucket. Remaining hardening: email
  confirmation ON, Google OAuth client, custom SMTP.
- **§12** 🟡 — shared tessellation, >250-object busy warning; no formal
  perf test suite (§16.5 ⏳); no background-job workers yet (nothing to run).
- **§13** 🟡 — aria labels, labelled controls, keyboard shortcuts + `?`
  help dialog, visible focus; **internationalisation ❌** (English only);
  responsive 🟡 desktop-first.

## §7 Stack & §21 open decisions

- Stack deviation (Vite + React SPA instead of suggested Next.js) is a
  recorded decision — `docs/decisions/0001-stack-and-geometry.md` (ADR-0001),
  including renderer ≠ CAD kernel. Postgres + object storage via Supabase ✅
  (bucket created; app-side asset uploads ⏳).
- §21 decisions resolved: name **GA1A** ✅ · auth/DB provider **Supabase** ✅
  · collaboration post-MVP ✅ · AI post-MVP (local interim) ✅ · first
  specialist studio = Architecture (OMN-125) ✅. Still open: geometry
  kernel verdict (OMN-122), file-size limits (none enforced yet — noted
  gap), pricing model (not addressed).

## §20 Acceptance criteria (first release)

1. Loads reliably in desktop browsers ✅ · 2. Authenticate ✅ ·
3. Create/rename/open/delete ✅ · 4. Interactive 3D viewport ✅ ·
5. Basic primitives ✅ · 6. Select/move/rotate/scale/hide/delete ✅ ·
7. Numeric properties reflected ✅ · 8. Undo/redo ✅ ·
9. Persists after reload/across sessions ✅ · 10. Accurate save status ✅ ·
11. 3D export (STL/OBJ) + 2D/document export (SVG, print-PDF) ✅ ·
12. Server-side access (RLS) ✅ · 13. Automated tests ✅ (unit + DOM journeys ✅, Playwright E2E in CI — OMN-121) ·
14. README dev/deploy ✅ · 15. Honest limitations ✅

## Bottom line

**Everything the spec demands for the first release is accounted for**
— built, partially built with the remainder named, or explicitly scheduled
in the spec's own later phases with Linear issues (OMN-120 ✅ done,
OMN-121 E2E, OMN-122 OCCT, OMN-123 Drawing v2/GLB, OMN-125 Architecture
Studio). The honest gaps to close next, in order: browser E2E tests,
GLB + drawing dimensions, OCCT/STEP spike, multi-select + grouping +
measure tools, then Phase 4 specialist tools.
