-- 028: the company target for the AOP, the approved AOP in MIS, and month close.
--   1  The company target and its split over the verticals, issued to the Business Heads.
--   2  An AOP approved for the Board is written into MIS by vertical, account and month.
--      This year's AOP can be loaded from Excel the same way.
--   3  Finance marks a month ready, the CFO signs it off. A closed month takes no entries.
--   4  Figures the pages could not read correctly on their own.
--   5  Months and AOP figures change only through these functions.
-- No figure that exists is changed. Safe to run twice.

-- ---- Shared ------------------------------------------------------------------
create or replace function private.me() returns public.org_members
language sql stable security definer set search_path = public, pg_temp as $$
  select m from public.org_members m where m.user_id = auth.uid() limit 1
$$;

create or replace function private.note_audit(p_org uuid, p_action text, p_entity text, p_summary text, p_meta jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
  select p_org, auth.uid(), auth.jwt() ->> 'email', m.full_name, m.role::text, p_action, p_entity, p_summary, p_meta
    from public.org_members m where m.org_id = p_org and m.user_id = auth.uid()
$$;

-- First day of a financial year from its label, or null when the label is not one.
create or replace function private.fy_start(p_fy text) returns date
language sql immutable set search_path = public, pg_temp as $$
  select case when p_fy ~ '^FY 20[0-9]{2}-[0-9]{2}$' and right(p_fy, 2)::int = (substr(p_fy, 4, 4)::int + 1) % 100 then make_date(substr(p_fy, 4, 4)::int, 4, 1) end
$$;

-- Frozen or approved in Board Review.
create or replace function private.aop_locked(p_org uuid, p_fy text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from public.aop_versions v where v.org_id = p_org and v.fiscal_year = p_fy and v.status in ('frozen','approved'))
$$;
revoke all on function private.me(), private.note_audit(uuid,text,text,text,jsonb), private.fy_start(text), private.aop_locked(uuid,text) from public, anon, authenticated;

-- ---- 1. The company target ---------------------------------------------------
create table if not exists public.aop_targets (
  org_id      uuid not null references public.organizations(id) on delete cascade,
  fiscal_year text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  revenue     numeric not null check (revenue > 0 and revenue <= 10000000000000),
  ebitda      numeric not null check (ebitda between -10000000000000 and 10000000000000),
  version     integer not null default 1,
  issued_at   timestamptz, -- null: still being worked on, not seen by the Business Heads
  issued_name text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid,
  primary key (org_id, fiscal_year)
);
create table if not exists public.aop_target_lines (
  org_id           uuid not null,
  fiscal_year      text not null,
  business_unit_id uuid not null references public.business_units(id) on delete cascade,
  revenue          numeric not null check (revenue >= 0 and revenue <= 10000000000000),
  primary key (org_id, fiscal_year, business_unit_id),
  foreign key (org_id, fiscal_year) references public.aop_targets (org_id, fiscal_year) on delete cascade
);
alter table public.aop_targets enable row level security;
alter table public.aop_target_lines enable row level security;
revoke all on public.aop_targets, public.aop_target_lines from public, anon, authenticated;
grant select on public.aop_targets, public.aop_target_lines to authenticated; -- changed only through fn_aop_targets_save
grant all on public.aop_targets, public.aop_target_lines to service_role;

create or replace function private.issued_targets() returns table (org_id uuid, fiscal_year text)
language sql stable security definer set search_path = public, pg_temp as $$
  select t.org_id, t.fiscal_year from public.aop_targets t where t.issued_at is not null and t.org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid())
$$;
revoke all on function private.issued_targets() from public, anon;
grant execute on function private.issued_targets() to authenticated;

drop policy if exists scoped_read on public.aop_targets;
create policy scoped_read on public.aop_targets for select to authenticated using (
  org_id in (select private.orgs_as('{owner,cfo,ceo,finance}')) or (issued_at is not null and org_id in (select private.orgs_as('{viewer}'))));
-- A Business Head sees their own vertical, a Managing Director the ones that report to them, both once issued.
drop policy if exists scoped_read on public.aop_target_lines;
create policy scoped_read on public.aop_target_lines for select to authenticated using (
  org_id in (select private.orgs_as('{owner,cfo,ceo,finance}'))
  or ((org_id, fiscal_year) in (select i.org_id, i.fiscal_year from private.issued_targets() i)
      and (org_id in (select private.orgs_as('{viewer}')) or business_unit_id in (select private.own_bu_ids()) or business_unit_id in (select private.md_bu_ids()))));

