-- GA1A core schema (Phase 1) — apply to a dedicated Supabase project, e.g. "ga1a".
-- The browser app treats `data` as the opaque, versioned .ga1a JSON document
-- (schemaVersion 1, see docs/ARCHITECTURE.md). Access is owner-only via RLS.

create extension if not exists pgcrypto;

create table if not exists public.ga1a_projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 200),
  studio      text not null default 'core'
              check (studio in ('core','architecture','mechanical','product','automotive','aerospace','electrical','industrial')),
  units       text not null default 'metric' check (units in ('metric','imperial')),
  data        jsonb not null,               -- full .ga1a document (schemaVersion 1)
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists ga1a_projects_owner_idx on public.ga1a_projects (owner_id, updated_at desc);

create table if not exists public.ga1a_revisions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.ga1a_projects (id) on delete cascade,
  author_id   uuid not null references auth.users (id) on delete cascade,
  label       text not null default '',
  data        jsonb not null,               -- .ga1a snapshot at this checkpoint
  created_at  timestamptz not null default now()
);
create index if not exists ga1a_revisions_project_idx on public.ga1a_revisions (project_id, created_at desc);

-- updated_at trigger
create or replace function public.ga1a_touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists ga1a_projects_touch on public.ga1a_projects;
create trigger ga1a_projects_touch
  before update on public.ga1a_projects
  for each row execute function public.ga1a_touch_updated_at();

-- Row-level security: owners only (spec §11). Sharing roles
-- (editor/reviewer/viewer) arrive with the collaboration phase.
alter table public.ga1a_projects  enable row level security;
alter table public.ga1a_revisions enable row level security;

drop policy if exists ga1a_projects_owner_all on public.ga1a_projects;
create policy ga1a_projects_owner_all on public.ga1a_projects
  for all to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists ga1a_revisions_owner_read on public.ga1a_revisions;
create policy ga1a_revisions_owner_read on public.ga1a_revisions
  for select to authenticated
  using (exists (select 1 from public.ga1a_projects p
                 where p.id = ga1a_revisions.project_id and p.owner_id = auth.uid()));

drop policy if exists ga1a_revisions_owner_insert on public.ga1a_revisions;
create policy ga1a_revisions_owner_insert on public.ga1a_revisions
  for insert to authenticated
  with check (auth.uid() = author_id and exists (
    select 1 from public.ga1a_projects p
    where p.id = ga1a_revisions.project_id and p.owner_id = auth.uid()));

-- Private storage bucket for future assets/exports (signed URLs only, §11).
insert into storage.buckets (id, name, public)
values ('ga1a-assets', 'ga1a-assets', false)
on conflict (id) do nothing;
