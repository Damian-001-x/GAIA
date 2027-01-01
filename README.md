# GA1A — Universal Design & Engineering Platform

**One connected project, multiple ways to design it, and linked outputs from concept model to technical documentation.**

GA1A is a website-first design & engineering platform (buildings, machines,
vehicles, aircraft concepts, products, plants) built from the product spec in
[`docs/product-spec.md`](docs/product-spec.md). It ships as a **modular
platform with one shared project model**: every Studio (Architecture,
Mechanical, Product, Automotive, Aerospace, Electrical, Industrial) operates
on the same objects, so a change in 3D is immediately reflected in the 2D
plan and drawing sheet.

> **Status: MVP vertical slice (Phase 0–2) — genuinely working, honestly scoped.**
> Display meshes and concept templates, not certified CAD/engineering.
> See [Known limitations](#known-limitations--honest-boundaries).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173  (dashboard → create project → studio)
npm test           # unit tests (domain, units, assistant, generator, completion)
npm run build      # production build to dist/ (Vercel-ready, see vercel.json)
```

No environment variables are required for local use. Projects autosave to the
browser's local storage and the UI labels that honestly (“Saved locally”) —
it never claims a cloud save that didn't happen.

## What's genuinely functional

| Area | Implementation |
|---|---|
| Dashboard | Create / open / rename / duplicate / pin / delete / import projects; search; live plan thumbnails; recent-activity log |
| Templates | Blank canvas + concept templates for all 8 Studios (house, machine part, vehicle, aircraft, product, electrical panel, facility…) |
| 3D viewport | Three.js orbit/pan/zoom, click-select, **drag-to-move on the ground plane** (0.25 m snap toggle), hover affordances, shadows, grid/axes toggles, Iso/Top/Front/Right camera presets |
| 2D plan | Live top-view projection of the same model; click a footprint to select |
| Drawing sheet | Top/Front/Right orthographic SVG regenerated from the model + print-to-PDF via the browser |
| Editing | Full property panel: name, position/rotation/scale, coherent dimensions per kind, colour (+ swatches), material label, layer, visibility, lock; tree with filter, visibility/lock/duplicate/delete |
| History | Snapshot undo/redo (drag = one step), named checkpoints with undoable restore |
| Persistence | Debounced autosave to local storage with Saving/Saved/Error status; `.ga1a` native-file import/export |
| Exports | **Native `.ga1a` JSON**, **STL mesh** (whole project or selected object), **plan SVG**, **drawing-sheet SVG** |
| Assistant | Deterministic local commands (“add a red box”, “add a house”, “move it 2m left”) — **preview-before-apply**, undoable, never silently overwrites |
| Design Generator | **Generate complete models** (house, tower, car, aircraft, drone, rocket, wind turbine, bridge, boat, robot arm) from seed + palette + parameters — preview every part, place beside/replace, regenerate variants. **Auto-complete** the selected object (as vehicle/building/aircraft/tower/device) or the whole scene (ground, plinth, roof, wheels, wing detection with stated reasons) |
| Real-world environments | Studio / Outdoor day / City / Desert / Snowfield / Night — sky, fog, lighting, ground and seeded context (trees, city blocks + roads + lamps, dunes, pines, stars/moon). Visualisation only: never exported as model geometry |
| Full customisation | Theme (dark/light), accent colour, density, drag-snap increment, shadows/grid/axes defaults, panel visibility, environment + presence, new-object colour/layer defaults — **stored in the .ga1a project file** |
| Units | Canonical metres internally; metric or feet/inches display (explicit conversion, tested) |
| Keyboard | Ctrl+Z/Y, Ctrl+S, Ctrl+D, Del, Esc, arrow-keys nudge (Shift = 1 m) |

Primitives: box, sphere, cylinder, cone, plane/slab, torus.

## Studios

Core Modelling is fully available. The other seven studios currently provide
their concept templates, accent identity and shared tooling; specialist tools
(e.g. wall/opening modelling, sketch constraints, schematics) are roadmap
phases — see [`docs/ROADMAP.md`](docs/ROADMAP.md) and the Linear project
**GA1A** (team `OMN`). Nothing in GA1A claims code compliance, airworthiness,
or manufacture-readiness.

## Cloud sync (Supabase) — ready, one step from you

The data layer is prepared but **not yet provisioned** (creating it needs a
database password chosen by the project owner — GA1A does not invent
credentials):

1. In Supabase (org *Damian's Org*), create a project named **`ga1a`**
   (region suggestion: `eu-west-1`, closest active region you already use).
2. Apply [`supabase/migrations/20270101000000_ga1a_core.sql`](supabase/migrations/20270101000000_ga1a_core.sql)
   — `ga1a_projects` + `ga1a_revisions` tables storing the versioned `.ga1a`
   JSON, owner-only RLS, private `ga1a-assets` storage bucket.
3. Copy `.env.example` → `.env.local`, set `VITE_SUPABASE_URL` +
   `VITE_SUPABASE_ANON_KEY` (Project Settings → API). **Never** the
   service-role key in a `VITE_` variable.
4. Redeploy. Auth + sync land in Phase 1 (Linear issue tracks this).

Until then the app is fully functional in local-browser mode.

## Deploy (Vercel)

```bash
npm run build   # or import this repo in Vercel: Framework = Vite, root as-is
```

`vercel.json` already sets framework/build/output. SPA routing uses the URL
hash (`#/studio/<id>`), so no rewrite rules are needed. Heavy geometry/simulation
work must **not** run in Vercel functions — the roadmap puts that in a
dedicated geometry worker (spec §7.2).

## Architecture in 30 seconds

```
src/lib/domain.ts      framework-free project model, templates, units, validation
src/lib/store.ts       Zustand store: projects, undo/redo, checkpoints, autosave
src/lib/geometry3d.ts  the ONE place primitives become display meshes (viewport + STL)
src/lib/exporters.ts   .ga1a JSON · STL · plan SVG · drawing-sheet SVG
src/lib/assistant.ts   previewable natural-language operations
src/lib/generator.ts   seeded complete-model generation + explainable auto-completion
src/components/        Viewport3D (Three.js), Studio, Dashboard, PlanDrawing
docs/ARCHITECTURE.md   data model, operation map, service boundaries
docs/decisions/        ADRs (stack, geometry kernel strategy, persistence)
```

Three.js is the **renderer**, not a CAD kernel. The precise-geometry path
(OCCT evaluation, STEP) is an explicit, researched next milestone — see
`docs/decisions/0001-stack-and-geometry.md`.

## Known limitations — honest boundaries

- **No B-rep/STEP yet.** Geometry is renderer tessellation; there are no
  fillets, constraints, booleans, or sketch solver. STL is the mesh export.
- **Local persistence only** until the Supabase step above is done; no accounts,
  sharing, or multiplayer in this build.
- **Drawings are concept-grade**: orthographic projections without dimension
  lines/tolerances yet (roadmap Phase 3). Footprints in the plan ignore
  shape rotation (documented in the UI).
- **Assistant is rule-based** (deterministic), not an LLM: predictable, limited,
  and always previewed. The Generator is procedural (seeded); an LLM-driven
  generator would still go through the same preview/apply contract.
- **Environments are context, not model data**: trees/city blocks/stars render
  in the viewport only and never appear in STL/SVG/.ga1a exports.
- Desktop-first precision workflow; small screens get a compatibility notice
  and stacked panels rather than a pretend touch-CAD.

## Tests

```bash
npm test   # 14 unit tests: units, primitive coercion, templates, .ga1a round-trip + validation, assistant parser
```