-- p_lines: [{unit, revenue}]. Returns the new version. Once issued, every change is issued too.
create or replace function public.fn_aop_targets_save(p_fy text, p_version integer, p_revenue numeric, p_ebitda numeric, p_lines jsonb, p_issue boolean)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); t public.aop_targets; v_n integer; v_units integer; v_sum numeric; v_version integer;
begin
  if m.role is null or m.role::text not in ('owner','cfo','ceo') then raise exception 'Only the CEO, the CFO or the Owner can set the company target.' using errcode = '42501'; end if;
  if private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
  if private.aop_locked(m.org_id, p_fy) then raise exception 'The % AOP is locked. Reopen it in Board Review first.', p_fy; end if;
  if p_revenue is null or not (p_revenue > 0 and p_revenue <= 10000000000000) then raise exception 'Enter the company revenue target.'; end if;
  if p_ebitda is null or not (p_ebitda between -10000000000000 and 10000000000000) then raise exception 'Enter the company EBITDA target.'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Check the vertical targets. Each vertical needs one amount.'; end if;

  select count(*), count(distinct x.unit), coalesce(sum(x.revenue), 0) into v_n, v_units, v_sum from jsonb_to_recordset(p_lines) x(unit uuid, revenue numeric);
  if v_n = 0 or v_n <> v_units or exists (select 1 from jsonb_to_recordset(p_lines) x(unit uuid, revenue numeric)
       where x.revenue is null or not (x.revenue >= 0 and x.revenue <= 10000000000000)
          or not exists (select 1 from public.business_units b where b.id = x.unit and b.org_id = m.org_id and b.is_active)) then
    raise exception 'Check the vertical targets. Each vertical needs one amount.';
  end if;
  if coalesce(p_issue, false) and v_sum < p_revenue - 1 then raise exception 'The vertical targets add up to less than the company target. Allocate the rest before issuing them.'; end if;

  perform pg_advisory_xact_lock(hashtextextended('aop_targets ' || m.org_id::text || p_fy, 0));
  select * into t from public.aop_targets where org_id = m.org_id and fiscal_year = p_fy;
  if coalesce(t.version, 0) <> coalesce(p_version, 0) then raise exception 'Someone else has changed these targets. Reload the page to see the latest.'; end if;
  if t.issued_at is not null and not coalesce(p_issue, false) then raise exception 'These targets are with the Business Heads. A change has to be issued to them.'; end if;

  insert into public.aop_targets as a (org_id, fiscal_year, revenue, ebitda, issued_at, issued_name, updated_by)
    values (m.org_id, p_fy, round(p_revenue, 2), round(p_ebitda, 2), case when p_issue then now() end, case when p_issue then m.full_name end, auth.uid())
    on conflict (org_id, fiscal_year) do update set revenue = excluded.revenue, ebitda = excluded.ebitda, version = a.version + 1,
      issued_at = excluded.issued_at, issued_name = excluded.issued_name, updated_at = now(), updated_by = excluded.updated_by
    returning version into v_version;
  delete from public.aop_target_lines where org_id = m.org_id and fiscal_year = p_fy;
  insert into public.aop_target_lines (org_id, fiscal_year, business_unit_id, revenue)
    select m.org_id, p_fy, x.unit, round(x.revenue, 2) from jsonb_to_recordset(p_lines) x(unit uuid, revenue numeric);
  perform private.note_audit(m.org_id, case when p_issue then 'aop.targets_issue' else 'aop.targets_save' end, 'aop_targets',
    case when not coalesce(p_issue, false) then 'Saved the ' || p_fy || ' targets' when t.issued_at is null then 'Issued the ' || p_fy || ' targets to the Business Heads' else 'Issued changed ' || p_fy || ' targets to the Business Heads' end,
    jsonb_build_object('fiscal_year', p_fy, 'revenue', p_revenue, 'ebitda', p_ebitda, 'verticals', v_n, 'allocated', v_sum, 'before', case when t.org_id is not null then jsonb_build_object('revenue', t.revenue, 'ebitda', t.ebitda) end));
  return v_version;
end $$;
revoke all on function public.fn_aop_targets_save(text,integer,numeric,numeric,jsonb,boolean) from public, anon;
grant execute on function public.fn_aop_targets_save(text,integer,numeric,numeric,jsonb,boolean) to authenticated;

-- Why a plan was submitted below its target, in the Business Head's words. Finance cannot change it (026).
alter table public.aop_submissions add column if not exists gap_note text check (length(gap_note) <= 1000);
create or replace function private.keep_owner_figures() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.org_id not in (select private.orgs_as('{finance}')) then return new; end if;
  new.org_id := old.org_id; new.business_unit_id := old.business_unit_id; new.fiscal_year := old.fiscal_year;
  new.stance := old.stance; new.growth_pct := old.growth_pct; new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
  new.decided_by := old.decided_by; new.decided_at := old.decided_at; new.decision_note := old.decision_note; new.gap_note := old.gap_note;
  select coalesce(sum(p.planned_premium * p.brokerage_pct * (1 + coalesce(p.irdai_pct, 0) / 100) / 100), 0) into new.committed_brokerage
    from public.aop_plan_lines p where p.org_id = old.org_id and p.business_unit_id = old.business_unit_id and p.fiscal_year = old.fiscal_year
     and (p.basis = 'renewal' or p.conversion_pct >= 60);
  select (select coalesce(sum(c.amount), 0) from public.aop_cost_lines c
           where c.org_id = old.org_id and c.business_unit_id = old.business_unit_id and c.fiscal_year = old.fiscal_year and c.category in ('hiring','direct'))
       + (select coalesce(sum(l.amount_inr), 0) from public.dept_cost_lines l
           where l.org_id = old.org_id and l.business_unit_id = old.business_unit_id and l.fiscal_year = old.fiscal_year and l.allocation = 'vertical')
    into new.own_cost;
  new.operating_profit := new.committed_brokerage - new.own_cost;
  new.estimated_profit := new.operating_profit - new.overhead_cost;
  return new;
