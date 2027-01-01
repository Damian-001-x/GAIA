# GA1A handoff pack — 2027-01-01

Everything connected, in one place. Repo: **Damian-001-x/GAIA**, branch
`arena/842671f6-gaia` (MVP vertical slice). Start with `README.md`.

## Where things live

| System | Location |
|---|---|
| Code | GitHub `Damian-001-x/GAIA` · branch `arena/842671f6-gaia` |
| Product spec | `docs/product-spec.md` (also in Drive, below) |
| Drive folder | “GA1A — Universal Design & Engineering Platform” — https://drive.google.com/drive/folders/1aS05gb6mUOjK42NrzZtijqKZWsd146hM (README, spec, this handoff) |
| Linear | Project **GA1A** (team OMN / Omniverse.x) — https://linear.app/omniversex/project/ga1a-7df6f1b5b0f0 |
| Supabase | Org *Damian's Org* (`xohvtjahcnfpqjrgqdrs`). **No GA1A backend live yet.** Owner chose to repurpose inactive **X-01** (`bfwumtljdvoiybfgggyv`), but the connector API returns 403 on `restore_project` (also for `mythos-codex`) — paused-project restore is dashboard-only. **Owner next step: restore X-01 in the Supabase dashboard**, then provisioning (migrations, auth config, Vercel env) completes immediately. App-side auth + sync implemented (`src/lib/cloud.ts`); runbook in `docs/CLOUD.md`. |
| Vercel | Project `ga1a` created + branch deployment **READY** from `arena/842671f6-gaia` @b39cf1f: https://ga1a.vercel.app (team SSO protection may apply on .vercel.app). Git-link after merge — OMN-124. |

## Linear work items

- **OMN-120** — [Phase 1] Provision Supabase `ga1a` + Auth + cloud sync *(needs your DB password + region choice)*
- **OMN-121** — [QA] Playwright E2E create → model → save → reload → export
- **OMN-122** — [Phase 3] OCCT geometry-kernel spike → ADR-0002
- **OMN-123** — [Phase 3] Drawing sheet v2 dimensions + GLB export/import
- **OMN-124** — [Deploy] Vercel production project after merge
- **OMN-125** — [Phase 4] Architecture Studio v1 (walls/openings/levels/schedules)

Milestones: Phase 1 completion (Supabase+Auth) · Phase 3 Precision &
documentation · Phase 4 Specialist Studios.

## Verified in this build

- `npm test` — 14/14 unit tests pass (units, coercion, templates, `.ga1a`
  round-trip/validation, assistant parser).
- `npm run build` — production build passes (tsc + Vite).
- Dev server serves the app; dashboard → studio → viewport flow is the
  spec §19.2 vertical slice.

## Decisions still yours

1. **Supabase**: region + DB password for project `ga1a` (suggested
   `eu-west-1`) — then OMN-120 unblocks in minutes.
2. **Domain name** for GA1A production (nothing registered/attached yet).
3. **First specialist studio** after core — roadmap recommends Architecture
   (OMN-125); Mechanical is the alternative if CAD precision leads.

## Honest boundaries (unchanged)

Display meshes, not a CAD kernel. Local-browser saves until OMN-120.
Concept templates only — no build/flight/manufacture claims anywhere in GA1A.
