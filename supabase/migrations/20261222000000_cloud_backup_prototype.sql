-- Prototype: apply to a dedicated test project only.
create table public.work_backups (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  record_count integer not null check (record_count >= 0),
  payload jsonb not null
    check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 4194304)
    check (case when jsonb_typeof(payload->'records') = 'array'
                then jsonb_array_length(payload->'records') = record_count else false end)
);
create index work_backups_owner_recent on public.work_backups(owner_id, created_at desc);
alter table public.work_backups enable row level security;
revoke all on public.work_backups from public, anon, authenticated;
grant select on public.work_backups to authenticated;
grant insert (id, owner_id, record_count, payload) on public.work_backups to authenticated;
create policy read_own_backup on public.work_backups for select to authenticated
  using ((select auth.uid()) = owner_id);
create policy append_own_backup on public.work_backups for insert to authenticated
  with check ((select auth.uid()) = owner_id);
-- No update/delete grants: a new snapshot cannot erase the previous one.