end $$;

-- ---- 2. The approved AOP in MIS ----------------------------------------------
alter table public.budgets add column if not exists source text check (source in ('aop','file')); -- approved here, or loaded from Excel; null: sample
alter table public.budgets add column if not exists loaded_name text;
alter table public.budgets add column if not exists loaded_at timestamptz;

-- p_lines: [{unit, account, m: [twelve amounts, April first]}]. A cost may stand without a vertical.
create or replace function private.check_aop_lines(p_org uuid, p_lines jsonb) returns void
language plpgsql stable set search_path = public, pg_temp as $$
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'The AOP figures could not be read.'; end if;
  if jsonb_array_length(p_lines) = 0 then raise exception 'There are no AOP figures to save.'; end if;
  if jsonb_array_length(p_lines) > 5000 then raise exception 'There are too many AOP lines.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) x(unit uuid, account text, m jsonb)
       left join lateral (select c.account_type::text kind from public.chart_of_accounts c where c.org_id = p_org and c.account_code = x.account limit 1) a on true
      where a.kind is null or a.kind not in ('revenue','expense') or (x.unit is null and a.kind <> 'expense')
         or (x.unit is not null and not exists (select 1 from public.business_units b where b.id = x.unit and b.org_id = p_org))
         or case when jsonb_typeof(x.m) = 'array' then jsonb_array_length(x.m) <> 12 else true end) then
    raise exception 'Each AOP line needs a vertical, an income or expense account and twelve months.';
  end if;
  if exists (select 1 from jsonb_to_recordset(p_lines) x(m jsonb), jsonb_array_elements(x.m) v
      where case when jsonb_typeof(v) = 'number' then not (v::text::numeric between 0 and 10000000000000) else true end) then
    raise exception 'AOP amounts must be zero or more.';
  end if;
end $$;

