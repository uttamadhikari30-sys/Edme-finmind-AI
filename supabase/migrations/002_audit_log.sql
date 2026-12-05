-- 002_audit_log.sql
-- Append-only audit trail of sensitive actions, scoped per org.
-- Visible to org admins (owner / cfo / ceo) only; immutable (no update/delete).

create table if not exists public.audit_log (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  actor_user_id uuid,
  actor_email text,
  actor_name text,
  actor_role text,
  action text not null,
  entity text,
  summary text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_org_created_idx on public.audit_log (org_id, created_at desc);
create index if not exists audit_log_org_action_idx on public.audit_log (org_id, action);

alter table public.audit_log enable row level security;

-- Any org member may append a row for their own org, as themselves.
drop policy if exists audit_log_insert on public.audit_log;
create policy audit_log_insert on public.audit_log
  for insert to authenticated
  with check (
    org_id in (select user_org_ids())
    and (actor_user_id = auth.uid() or actor_user_id is null)
  );

-- Only org admins (owner / cfo / ceo) may read the trail.
drop policy if exists audit_log_select on public.audit_log;
create policy audit_log_select on public.audit_log
  for select to authenticated
  using (
    org_id in (
      select om.org_id from public.org_members om
      where om.user_id = auth.uid()
        and om.role = any (array['owner','cfo','ceo']::org_role[])
    )
  );

-- No update / delete policies → the trail is immutable (append-only).
grant select, insert on public.audit_log to authenticated;
