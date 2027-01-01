# GA1A — Security posture review

Self-assessment dated 2027-01-01 (gap-closure tranche). This is a posture
review of the shipped client, **not** a formal audit or certification.

## Secrets & cloud boundary

- The browser bundle contains only the Supabase **publishable (anon) key**
  via `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`. No service-role or
  secret key exists anywhere in `src/` (verified by grep; the service key
  must never be added to a `VITE_` variable).
- Data protection is server-side: Postgres RLS restricts every
  `ga1a_projects` row to its owner (`auth.uid() = user_id`), and the storage
  bucket follows the same per-user prefix rule (see
  `supabase/migrations/20270101000000_ga1a_core.sql`).
- Email autoconfirm is currently ON (development convenience on the `ga1a`
  project) — revisit before treating accounts as production-grade identity.
- Share links are opaque tokens stored in the project file (role-carrying,
  revocable in-app); they are **not** server-issued expiring URLs. Anyone
  with the file can read them — treat shared `.ga1a` files as sensitive.

## Input handling (imports are the main attack surface)

- Every imported project passes the schema validator/normaliser
  (`validateProject`): unknown fields dropped, object caps enforced
  (5,000 objects), sizes/positions coerced to finite numbers.
- Size guards: `.ga1a`/DXF imports capped at 10 MB, glTF/GLB at 25 MB;
  oversized files are rejected with a logged reason, never partially applied.
- Generated SVG (plan/drawing sheets) reaches the DOM via
  `dangerouslySetInnerHTML`. All interpolated text (names, labels, revision
  messages, BOM rows) and **all colour attributes** are escaped with the
  shared `esc()` helper in `lib/drawing.ts` — a crafted project file cannot
  break out of an attribute with a quote payload. Keep it that way: any new
  interpolation into the SVG builders must go through `esc()`.
- No `eval`, no dynamic script loading, no third-party error beacons.
  Error capture is local-only (`ga1a.errors.v1`, capped at 20, downloadable
  diagnostics bundle the user chooses to share).

## Supply chain

- `npm audit` (2027-01-01): 6 advisories, **all in the dev toolchain**
  (vitest → tinypool critical RCE-via-proto-pollution advisories, esbuild,
  @vitest/mocker). None affects the production bundle (react, three,
  zustand, @supabase/supabase-js are clean). Remediation requires a vitest
  major upgrade — scheduled, deliberately not forced into this tranche.
- CI (`.github/workflows/ci.yml`) runs typecheck + unit tests + build +
  Playwright on every push/PR.

## Admin console & BYOK AI keys (ADR-0003)

- The admin console (`#/admin`) is open by default for the single-operator
  deployment; the optional `VITE_ADMIN_EMAILS` allow-list is an
  accident-prevention gate evaluated in the browser. It is **not** a
  security boundary — Supabase RLS is. Anyone with the publishable key can
  render the console code; they still cannot reach another account's rows.
- AI provider keys (Admin → AI configuration) are stored only in
  `localStorage` (`ga1a.ai.v1`), masked in the UI, stripped from backups,
  diagnostics and config exports (`redactAiConfig()`), and sent only to the
  operator-configured provider endpoint. Plain-HTTP non-localhost endpoints
  are flagged with a warning at configuration time.
- Residual: any script executing on the app origin could read those keys
  from localStorage (inherent to browser key storage). Mitigations: strict
  `esc()` discipline on every HTML sink, no third-party scripts, and
  operator guidance to use scoped/limited keys. Remote AI output is always
  rendered as text (React-escaped), never HTML.
- Google OAuth is hidden unless `VITE_GOOGLE_OAUTH=true` because the
  provider is not enabled on the project; password recovery completes via
  an in-app set-password form after the `PASSWORD_RECOVERY` event.

## Known residuals / not yet done

- No Content-Security-Policy or security headers are set in-repo (hosting
  level — add at the Vercel layer if required).
- No rate limiting / abuse controls beyond Supabase Auth defaults.
- Presence and comments sync through the same per-account row; cross-user
  shared editing is modelled (roles in-file) but not yet enforced server-side
  for collaborators other than the owner.
- Dependency lockfile is committed; keep `npm ci` in CI (no floating installs).
- AI provider reachability depends on each provider's CORS/browser policy;
  failures degrade to local behaviour with a labelled message.