-- Opens the year's months where they are missing, then puts the lines in the place of the ones before.
create or replace function private.write_aop(p_org uuid, p_fy text, p_source text, p_lines jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_from date := private.fy_start(p_fy); v_budget uuid; v_shut text;
begin
  insert into public.fiscal_periods (org_id, period_label, start_date, end_date, status)
    select p_org, to_char(d, 'Mon YYYY'), d::date, (d + interval '1 month' - interval '1 day')::date, 'open'
      from generate_series(v_from::timestamp, v_from::timestamp + interval '11 months', interval '1 month') d
    on conflict (org_id, start_date) do nothing;
  select p.period_label into v_shut from public.fiscal_periods p where p.org_id = p_org and p.start_date >= v_from and p.start_date < v_from + interval '1 year' and p.status = 'closed' order by p.start_date limit 1;
  if v_shut is not null then raise exception '% is closed, so its AOP cannot change. Reopen it in Month Close first.', v_shut; end if;

  select b.id into v_budget from public.budgets b where b.org_id = p_org and b.fiscal_year = p_fy order by b.created_at desc limit 1 for update;
  if v_budget is null then insert into public.budgets (org_id, name, fiscal_year, status) values (p_org, 'AOP ' || p_fy, p_fy, 'approved') returning id into v_budget; end if;
  update public.budgets set status = 'approved', source = p_source, loaded_at = now(), loaded_name = (private.me()).full_name where id = v_budget;
  -- A file with revenue only leaves the cost AOP as it is, and the other way round.
  delete from public.budget_lines l using public.chart_of_accounts c
   where l.budget_id = v_budget and c.id = l.account_id
     and (p_source = 'aop' or c.account_type in (select k.account_type from jsonb_to_recordset(p_lines) x(account text) join public.chart_of_accounts k on k.org_id = p_org and k.account_code = x.account));
  insert into public.budget_lines (budget_id, account_id, period_id, business_unit_id, amount)
    select v_budget, c.id, p.id, x.unit, round(sum(v.amount::numeric), 2)
      from jsonb_to_recordset(p_lines) x(unit uuid, account text, m jsonb)
      join lateral (select k.id from public.chart_of_accounts k where k.org_id = p_org and k.account_code = x.account limit 1) c on true
      cross join lateral jsonb_array_elements_text(x.m) with ordinality v(amount, n)
      join public.fiscal_periods p on p.org_id = p_org and p.start_date = (v_from + (v.n::int - 1) * interval '1 month')::date
     group by c.id, p.id, x.unit having sum(v.amount::numeric) <> 0;
end $$;
revoke all on function private.check_aop_lines(uuid,jsonb), private.write_aop(uuid,text,text,jsonb) from public, anon, authenticated;

-- Approves the AOP for the Board and carries it into MIS, together or not at all. What is written has
-- to be what the verticals planned, so each vertical is added up here again.
create or replace function public.fn_aop_approve(p_fy text, p_lines jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); v_name text; v_rev numeric; v_cost numeric;
begin
  if m.role is null or m.role::text not in ('owner','cfo','ceo') then raise exception 'Only the CEO, the CFO or the Owner can approve the AOP.' using errcode = '42501'; end if;
  if private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
  perform private.check_aop_lines(m.org_id, p_lines);
  perform pg_advisory_xact_lock(hashtextextended('aop_mis ' || m.org_id::text || p_fy, 0));

  with given as (
    select x.unit, coalesce(sum(v.amount::numeric) filter (where c.kind = 'revenue'), 0) rev, coalesce(sum(v.amount::numeric) filter (where c.kind = 'expense'), 0) cost
      from jsonb_to_recordset(p_lines) x(unit uuid, account text, m jsonb)
      join lateral (select k.account_type::text kind from public.chart_of_accounts k where k.org_id = m.org_id and k.account_code = x.account limit 1) c on true
      cross join lateral jsonb_array_elements_text(x.m) v(amount) group by x.unit
  ), planned as (
    select p.business_unit_id unit, sum(p.planned_premium * p.brokerage_pct * (1 + coalesce(p.irdai_pct, 0) / 100) / 100) rev from public.aop_plan_lines p
     where p.org_id = m.org_id and p.fiscal_year = p_fy and coalesce(p.included, true) and (p.basis = 'renewal' or p.conversion_pct >= 60) group by 1
  ), spent as (
    select s.unit, sum(s.amount) cost from (
      select c.business_unit_id unit, c.amount from public.aop_cost_lines c where c.org_id = m.org_id and c.fiscal_year = p_fy
      union all
      select l.business_unit_id, l.amount_inr from public.dept_cost_lines l where l.org_id = m.org_id and l.fiscal_year = p_fy and l.allocation = 'vertical') s group by 1
  )
  select b.name into v_name from public.business_units b left join given g on g.unit = b.id left join planned p on p.unit = b.id left join spent s on s.unit = b.id
   where b.org_id = m.org_id and b.is_active and (abs(coalesce(g.rev, 0) - coalesce(p.rev, 0)) > 2 or abs(coalesce(g.cost, 0) - coalesce(s.cost, 0)) > 2) order by b.code limit 1;
  if v_name is not null then raise exception 'The figures of % have changed since this page was opened. Reload it, check them and approve again.', v_name; end if;

  perform private.write_aop(m.org_id, p_fy, 'aop', p_lines);
  insert into public.aop_versions (org_id, fiscal_year, status, approved_by, approved_at) values (m.org_id, p_fy, 'approved', auth.uid(), now())
    on conflict (org_id, fiscal_year) do update set status = 'approved', approved_by = excluded.approved_by, approved_at = excluded.approved_at;
  select coalesce(sum(l.amount) filter (where c.account_type = 'revenue'), 0), coalesce(sum(l.amount) filter (where c.account_type = 'expense'), 0) into v_rev, v_cost
    from public.budget_lines l join public.budgets b on b.id = l.budget_id join public.chart_of_accounts c on c.id = l.account_id where b.org_id = m.org_id and b.fiscal_year = p_fy;
  perform private.note_audit(m.org_id, 'aop.approve', 'aop_versions', 'Approved AOP ' || p_fy || ' for the Board and carried it into MIS',
    jsonb_build_object('fiscal_year', p_fy, 'revenue', v_rev, 'cost', v_cost, 'plans_outstanding', (select count(*) from public.business_units b where b.org_id = m.org_id and b.is_active
      and not exists (select 1 from public.aop_submissions s where s.business_unit_id = b.id and s.fiscal_year = p_fy and s.status = 'approved'))));
end $$;

-- This year's AOP from Excel. An AOP approved in the system is changed by reopening it, not by a file.
create or replace function public.fn_aop_load(p_fy text, p_lines jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me();
begin
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO or the Owner can load the AOP.' using errcode = '42501'; end if;
  if private.fy_start(p_fy) is distinct from make_date(public.fn_dept_fy_start(), 4, 1) then raise exception 'The AOP can be loaded for this financial year only.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('aop_mis ' || m.org_id::text || p_fy, 0));
  if exists (select 1 from public.budgets b where b.org_id = m.org_id and b.fiscal_year = p_fy and b.source = 'aop') then
    raise exception 'The % AOP was approved in this system. Reopen it in Board Review to change it.', p_fy;
  end if;
  perform private.check_aop_lines(m.org_id, p_lines);
  perform private.write_aop(m.org_id, p_fy, 'file', p_lines);
  perform private.note_audit(m.org_id, 'aop.load', 'budgets', 'Loaded AOP ' || p_fy || ' from Excel', jsonb_build_object('fiscal_year', p_fy, 'lines', jsonb_array_length(p_lines)));
end $$;
revoke all on function public.fn_aop_approve(text,jsonb), public.fn_aop_load(text,jsonb) from public, anon;
grant execute on function public.fn_aop_approve(text,jsonb), public.fn_aop_load(text,jsonb) to authenticated;

-- A department's cost is part of the AOP. Once that is locked, its lines are too. Applies to whoever is signed in.
create or replace function private.guard_locked_aop() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.dept_cost_lines := case when tg_op = 'DELETE' then old else new end;
begin
  if auth.uid() is not null and private.aop_locked(r.org_id, r.fiscal_year) then
    raise exception 'The % AOP is locked. It can be changed once the CFO reopens it in Board Review.', r.fiscal_year using errcode = '23514';
  end if;
  return r;
end $$;
revoke all on function private.guard_locked_aop() from public, anon, authenticated;
drop trigger if exists guard_locked_aop on public.dept_cost_lines;
create trigger guard_locked_aop before insert or update or delete on public.dept_cost_lines for each row execute function private.guard_locked_aop();

-- ---- 3. Month close ----------------------------------------------------------
-- open → ready (Finance) → closed (CFO or Owner, not the person who marked it ready).
create table if not exists public.month_closes (
  id        bigint generated always as identity primary key,
  org_id    uuid not null references public.organizations(id) on delete cascade,
  period_id uuid not null references public.fiscal_periods(id) on delete cascade,
  step      text not null check (step in ('ready','withdrawn','closed','reopened')),
  revenue   numeric not null, -- as it stood at that step
  cost      numeric not null,
  note      text check (length(note) <= 1000),
  by_id     uuid,
  by_name   text,
  at        timestamptz not null default now()
);
create index if not exists month_closes_period on public.month_closes (period_id, id desc);
alter table public.month_closes enable row level security;
revoke all on public.month_closes from public, anon, authenticated; -- read through fn_month_status
grant all on public.month_closes to service_role;

-- What is in the books for each month of this year and the last, and why it cannot be closed yet.
create or replace function private.month_books(p_org uuid)
returns table (period_id uuid, label text, start_date date, end_date date, closed boolean, ended boolean, revenue numeric, cost numeric,
               drafts integer, unbalanced integer, sample integer, unassigned integer, missing text[], blocks text[])
language sql stable security definer set search_path = public, pg_temp as $$
  with per as (
    select p.id, p.period_label, p.start_date, p.end_date, p.status = 'closed' shut, p.end_date < (now() at time zone 'Asia/Kolkata')::date over_
      from public.fiscal_periods p where p.org_id = p_org and p.start_date >= make_date(public.fn_dept_fy_start() - 1, 4, 1) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)
  ), ent as (
    select j.period_id pid, j.id, j.status = 'draft' draft, j.created_by is null smp, coalesce(sum(l.debit_amount), 0) - coalesce(sum(l.credit_amount), 0) off
      from public.journal_entries j join per on per.id = j.period_id left join public.journal_entry_lines l on l.journal_entry_id = j.id
     where j.org_id = p_org and j.status in ('draft','posted') group by j.id
  ), sums as (
    select e.pid, count(*) filter (where e.draft)::int drafts, count(*) filter (where not e.draft and abs(e.off) > 1)::int unbalanced, count(*) filter (where not e.draft and e.smp)::int smp from ent e group by 1
  ), led as (
    select j.period_id pid, l.business_unit_id bu, sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue') rev,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense') cost, count(*) filter (where l.business_unit_id is null)::int loose
      from public.journal_entries j join per on per.id = j.period_id join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), tot as (
    select led.pid, sum(led.rev) rev, sum(led.cost) cost, sum(led.loose)::int loose from led group by 1
  ), gap as ( -- verticals with an AOP for the month and no revenue in it
    select per.id pid, array_agg(distinct b.name) names from per
      join public.budget_lines x on x.period_id = per.id
      join (select distinct on (g.fiscal_year) g.id from public.budgets g where g.org_id = p_org order by g.fiscal_year, g.created_at desc) cur on cur.id = x.budget_id
      join public.chart_of_accounts c on c.id = x.account_id and c.account_type = 'revenue'
      join public.business_units b on b.id = x.business_unit_id and b.is_active
     where x.amount > 0 and not exists (select 1 from led where led.pid = per.id and led.bu = b.id and led.rev is not null) group by 1
  )
  select per.id, per.period_label, per.start_date, per.end_date, per.shut, per.over_, coalesce(tot.rev, 0), coalesce(tot.cost, 0),
         coalesce(sums.drafts, 0), coalesce(sums.unbalanced, 0), coalesce(sums.smp, 0), coalesce(tot.loose, 0), coalesce(gap.names, '{}'),
         array_remove(array[
           case when not per.over_ then 'The month has not ended' end,
           case when tot.rev is null then 'Revenue is not posted' end,
           case when tot.cost is null then 'Cost is not posted' end,
           case when sums.smp > 0 then 'It still holds sample figures' end,
           case when sums.drafts > 0 then sums.drafts || case when sums.drafts = 1 then ' journal entry is not posted' else ' journal entries are not posted' end end,
           case when sums.unbalanced > 0 then sums.unbalanced || case when sums.unbalanced = 1 then ' journal entry does not balance' else ' journal entries do not balance' end end], null)
    from per left join sums on sums.pid = per.id left join tot on tot.pid = per.id left join gap on gap.pid = per.id
