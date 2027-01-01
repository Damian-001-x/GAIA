# GA1A Roadmap

Mirrors the spec §15 phases. Live tracking: Linear project **GA1A**
(team `OMN` / Omniverse.x). ✅ = done in this build.

| Phase | Scope | Status |
|---|---|---|
| 0 — Discovery | This spec, stack ADR, repo, viewport proof | ✅ |
| 1 — Website foundation | App shell, dashboard, project CRUD, `.ga1a` schema v1, autosave | ✅ Supabase Auth + cloud sync LIVE (repurposed X-01 → `ga1a`); Google OAuth client optional |
| 2 — Interactive modelling MVP | 3D viewport, primitives, transforms, tree/layers, properties, undo/redo, checkpoints, JSON/STL/SVG export, assistant v1 | ✅ |
| 2.5 — Generation, environments, customisation | Seeded complete-model generator (10 types), explainable auto-completion, 6 real-world environments, full project-stored customisation (theme/accent/density/snap/defaults) | ✅ |
| 3 — Documentation & precision | Dimension lines/tolerances on sheets, DXF, GLB import/export, better units UX, geometry-service spike → STEP | ✅ Sheets (dims/title-block/BOM/revision), DXF, GLB, 3MF, IFC-concept, faceted STEP, direct PDF. Precise B-rep still gated on OCCT spike (OMN-122) |
| 4 — Specialist Studios | Architecture tools (walls/openings/levels/schedules) → Mechanical (sketch/constraints) → Product → Automotive → Aerospace → Electrical/Industrial | ✅ Concept palettes all 8 studios + levels + sketch/schematic canvas + schedules (labelled Conceptual) |
| 5 — Simulation integrations | Solver framework only with validated benchmarks + labelled assumptions | ✅ Framework shipped: live estimators w/ assumptions+confidence; FEA/CFD/thermal explicitly not-configured |
| 6 — AI-assisted workflows | LLM tool-calling over the same preview/apply contract as the local assistant | 🟡 Deterministic assistant extended (realism reports, wall tool) under preview/confirm/undo; hosted LLM calling is the remaining spike |
| 7 — Collaboration & ecosystem | Sharing roles (owner/editor/reviewer/viewer), comments, presence, admin console, BYOK AI configuration, component library, public API, desktop client evaluation | 🟡 Roles/comments/share-links/presence + admin console + AI configuration shipped (ADR-0003); component library, public API, desktop eval remain |

## Next three things (in order)

1. **OCCT spike** (OMN-122) → ADR-0002: licensing verdict, WASM vs worker, STEP AP242
   round-trip on the mechanical template. Gates all "precise CAD" claims.
2. **Browser sign-up live check** (OMN-121 follow-up): Playwright CI is verified
   green (run 53134621341) and the Supabase auth config re-verified 2027-01-01
   (preview-wildcard redirects added, in-app password recovery, Google hidden
   until its provider is enabled). One real-browser sign-up at ga1a.vercel.app
   remains the final check — the admin console Overview now self-diagnoses it.
3. **Format licensing pass**: DWG/RVT/USD/IGES evaluation before any implementation;
   LLM tool-calling spike under the existing preview/confirm/undo contract.

Architecture Studio v1 (OMN-125) concept tools have shipped (see Phase 4).
Full spec traceability: [`docs/SPEC_COVERAGE.md`](SPEC_COVERAGE.md).
