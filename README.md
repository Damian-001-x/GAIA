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
it never claims a cloud save that didn't happen (local and cloud states are labelled separately).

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

## Cloud storage & login (Supabase) — built, backend provisioning pending a free slot

Accounts and cloud sync are **implemented in the app** (`src/lib/cloud.ts`):
email/password + Google sign-in, password reset, per-account project sync
(last-write-wins merge by `updatedAt`, tombstoned deletes, checkpoint
backups in `ga1a_revisions`), and a branded landing + loading experience.
Provisioning is blocked on two owner-side items: Supabase's free-plan limit
(2 active projects per member — the org's slots are taken by unrelated
projects) and the fact that restoring a paused project is a
dashboard-only action (the Management API returns 403 for it). The agreed
path is to restore the inactive **X-01** project in the Supabase dashboard
and use it as GA1A's backend. To switch it on:

1. Free a slot: restore the inactive **X-01** project in the dashboard
   (Projects → X-01 → Restore), or pause/delete another free project — then
   a project named **`ga1a`** in `eu-west-1` can be created if needed.
2. Apply both migrations in order:
   [`20270101000000_ga1a_core.sql`](supabase/migrations/20270101000000_ga1a_core.sql)
   then [`20270102000000_ga1a_cloud_local_id.sql`](supabase/migrations/20270102000000_ga1a_cloud_local_id.sql)
   — `ga1a_projects` (+ `local_id` upsert key) + `ga1a_revisions`, owner-only
   RLS, private `ga1a-assets` storage bucket.
3. In Auth settings: Site URL `https://ga1a.vercel.app`, redirect allow-list
   for `https://ga1a.vercel.app/**` and `http://localhost:5173/**`. (For the
   smoothest first-run experience you may enable "Confirm email = off"
   during evaluation; turn it back on for production.)
4. Set `VITE_SUPABASE_URL` + `VITE_SUPABASE_ANON_KEY` (publishable key is
   fine) in `.env.local` / Vercel env. **Never** the service-role key.
5. Redeploy. Sign-in appears in the topbars; projects sync automatically
   (the save pill reports local vs cloud state separately and honestly).

Until then the app is fully functional in local-browser mode and the UI
says so plainly. See [`docs/CLOUD.md`](docs/CLOUD.md).

## Deploy (Vercel)

```bash
npm run build   # or import this repo in Vercel: Framework = Vite, root as-is
```

`vercel.json` already sets framework/build/output. SPA routing uses the URL
hash (`#/`, `#/app`, `#/studio/<id>`), so no rewrite rules are needed. Heavy geometry/simulation
work must **not** run in Vercel functions — the roadmap puts that in a
dedicated geometry worker (spec §7.2).

## Architecture in 30 seconds

```
src/lib/domain.ts      framework-free project model, templates, units, validation
src/lib/store.ts       Zustand store: projects, undo/redo, checkpoints, autosave
src/lib/geometry3d.ts  the ONE place primitives become display meshes (viewport + STL)
src/lib/exporters.ts   .ga1a JSON · STL · OBJ · plan SVG · drawing-sheet SVG · PNG via viewport
src/lib/cloud.ts       Supabase auth + project sync (optional at runtime, unit-tested merge)
src/lib/assistant.ts   previewable natural-language operations
src/lib/generator.ts   seeded complete-model generation + explainable auto-completion
src/components/        Landing + LoadingScreen, AuthPanel, Viewport3D (Three.js), Studio, Dashboard, PlanDrawing
docs/ARCHITECTURE.md   data model, operation map, service boundaries
docs/decisions/        ADRs (stack, geometry kernel strategy, persistence)
```

Three.js is the **renderer**, not a CAD kernel. The precise-geometry path
(OCCT evaluation, STEP) is an explicit, researched next milestone — see
`docs/decisions/0001-stack-and-geometry.md`.

## Known limitations — honest boundaries

- **No B-rep/STEP yet.** Geometry is renderer tessellation; there are no
  fillets, constraints, booleans, or sketch solver. STL is the mesh export.
- **Cloud accounts need the Supabase step above.** Until provisioned, persistence
  is this browser's local storage only; no sharing links resolve across devices
  and there is no multiplayer/collaboration yet.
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