$$;
revoke all on function private.month_books(uuid) from public, anon, authenticated;

-- The months as the screen, the bell and the reports need them. A Business Head sees only which months are closed.
create or replace function public.fn_month_status() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); v_all boolean;
begin
  if m.org_id is null then return null; end if;
  v_all := m.role::text in ('owner','cfo','ceo','finance','viewer');
  return jsonb_build_object('can_prepare', m.role::text in ('owner','cfo','finance'), 'can_sign', m.role::text in ('owner','cfo'), 'months', coalesce((
    select jsonb_agg(jsonb_build_object('id', b.period_id, 'label', b.label, 'start', b.start_date, 'end', b.end_date, 'ended', b.ended,
        'state', case when b.closed then 'closed' when h.step = 'ready' then 'ready' else 'open' end)
      || case when v_all then jsonb_build_object('revenue', b.revenue, 'cost', b.cost, 'drafts', b.drafts, 'unbalanced', b.unbalanced, 'sample', b.sample, 'unassigned', b.unassigned,
        'missing', to_jsonb(b.missing), 'blocks', to_jsonb(b.blocks), 'mine', h.step = 'ready' and h.by_id = auth.uid(), 'moved', h.step = 'ready' and (h.revenue <> b.revenue or h.cost <> b.cost),
        'history', coalesce((select jsonb_agg(jsonb_build_object('step', x.step, 'name', x.by_name, 'at', x.at, 'note', x.note, 'revenue', x.revenue, 'cost', x.cost) order by x.id desc) from public.month_closes x where x.period_id = b.period_id), '[]')) else '{}' end order by b.start_date)
      from private.month_books(m.org_id) b left join lateral (select x.* from public.month_closes x where x.period_id = b.period_id order by x.id desc limit 1) h on true), '[]'));
