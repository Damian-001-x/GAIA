# GA1A cloud storage & login — runbook

Status: **LIVE** (2027-01-01). The backend is the repurposed **X-01**
project (renamed `ga1a`, ref `bfwumtljdvoiybfgggyv`, eu-west-1) in org
*Damian's Org*, restored in the dashboard by the owner (the Management API
returns 403 on `restore_project`; creating works, restoring paused
projects is dashboard-only). GA1A tables are namespaced `ga1a_*`, so the
project's previous app (`nexus_core_tables`) is untouched. Migrations
`ga1a_core` + `ga1a_cloud_local_id` are applied; Auth Site URL /
redirects are configured; email auto-confirm is currently ON (turn it on
in the dashboard → Authentication for production hardening); the Google
provider still needs an OAuth client (optional). Vercel env vars
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (publishable key) are set
for production/preview/development and production was redeployed
(`dpl_9LWfZ8dBeiWTLbBDPVZX4UaVGHak`, READY/PROMOTED at ga1a.vercel.app).
Verified via SQL: tables/columns/RLS/policies/bucket present; smoke
user+project insert and cascade cleanup both behaved (REST-level smoke
test not possible from the sandbox, whose network blocks `*.supabase.co`;
the browser app connects directly).
Auth users note (2027-01-01): `auth.users` holds 3 confirmed accounts, all
predating GA1A (2026-08 / 2026-12) from X-01's previous app — GA1A's own
`ga1a_*` tables were empty until first real sign-in from the browser app.
Email sign-up config re-verified (provider on, sign-up open, auto-confirm
ON); the admin console Overview (ga1a.vercel.app/#/admin) carries a live
self-check for origin/Google/signed-in state. Password recovery completes
in-app ("set new password" form). Google sign-in stays hidden until the
Google provider is enabled in Supabase and `VITE_GOOGLE_OAUTH=true`.

## Reproducing / moving the backend (≈10 minutes)

1. Supabase (org *Damian's Org*) → create project **`ga1a`**, region
   `eu-west-1`, plan free.
2. Apply migrations **in order**:
   - `supabase/migrations/20270101000000_ga1a_core.sql`
   - `supabase/migrations/20270102000000_ga1a_cloud_local_id.sql`
3. Auth → URL configuration:
   - Site URL: `https://ga1a.vercel.app`
   - Redirect URLs: `https://ga1a.vercel.app/**`, `http://localhost:5173/**`,
     `http://localhost:4173/**`, the branch alias, and the preview wildcard
     `https://**-damian-001-xs-projects.vercel.app/**` (added 2027-01-01 so
     per-deployment preview origins complete auth redirects).
   - Optional for evaluation smoothness: Authentication → "Confirm email"
     **off**. Turn it back on for production.
   - Optional: enable Google provider for "Continue with Google"
     (needs Google OAuth client id/secret from Google Cloud console).
4. Project Settings → API: copy Project URL + publishable/anon key.
   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel
   (Production + Preview) and/or `.env.local`. **Never** expose the
   service-role key in a `VITE_` variable.
5. Redeploy. The topbar Sign-in button becomes functional; the save pill
   starts reporting `Saved · cloud synced HH:MM`.

## How sync behaves

| Aspect | Behaviour |
|---|---|
| Identity | Supabase Auth (email/password, Google OAuth when enabled, password-reset emails) |
| Storage | `ga1a_projects` — one row per project: `data` = full `.ga1a` JSON, `local_id` = in-document project id (upsert key) |
| Access | Owner-only Row Level Security (`auth.uid() = owner_id`) |
| On sign-in | Cloud projects download and merge (last-write-wins by `updatedAt`); local-only projects upload |
| While editing | Local save first (350 ms debounce), then dirty projects upsert to cloud (1.2 s debounce) |
| Deletes | Local delete tombstones the cloud row on next sync |
| Checkpoints | Mirrored to `ga1a_revisions` as cloud backups when signed in |
| Offline / signed-out | Everything keeps working against localStorage; UI labels it "Saved locally" — never "cloud" |
| Conflicts | Per-project last-write-wins (documented MVP semantics; realtime co-editing is a later phase) |

## Honest labels

- `Saved locally` = written to this browser only.
- `Saved · cloud synced` = cloud upsert acknowledged.
- `cloud sync failed` = local copy safe, retry pending (dirty ids retained).
- Signed-out users keep their local projects; signing back in merges them.
