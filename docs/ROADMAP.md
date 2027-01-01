# GA1A Roadmap

Mirrors the spec §15 phases. Live tracking: Linear project **GA1A**
(team `OMN` / Omniverse.x). ✅ = done in this build.

| Phase | Scope | Status |
|---|---|---|
| 0 — Discovery | This spec, stack ADR, repo, viewport proof | ✅ |
| 1 — Website foundation | App shell, dashboard, project CRUD, `.ga1a` schema v1, autosave | ✅ local · ⏳ Supabase auth/sync (migration ready) |
| 2 — Interactive modelling MVP | 3D viewport, primitives, transforms, tree/layers, properties, undo/redo, checkpoints, JSON/STL/SVG export, assistant v1 | ✅ |
| 2.5 — Generation, environments, customisation | Seeded complete-model generator (10 types), explainable auto-completion, 6 real-world environments, full project-stored customisation (theme/accent/density/snap/defaults) | ✅ |
| 3 — Documentation & precision | Dimension lines/tolerances on sheets, DXF, GLB import/export, better units UX, geometry-service spike → STEP | ⏳ next |
| 4 — Specialist Studios | Architecture tools (walls/openings/levels/schedules) → Mechanical (sketch/constraints) → Product → Automotive → Aerospace → Electrical/Industrial | ⏳ templates today |
| 5 — Simulation integrations | Solver framework only with validated benchmarks + labelled assumptions | ⏳ |
| 6 — AI-assisted workflows | LLM tool-calling over the same preview/apply contract as the local assistant | ⏳ |
| 7 — Collaboration & ecosystem | Sharing roles (owner/editor/reviewer/viewer), comments, presence, component library, public API, desktop client evaluation | ⏳ |

## Next three things (in order)

1. **Provision Supabase `ga1a` + Auth** (owner chooses DB password/region) →
   wire `VITE_SUPABASE_*`, sync `ga1a_projects.data`, keep local-first fallback.
2. **OCCT spike** → ADR-0002: licensing verdict, WASM vs worker, STEP AP242
   round-trip on the mechanical template. Gates all "precise CAD" claims.
3. **Drawing v2 + GLB**: dimension lines on the sheet, title-block fields,
   GLB export via Three (viewport ≡ export, same as STL), GLB import.
