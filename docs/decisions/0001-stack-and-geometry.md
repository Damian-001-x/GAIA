# ADR-0001 — Stack & geometry strategy

**Status:** Accepted for MVP · **Date:** 2027-01-01 · **Context:** spec §7, §19, §21

## Decisions

1. **Frontend: Vite + React 19 + TypeScript (strict) SPA, hash routing.**
   The spec suggests Next.js for the app shell. The MVP workspace is a
   single-purpose canvas application (dashboard + studio); a static SPA
   deploys unchanged to Vercel, loads instantly, and keeps the domain core
   framework-free so a Next.js shell (marketing/auth routes) or a Tauri
   desktop client can wrap it later without touching `src/lib/domain.ts`.
   *Trade-off:* no SSR/SEO for the workspace — acceptable pre-launch;
   revisit when public project pages exist.

2. **Renderer ≠ CAD kernel.** Three.js renders display meshes only.
   `src/lib/geometry3d.ts` is the sole tessellation point, isolated behind
   the domain model, so an OCCT-based geometry service can later supply
   precise meshes for the *same* objects. No feature may claim B-rep
   precision, STEP fidelity, or engineering validity until that service
   exists and is benchmarked. (OCCT evaluation — licensing (LGPLv2.1 with
   exceptions), WASM vs server worker, STEP AP214 — is Linear-tracked.)

3. **Persistence: local-first now, Supabase next.** Projects autosave to
   localStorage with honest labelling. The Supabase schema (JSONB `.ga1a`
   documents + revisions, owner RLS) is migrated-in-repo and activates with
   Auth; we deliberately did not provision a database with an invented
   password (spec §19.1: identify missing secrets, don't fabricate them).

4. **State: Zustand store, snapshot undo.** Operations are small typed
   actions; undo/redo/checkpoints are whole-object-array snapshots
   (≤80 deep). Simple, robust at MVP object counts, and every operation is
   auditable in the log panel. Command-pattern deltas can replace
   snapshots if profiles demand it.

5. **Exports hand-rolled where it matters:** STL tessellation reuses the
   viewport mesh path; SVG plan/drawing projections are generated from the
   model. GLB/glTF and DXF are next (Three's GLTFExporter; DXF writer spike).

## Consequences

- Fast, deployable, testable vertical slice now (the spec's priority).
- Hard boundaries kept honest in UI copy: concept templates, approximate
  volumes, local-only saves — each labelled where it appears.
- Future work is additive: geometry service, auth/sync, specialist studios —
  none require rewriting the domain model.
