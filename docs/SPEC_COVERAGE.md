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
- **§20 first-release acceptance (15 criteria): 14 met, 1 partial** (#13 —
  unit tests exist for core journeys; browser E2E is OMN-121).
- **§14.2 MVP checklist (37 items): 21 ✅ · 12 🟡 · 4 ❌** — the four ❌ are
  sketch entities, group/ungroup, GLB export (OMN-123), and browser E2E
  tests (OMN-121). Everything beyond MVP (specialist-studio tooling §4.2–4.8
  beyond templates/generators, simulation §4.9, collaboration §10.4,
  STEP/IFC/DXF, LLM assistant) is scheduled by the spec's own roadmap
  (§15 Phases 3–7) and tracked in Linear — accounted for, not built yet.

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

### Workspace (7 ✅ · 4 🟡)
| Item | Status | Notes |
|---|---|---|
| Interactive 3D viewport | ✅ | Orbit/pan/zoom, standard views, picking, drag-move |
| Basic 2D drawing canvas | 🟡 | Derived plan + drawing-sheet views (clickable, print); **no freehand sketch canvas** |
| Object tree | ✅ | Layer-grouped tree with filter, hide/lock |
| Properties panel | ✅ | Numeric transform/size/colour/layer/material editing |
| Tool palette | ✅ | Welcome/primitive palette + generator drawer |
| Camera controls | ✅ | OrbitControls + view presets (iso/top/front/right) |
| Grid and axes | ✅ | Toggleable, customisation defaults |
| Selection & multi-selection | 🟡 | **Single-select only** (no multi-select) |
| Transform controls | 🟡 | Drag + numeric fields + arrow-key nudge; **no 3D gizmo handles, no align/distribute** |
| Undo/redo | ✅ | Snapshot history (cap 80), grouped per operation |
| Basic measurements | 🟡 | Dimensions/volume shown per object & project; **no click-to-measure tool** |

### Geometry (4 ✅ · 2 🟡 · 2 ❌)
| Item | Status | Notes |
|---|---|---|
| Point/line/rectangle/circle tools | 🟡 | Plane primitive + derived plan; no sketch-entity tools |
| Basic sketch entities | ❌ | Arrives with Mechanical studio (Phase 4) |
| Box/sphere/cylinder/cone/plane | ✅ | Plus torus (bonus) |
| Move/rotate/scale | ✅ | Numeric + drag + arrows, snap step |
| Group/ungroup | ❌ | Layers exist; no group objects yet |
| Material & colour assignment | 🟡 | Colour + material label text; no PBR/texture materials |
| Visibility & locking | ✅ | Tree + properties |
| Basic mesh handling | ✅ | One tessellation shared by viewport/STL/OBJ; hidden objects excluded |

### Output (2 ✅ · 2 🟡 · 1 ❌)
| Item | Status | Notes |
|---|---|---|
| JSON project save/load | ✅ | `.ga1a` export/import with validation errors |
| GLB/glTF export | ❌ | OMN-123 (Drawing v2 + GLB) |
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
| Browser E2E tests | ❌ | OMN-121 (no browser binary in sandbox yet) |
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
| 4.9 Simulation & Analysis | ❌ Not built — spec: framework for later phases (Phase 5); no solver claims made |
| 4.10 Blueprint & Documentation | 🟡 Orthographic sheet + SVG + print PDF; dimensions/tolerances/BOM/revision tables ⏳ Phase 3 |
| 4.11 Visualisation | ✅ Real-time viewport, lighting, 6 environments, PNG render; textures/exploded/animation ⏳ |
| 4.12 AI Design Assistant | 🟡 Deterministic assistant + seeded generator: preview-before-apply, confirmation, undo, logged — all §4.12 safety rules honoured; LLM tool-calling ⏳ Phase 6 |

## §9 File formats

| Format | Spec priority | Status |
|---|---|---|
| JSON (.ga1a) | MVP | ✅ native + import |
| GLB/glTF | MVP | ❌ OMN-123 |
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
12. Server-side access (RLS) ✅ · 13. Automated tests 🟡 (unit ✅, E2E ❌ OMN-121) ·
14. README dev/deploy ✅ · 15. Honest limitations ✅

## Bottom line

**Everything the spec demands for the first release is accounted for**
— built, partially built with the remainder named, or explicitly scheduled
in the spec's own later phases with Linear issues (OMN-120 ✅ done,
OMN-121 E2E, OMN-122 OCCT, OMN-123 Drawing v2/GLB, OMN-125 Architecture
Studio). The honest gaps to close next, in order: browser E2E tests,
GLB + drawing dimensions, OCCT/STEP spike, multi-select + grouping +
measure tools, then Phase 4 specialist tools.
