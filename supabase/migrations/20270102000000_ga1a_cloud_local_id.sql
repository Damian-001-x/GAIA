-- GA1A cloud sync v2 — match cloud rows to in-document project ids.
--
-- The browser app's project ids are client-generated ("prj-…"), while
-- ga1a_projects.id is a uuid primary key. `local_id` mirrors the id inside
-- the stored .ga1a document (data->>'id') so the app can upsert each
-- project idempotently on (owner_id, local_id) and delete tombstoned
-- projects after local deletion.

alter table public.ga1a_projects
  add column if not exists local_id text;

-- Backfill from the stored document, then enforce presence.
update public.ga1a_projects
set local_id = data->>'id'
where local_id is null and data->>'id' is not null;

alter table public.ga1a_projects
  alter column local_id set not null;

create unique index if not exists ga1a_projects_owner_local_idx
  on public.ga1a_projects (owner_id, local_id);
