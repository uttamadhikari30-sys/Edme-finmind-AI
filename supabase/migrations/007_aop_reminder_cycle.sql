-- Reporting manager for a vertical's Business Head (used in the escalation CC chain).
alter table public.business_units
  add column if not exists reporting_manager_user_id uuid;

-- One AOP submission cycle per org + fiscal year: when it opened and the
-- 10-day due date. Days pending / left are computed from these.
create table if not exists public.aop_cycles (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  fiscal_year text not null,
  opens_on    date not null default current_date,
  due_on      date not null,
  active      boolean not null default true,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  unique (org_id, fiscal_year)
);

-- Audit of every reminder the pipeline sends (for the in-app tracker + dedupe).
create table if not exists public.aop_reminder_log (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null,
  fiscal_year      text not null,
  business_unit_id uuid,
  kind             text not null,              -- individual | consolidated | manual
  day_index        int,                        -- days since the cycle opened
  escalation       text,                       -- owner | manager | leaders | board
  recipients       jsonb,
  cc               jsonb,
  provider         text,
  sent             boolean not null default false,
  detail           text,
  created_at       timestamptz not null default now()
);

alter table public.aop_cycles enable row level security;
alter table public.aop_reminder_log enable row level security;

drop policy if exists aop_cycles_rw on public.aop_cycles;
create policy aop_cycles_rw on public.aop_cycles
  for all using (org_id in (select user_org_ids())) with check (org_id in (select user_org_ids()));

drop policy if exists aop_reminder_log_ro on public.aop_reminder_log;
create policy aop_reminder_log_ro on public.aop_reminder_log
  for select using (org_id in (select user_org_ids()));

grant select, insert, update, delete on public.aop_cycles to authenticated;
grant select on public.aop_reminder_log to authenticated;

create index if not exists aop_reminder_log_org_fy_idx
  on public.aop_reminder_log (org_id, fiscal_year, created_at desc);