end $$;

-- ready and closed take the months before it along, oldest first. Reopening a month reopens the later ones.
create or replace function public.fn_month_step(p_period uuid, p_step text, p_note text default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); p public.fiscal_periods; b record; h public.month_closes; v_note text := nullif(btrim(p_note), ''); n integer := 0; v_first text; v_last text;
begin
  if p_step is null or p_step not in ('ready','withdrawn','closed','reopened') then raise exception 'Choose what to do with the month.'; end if;
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO or the Owner can close a month.' using errcode = '42501'; end if;
  if p_step in ('closed','reopened') and m.role::text = 'finance' then raise exception 'Only the CFO or the Owner can sign off or reopen a month.' using errcode = '42501'; end if;
  if length(v_note) > 1000 then raise exception 'Keep the note within 1,000 characters.'; end if;
  if p_step = 'reopened' and v_note is null then raise exception 'Give the reason for reopening the month.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('month_close ' || m.org_id::text, 0));
  select * into p from public.fiscal_periods where id = p_period and org_id = m.org_id;
  if not found then raise exception 'This month was not found.'; end if;

  for b in select x.* from private.month_books(m.org_id) x
            where case p_step when 'reopened' then x.closed and x.start_date >= p.start_date when 'withdrawn' then x.period_id = p.id else not x.closed and x.start_date <= p.start_date end
            order by case when p_step = 'reopened' then -extract(epoch from x.start_date) else extract(epoch from x.start_date) end loop
    select * into h from public.month_closes x where x.period_id = b.period_id order by x.id desc limit 1;
    if p_step = 'withdrawn' then
      if b.closed or h.step is distinct from 'ready' then raise exception '% is not waiting for sign-off.', b.label; end if;
    elsif p_step in ('ready','closed') then
      if p_step = 'ready' and h.step = 'ready' and h.revenue = b.revenue and h.cost = b.cost then continue; end if;
      if p_step = 'closed' and h.step is distinct from 'ready' then raise exception '% has not been marked ready by Finance.', b.label; end if;
      if cardinality(b.blocks) > 0 then raise exception '% cannot be % yet. %.', b.label, case p_step when 'ready' then 'marked ready' else 'closed' end, array_to_string(b.blocks, '. '); end if;
      if p_step = 'closed' and (h.revenue <> b.revenue or h.cost <> b.cost) then raise exception 'The figures of % have changed since it was marked ready. Finance has to mark it ready again.', b.label; end if;
      if p_step = 'closed' and h.by_id = auth.uid() then raise exception 'You marked % ready, so someone else has to sign it off.', b.label; end if;
    end if;
    if p_step in ('closed','reopened') then
      update public.fiscal_periods set status = case p_step when 'closed' then 'closed' else 'open' end::period_status, frozen_at = case p_step when 'closed' then now() end, frozen_by = case p_step when 'closed' then auth.uid() end where id = b.period_id;
    end if;
    insert into public.month_closes (org_id, period_id, step, revenue, cost, note, by_id, by_name) values (m.org_id, b.period_id, p_step, b.revenue, b.cost, v_note, auth.uid(), m.full_name);
    n := n + 1; v_first := coalesce(v_first, b.label); v_last := b.label;
  end loop;
  if n = 0 then raise exception '% is %.', p.period_label, case p_step when 'reopened' then 'not closed' when 'ready' then 'already marked ready or closed' else 'already closed' end; end if;
  perform private.note_audit(m.org_id, 'month.' || p_step, 'fiscal_periods', case p_step when 'ready' then 'Marked ' when 'withdrawn' then 'Took back ' when 'closed' then 'Closed ' else 'Reopened ' end
      || case when n = 1 then v_last when p_step = 'reopened' then v_last || ' to ' || v_first else v_first || ' to ' || v_last end || case p_step when 'ready' then ' ready for sign-off' when 'withdrawn' then ' from sign-off' else '' end,
    jsonb_build_object('months', n, 'note', v_note));
  return n;
