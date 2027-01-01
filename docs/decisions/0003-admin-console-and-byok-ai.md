# ADR-0003 — Admin console as management base; BYOK AI configuration

Status: Accepted (2027-01-01) · Supersedes: none · Related: ADR-0001, CLOUD.md, SECURITY_REVIEW.md

## Context

GA1A grew past the point where the dashboard alone could carry operations:
sign-up behaviour was unverifiable without opening the browser devtools,
corrupt local projects had no guided repair path, and the only "AI" was the
deterministic local assistant. The owner asked for (1) the browser sign-up
issue addressed, (2) an admin console as the primary base for management,
moderate repairs and maintenance, and (3) an AI configuration system able to
add other AI models to aid the whole system's operations.

## Decision

### 1. Admin console at `#/admin`

A dedicated console (Dashboard button + account-menu entry) with six tabs:
Overview (health cards + sign-up/auth self-check), Projects (schema
validation, integrity scan, one-click repair with a plain-language report),
Cloud & account, Diagnostics (captured-error log + bundle download),
Maintenance (storage accounting, credential-free full backup/restore,
repair-all, guarded workspace reset), and AI configuration.

- **Access model:** open by default (single-operator, local-first app);
  if `VITE_ADMIN_EMAILS` is set at build time, only allow-listed signed-in
  accounts open it. This gate is accident-prevention, **not** a security
  boundary — Supabase RLS remains the boundary (accounts only ever reach
  their own rows). Documented in SECURITY_REVIEW.md.
- **Repairs are conservative:** structural fixes only (duplicate/missing
  ids, non-finite numbers, unknown kinds/material profiles, broken sketch
  points). Objects are never deleted; every fix is reported; results are
  re-validated against the schema before saving (`src/lib/admin.ts`).
- **Backups exclude secrets:** full-workspace backups contain projects +
  the error log only — never credentials or AI keys.

### 2. Sign-up fixes (server config + app)

- Auth redirect allow-list now includes Vercel preview wildcards
  (`https://**-damian-001-xs-projects.vercel.app/**`) and `localhost:4173`,
  so per-deployment preview origins complete auth redirects instead of
  falling back to the site URL and stranding the preview session.
- Password recovery now completes in-app: `PASSWORD_RECOVERY` opens a
  "set new password" form (previously reset links established a session
  with no way to change the password).
- The Google button is hidden unless `VITE_GOOGLE_OAUTH=true`, because the
  Google provider is not enabled on the Supabase project (no OAuth client);
  showing it only produced provider errors.
- The admin Overview carries a live auth self-check (configured?, origin
  class, Google state, signed-in state, SMTP guidance) so sign-up problems
  are diagnosable in-app instead of by guesswork. Verified server-side:
  email auth on, sign-up open, auto-confirm on, 3 pre-existing auth users
  (from the restored X-01 project's previous app — GA1A tables untouched).

### 3. BYOK AI configuration (`src/lib/aiConfig.ts`)

- A provider registry (OpenAI-compatible + Anthropic protocols; presets for
  OpenAI, Anthropic, OpenRouter and local Ollama) with per-task bindings:
  assistant answers, realism summaries, repair explanations, error triage.
- **Keys live only in `localStorage` (`ga1a.ai.v1`)** on the operator's
  browser, are sent only to the configured endpoint, masked in the UI, and
  stripped by `redactAiConfig()` from every export/backup/diagnostics.
  They are never VITE_ variables or bundled.
- **Remote models are advisory only.** The deterministic local assistant
  remains the only path that mutates the scene, under the existing
  preview → confirm → undo contract. Remote answers are always labelled
  with provider + model and fall back to local behaviour on any failure.
- Residual risk accepted and documented: a script running on the app
  origin could read localStorage keys (true of any browser key store);
  the `esc()` discipline on all HTML sinks is the mitigation, and keys
  with tight provider-side limits/scopes are recommended.

## Consequences

- Operations (health, repair, backup, diagnostics, AI keys) have one home;
  sign-up diagnosis is self-service from the console.
- No new runtime dependencies; no keys in the repo; existing behaviour is
  unchanged when neither the allow-list nor any AI provider is configured.
- Future work: custom SMTP for reset-email volume; server-side admin roles
  if multi-operator deployments ever need them (would need a real backend
  role check, not a client gate).
