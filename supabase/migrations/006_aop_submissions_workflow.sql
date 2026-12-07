-- Per-vertical AOP submission & approval lifecycle.
--   draft → submitted (BH) → finance_updated (Finance posts mid/support)
--         → approved | changes_requested (CEO/CFO)
-- Snapshots the plan economics at each stage so the board sees a stable number.
create table if not exists public.aop_submissions (
  id                  uuid primary key default gen_random_uuid(),
  org_id              uuid not null,
  business_unit_id    uuid not null,
  fiscal_year         text not null,
  status              text not null default 'draft',
  stance              text,                                  -- conservative | moderate | aggressive
  committed_brokerage numeric not null default 0,
  own_cost            numeric not null default 0,            -- BH hiring + direct
  operating_profit    numeric not null default 0,            -- committed − own_cost
  overhead_cost       numeric not null default 0,            -- Finance mid & support
  estimated_profit    numeric not null default 0,            -- operating − overhead
  growth_pct          numeric not null default 0,
  submitted_by        uuid,
  submitted_at        timestamptz,
  finance_by          uuid,
  finance_at          timestamptz,
  decided_by          uuid,
  decided_at          timestamptz,
  decision_note       text,
  updated_at          timestamptz not null default now(),
  created_at          timestamptz not null default now(),
  unique (org_id, business_unit_id, fiscal_year)
);

alter table public.aop_submissions enable row level security;

-- Org-scoped access; role / vertical rules are enforced in the API routes
-- (same pattern as aop_plan_lines / aop_cost_lines).
drop policy if exists aop_submissions_rw on public.aop_submissions;
create policy aop_submissions_rw on public.aop_submissions
  for all
  using (org_id in (select user_org_ids()))
  with check (org_id in (select user_org_ids()));

grant select, insert, update, delete on public.aop_submissions to authenticated;

create index if not exists aop_submissions_org_fy_idx
  on public.aop_submissions (org_id, fiscal_year);