end $$;
revoke all on function public.fn_month_status(), public.fn_month_step(uuid,text,text) from public, anon;
grant execute on function public.fn_month_status(), public.fn_month_step(uuid,text,text) to authenticated;

-- A closed month takes no entries, whoever posts them and from whichever page.
create or replace function private.guard_closed_month() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare v_ids uuid[]; v_shut text;
begin
  if current_user in ('authenticated','anon') then
    if tg_table_name = 'journal_entry_lines' then
      select array_agg(j.period_id) into v_ids from public.journal_entries j where j.id in (case when tg_op <> 'DELETE' then new.journal_entry_id end, case when tg_op <> 'INSERT' then old.journal_entry_id end);
    else
      v_ids := array[case when tg_op <> 'DELETE' then new.period_id end, case when tg_op <> 'INSERT' then old.period_id end];
    end if;
    select p.period_label into v_shut from public.fiscal_periods p where p.id = any (v_ids) and p.status = 'closed' limit 1;
    if v_shut is not null then raise exception '% is closed. Reopen it in Month Close before changing its entries.', v_shut using errcode = '23514'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
revoke all on function private.guard_closed_month() from public, anon, authenticated;
drop trigger if exists guard_closed_month on public.journal_entries;
create trigger guard_closed_month before insert or update or delete on public.journal_entries for each row execute function private.guard_closed_month();
drop trigger if exists guard_closed_month on public.journal_entry_lines;
create trigger guard_closed_month before insert or update or delete on public.journal_entry_lines for each row execute function private.guard_closed_month();
drop trigger if exists guard_closed_month on public.adjustment_entries;
create trigger guard_closed_month before insert or update or delete on public.adjustment_entries for each row execute function private.guard_closed_month();

-- ---- 4. Figures for the pages ------------------------------------------------
-- The months that have both revenue and cost in the ledger, for the whole company, whoever asks.
create or replace function public.fn_posted_months() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.period_id), '[]') from (
    select j.period_id from public.journal_entries j join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = (select m.org_id from public.org_members m where m.user_id = auth.uid() limit 1) and j.status = 'posted' and c.account_type in ('revenue','expense')
     group by 1 having bool_or(c.account_type = 'revenue') and bool_or(c.account_type = 'expense')) x
$$;
revoke all on function public.fn_posted_months() from public, anon;
grant execute on function public.fn_posted_months() to authenticated;

-- Revenue of each vertical this financial year; of last year until this one has any.
create or replace function private.revenue_by_unit(p_org uuid) returns table (bu uuid, amt numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with y as (
    select l.business_unit_id bu, p.start_date >= make_date(public.fn_dept_fy_start(), 4, 1) this_year, sum(l.credit_amount - l.debit_amount) amt
      from public.journal_entry_lines l join public.journal_entries j on j.id = l.journal_entry_id and j.status = 'posted' join public.fiscal_periods p on p.id = j.period_id
      join public.chart_of_accounts c on c.id = l.account_id and c.account_type = 'revenue'
     where j.org_id = p_org and p.start_date >= make_date(public.fn_dept_fy_start() - 1, 4, 1) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1) group by 1, 2)
  select y.bu, y.amt from y where y.this_year = exists (select 1 from y z where z.this_year and z.amt <> 0)
$$;
revoke all on function private.revenue_by_unit(uuid) from public, anon, authenticated;

create or replace function public.fn_vertical_shares() returns table (business_unit_id uuid, share numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  rev as (select r.bu, r.amt from me, private.revenue_by_unit(me.org_id) r),
  tot as (select sum(amt) as t from rev)
  select rev.bu, rev.amt / tot.t from rev, tot, me
   where tot.t > 0 and rev.bu is not null
     and (me.role <> 'bh' or rev.bu in (select private.own_bu_ids()))
$$;

-- The driver shares of 015, on the same revenue as above. Nothing else in it is changed.
create or replace function public.fn_allocation_shares()
returns table (rule_id uuid, purpose text, cost_category text, pool_pct numeric, is_active boolean, business_unit_id uuid, share numeric, revenue_share numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  y as (select public.fn_dept_fy_start() as s),
  yrs as (select v.purpose, v.pref, 'FY ' || (y.s + v.off) || '-' || right((y.s + v.off + 1)::text, 2) as fy
            from y, (values ('mis',1,0),('aop',1,1),('aop',2,0)) v(purpose, pref, off)),
  bu as (select b.id, b.is_active from public.business_units b join me on me.org_id = b.org_id),
  rev as (select r.bu as id, greatest(r.amt, 0) as amt from me, private.revenue_by_unit(me.org_id) r where r.bu is not null),
  reg as (select p.business_unit_id as id, sum(p.premium) as premium, count(*)::numeric as policies, count(distinct p.client_id)::numeric as clients,
                 sum(p.brokerage_amt) as brok, coalesce(sum(p.brokerage_amt) filter (where pl.code in ('GMC','GPA','GTL','GTLI','EB')), 0) as eb
            from public.policy_register p join me on me.org_id = p.org_id
            left join public.product_lines pl on pl.id = p.product_line_id
           where p.inception_date > current_date - 365 group by 1),
  pool as (select r.* from public.allocation_rules r join me on me.org_id = r.org_id where r.method = 'driver'),
  slot as (select p.id as rid, 1 as n, p.driver as d, case when p.driver2 is null then 100 else p.mix_pct end as mix, p.purpose, p.band_weights from pool p
           union all
           select p.id, 2, p.driver2, 100 - p.mix_pct, p.purpose, p.band_weights from pool p where p.driver2 is not null),
  -- Volumes entered by Finance.
  typed as (select s.rid, s.n, yr.pref, v.business_unit_id as id,
                   sum(v.value * case when s.d = 'claims_count' then s.band_weights[right(v.driver, 1)::int] else 1 end) as val
              from slot s join yrs yr on yr.purpose = s.purpose
              join public.allocation_drivers v on v.org_id = (select org_id from me) and v.fiscal_year = yr.fy
               and (v.driver = s.d or (s.d = 'claims_count' and v.driver ~ '^claims_n[1-5]$') or (s.d = 'claims_value' and v.driver ~ '^claims_v[1-5]$'))
             group by 1, 2, 3, 4),
  -- Volumes the platform already holds.
  auto as (select s.rid, s.n, 1 as pref, bu.id,
                  case s.d when 'revenue' then rev.amt
                           when 'eb_revenue' then rev.amt * reg.eb / nullif(reg.brok, 0)
                           when 'non_eb_revenue' then rev.amt * (1 - coalesce(reg.eb / nullif(reg.brok, 0), 0))
                           when 'premium' then reg.premium when 'policies' then reg.policies when 'clients' then reg.clients
                           when 'equal' then case when bu.is_active then 1 else 0 end end as val
             from slot s cross join bu left join rev on rev.id = bu.id left join reg on reg.id = bu.id
            where s.d in ('revenue','eb_revenue','non_eb_revenue','premium','policies','clients','equal')),
  vol as (select * from typed union all select * from auto),
  tot as (select rid, n, pref, sum(val) as t from vol group by 1, 2, 3 having sum(val) > 0),
  pick as (select distinct on (rid, n) rid, n, pref, t from tot order by rid, n, pref),
  -- With two drivers, weight only the ones that have volumes.
  live as (select s.rid, sum(s.mix) filter (where k.t is not null) as mix, count(*) filter (where s.mix > 0) as wanted,
                  count(*) filter (where s.mix > 0 and k.t is not null) as found, max(k.pref) as pref
             from slot s left join pick k on k.rid = s.rid and k.n = s.n group by 1),
  drv as (select s.rid, v.id, sum(v.val / k.t * s.mix) as score
            from slot s join pick k on k.rid = s.rid and k.n = s.n join vol v on v.rid = s.rid and v.n = s.n and v.pref = k.pref group by 1, 2),
  base as (select bu.id, coalesce(rev.amt, 0) / nullif((select sum(amt) from rev), 0) as rs from bu left join rev on rev.id = bu.id)
  select p.id, p.purpose, p.cost_category, p.pool_pct, p.is_active, base.id,
         case when coalesce(live.mix, 0) > 0 then coalesce(drv.score, 0) / live.mix else base.rs end,
         base.rs,
         case when coalesce(live.mix, 0) = 0 then 'revenue' when live.found < live.wanted then 'partial' when live.pref = 2 then 'current' else 'ready' end
    from pool p join live on live.rid = p.id cross join base left join drv on drv.rid = p.id and drv.id = base.id, me
   where me.role <> 'bh' or base.id in (select private.own_bu_ids())
$$;

-- ---- 5. Changed only through the functions above -----------------------------
do $$
declare t text; p text; f record;
begin
  foreach t in array array['fiscal_periods','budgets','budget_lines'] loop
    foreach p in array array['role_insert','role_update','role_delete'] loop execute format('drop policy if exists %I on public.%I', p, t); end loop;
  end loop;
  -- These run with the caller's own rights. Nobody who is signed out has a use for them.
  for f in select o.oid::regprocedure as sig from pg_proc o join pg_namespace n on n.oid = o.pronamespace
            where n.nspname = 'public' and o.proname = any (array['fn_account_bridge','fn_aop_vs_actual','fn_balance_sheet','fn_bu_kpis','fn_bu_monthly','fn_cash_flow','fn_dashboard_kpis',
              'fn_import_revenue_batch','fn_import_sunsystem_gl','fn_monthly_pl','fn_pl_statement','fn_post_journal_entry','fn_trial_balance','fn_variance_analysis','fn_vertical_scorecard']) loop
    execute format('revoke all on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
-- Replaced by Month Close: it closed a month without a check or a record.
drop function if exists public.fn_freeze_period(uuid);
