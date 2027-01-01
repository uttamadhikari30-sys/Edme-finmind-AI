-- 034: payroll by vertical, and Finance edits what a department has submitted.
--   1  Finance, the CFO and the Owner enter payroll by vertical, as fixed pay and variable pay: this year's AOP, the
--      actual of each month, the rest of the year and next year's AOP. Nobody else opens these sheets.
--   2  Finance freezes a month. Its payroll in every P&L is then what was frozen: direct payroll in its vertical, Mid
--      Office, Support and Management shared by the Allocation Rules. A month that is not frozen keeps the payroll in the ledger.
--   3  The AOP of this year is carried into the AOP in MIS. The AOP of next year is part of each vertical's plan.
--   4  Finance, the CFO and the Owner can change a department's cost from the moment it is submitted. What the department
--      submitted is kept beside it.
-- This file enters no payroll, freezes nothing and changes no figure that exists. Safe to run twice.

-- ---- 1. Tables ---------------------------------------------------------------
-- period: 'FY 2026-27' is that year's AOP, 'FY 2026-27 M08' the actual of November, 'FY 2026-27 EST' the months left.
create table if not exists public.payroll_sheets (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  period       text not null check (period ~ '^FY 20[0-9]{2}-[0-9]{2}( M(0[1-9]|1[0-2])| EST)?$'),
  version      integer not null default 0,
  updated_name text,
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  frozen_name  text,
  frozen_by    uuid,
  frozen_at    timestamptz,
  primary key (org_id, period),
  check (frozen_at is null or period like '% M__')
);
-- vertical: its own payroll. mid, common (Support) and mgmt (Management) are shared. Fixed and variable pay together are the total CTC.
create table if not exists public.payroll_lines (
  org_id       uuid not null,
  period       text not null,
  allocation   text not null check (allocation in ('vertical','mid','common','mgmt')),
  business_unit_id uuid references public.business_units(id),
  fixed_inr    numeric(16,2) not null check (fixed_inr between 0 and 1000000000000),
  variable_inr numeric(16,2) not null check (variable_inr between 0 and 1000000000000),
  foreign key (org_id, period) references public.payroll_sheets (org_id, period) on delete cascade,
  check ((allocation = 'vertical') = (business_unit_id is not null))
);
create unique index if not exists payroll_lines_row on public.payroll_lines (org_id, period, allocation, coalesce(business_unit_id, '00000000-0000-0000-0000-000000000000'::uuid));
-- Each vertical's part of a frozen month, kept when Month Close closes it. Until then it follows revenue and the Allocation Rules.
create table if not exists public.payroll_closed (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  period       text not null,
  business_unit_id uuid references public.business_units(id) on delete cascade,
  direct_fixed numeric not null, direct_variable numeric not null, mid_fixed numeric not null, mid_variable numeric not null, support_fixed numeric not null, support_variable numeric not null, mgmt_fixed numeric not null, mgmt_variable numeric not null
);
create index if not exists payroll_closed_month on public.payroll_closed (org_id, period);
-- A department's lines as it submitted them, to show what was changed during review.
create table if not exists public.dept_cost_submitted (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null,
  fiscal_year  text not null,
  lines        jsonb not null check (jsonb_typeof(lines) = 'array'),
  at           timestamptz not null default now(),
  primary key (org_id, department, fiscal_year)
);

alter table public.payroll_sheets enable row level security;
alter table public.payroll_lines enable row level security;
alter table public.payroll_closed enable row level security;
alter table public.dept_cost_submitted enable row level security;
revoke all on public.payroll_sheets, public.payroll_lines, public.payroll_closed, public.dept_cost_submitted from public, anon, authenticated;
grant select on public.payroll_sheets, public.payroll_lines, public.dept_cost_submitted to authenticated;
grant all on public.payroll_sheets, public.payroll_lines, public.payroll_closed, public.dept_cost_submitted to service_role;
drop policy if exists payroll_sheets_read on public.payroll_sheets;
create policy payroll_sheets_read on public.payroll_sheets for select to authenticated using (org_id in (select private.orgs_as('{owner,cfo,finance}')));
drop policy if exists payroll_lines_read on public.payroll_lines;
create policy payroll_lines_read on public.payroll_lines for select to authenticated using (org_id in (select private.orgs_as('{owner,cfo,finance}')));

-- ---- 2. Entering payroll -----------------------------------------------------
create or replace function private.payroll_name(p_period text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when p_period like '% M__' then private.month_name(p_period) when p_period like '% EST' then 'the rest of ' || left(p_period, 10) else 'AOP ' || p_period end
$$;
-- The AOP of a year that is still planned here and not in MIS yet: next year's, and this year's while it is the AOP in
-- hand and not approved. The same rule as lib/aop/plan-year.ts.
create or replace function private.aop_planned(p_org uuid, p_fy text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select private.fy_start(p_fy) > make_date(public.fn_dept_fy_start(), 4, 1)
      or (private.fy_start(p_fy) = make_date(public.fn_dept_fy_start(), 4, 1)
          and exists (select 1 from public.aop_cycles c where c.org_id = p_org and c.fiscal_year = p_fy)
          and not exists (select 1 from public.aop_cycles c where c.org_id = p_org and private.fy_start(c.fiscal_year) = private.fy_start(p_fy) + interval '1 year')
          and not exists (select 1 from public.aop_versions v where v.org_id = p_org and v.fiscal_year = p_fy and v.status = 'approved'))
$$;
-- Why a period takes no change, or null when it can be entered.
create or replace function private.payroll_shut(p_org uuid, p_period text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_from date := private.fy_start(left(p_period, 10)); v_now date := make_date(public.fn_dept_fy_start(), 4, 1); v text;
begin
  if v_from is null or p_period !~ '^.{10}( M(0[1-9]|1[0-2])| EST)?$' then return 'This period is not valid.'; end if;
  if p_period like '% M__' then
    v := private.dept_sheet_closed(p_period, true);
    if v is not null then return private.month_name(p_period) || ': ' || v; end if;
    if exists (select 1 from public.fiscal_periods p where p.org_id = p_org and p.status = 'closed' and private.month_key(p.start_date) = p_period) then return private.month_name(p_period) || ' is closed in Month Close.'; end if;
    if exists (select 1 from public.payroll_sheets s where s.org_id = p_org and s.period = p_period and s.frozen_at is not null) then return 'The payroll of ' || private.month_name(p_period) || ' is frozen. The CFO or the Owner can unfreeze it.'; end if;
    return null;
  end if;
  if p_period like '% EST' then return case when v_from <> v_now then 'The rest of the year can be entered for this financial year only.' end; end if;
  if v_from not in (v_now, (v_now + interval '1 year')::date) then return 'The payroll AOP can be entered for this year and next year only.'; end if;
  if private.aop_planned(p_org, p_period) then
    return case when private.aop_locked(p_org, p_period) then 'The ' || p_period || ' AOP is locked. It can be changed once the CFO reopens it in Board Review.' end;
  end if;
  if private.aop_locked(p_org, p_period) or exists (select 1 from public.budgets b where b.org_id = p_org and b.fiscal_year = p_period and b.source = 'aop') then
    return 'The ' || p_period || ' AOP was approved in this system. Reopen it in Board Review to change it.';
  end if;
  select p.period_label into v from public.fiscal_periods p where p.org_id = p_org and p.start_date >= v_from and p.start_date < v_from + interval '1 year' and p.status = 'closed' order by p.start_date limit 1;
  return v || ' is closed, so its AOP cannot change. Reopen it in Month Close first.';
end $$;

-- The same for the page, for the periods it shows.
create or replace function public.fn_payroll_shut(p_periods text[]) returns table (period text, why text)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.p, private.payroll_shut(me.org_id, k.p) from private.me() me, unnest(p_periods[1:40]) k(p) where me.role::text in ('owner','cfo','finance')
$$;

-- The payroll of some periods by vertical, with each vertical's part of what is shared, as the rules stand now. Every vertical
-- has a row in every period. bu null: the part that nobody has, because revenue was posted without a vertical.
create or replace function private.payroll_live(p_org uuid, p_keys text[]) returns table (k text, bu uuid, direct_fixed numeric, direct_variable numeric, mid_fixed numeric, mid_variable numeric, support_fixed numeric, support_variable numeric, mgmt_fixed numeric, mgmt_variable numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with l as (select x.period k, x.allocation a, x.business_unit_id bu, x.fixed_inr f, x.variable_inr v from public.payroll_lines x where x.org_id = p_org and x.period = any (p_keys)),
  t as (select l.k, left(l.k, 10) fy,
               coalesce(sum(l.f) filter (where l.a = 'mid'), 0) mf, coalesce(sum(l.v) filter (where l.a = 'mid'), 0) mv,
               coalesce(sum(l.f) filter (where l.a = 'common'), 0) sf, coalesce(sum(l.v) filter (where l.a = 'common'), 0) sv,
               coalesce(sum(l.f) filter (where l.a = 'mgmt'), 0) gf, coalesce(sum(l.v) filter (where l.a = 'mgmt'), 0) gv from l group by 1),
  part as materialized (select y.fy, p.bu, p.mid, p.support from (select distinct t.fy from t) y, lateral private.dept_shared(p_org, y.fy) p),
  rest as (select r.fy, case when abs(r.mid) > 1e-9 then r.mid else 0 end mid, case when abs(r.support) > 1e-9 then r.support else 0 end support
             from (select part.fy, 1 - sum(part.mid) mid, 1 - sum(part.support) support from part group by 1) r),
  who as (select part.fy, part.bu, part.mid, part.support from part union all select rest.fy, null, rest.mid, rest.support from rest)
  select t.k, who.bu, coalesce(d.f, 0), coalesce(d.v, 0), t.mf * who.mid, t.mv * who.mid, t.sf * who.support, t.sv * who.support, t.gf * who.support, t.gv * who.support
    from t join who on who.fy = t.fy left join l d on d.k = t.k and d.a = 'vertical' and d.bu = who.bu
$$;

-- This year's payroll AOP takes the place of the payroll in the AOP in MIS, the same amount every month.
create or replace function private.payroll_to_mis(p_org uuid, p_fy text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_from date := private.fy_start(p_fy); v_budget uuid; v_account uuid;
begin
  select c.id into v_account from public.chart_of_accounts c where c.org_id = p_org and c.account_type = 'expense' and private.cost_kind(c.account_name) = 'pay' order by c.account_code limit 1;
  if v_account is null then raise exception 'The ledger has no payroll account yet, so the payroll AOP cannot go into MIS. Load a ledger or an AOP file with one first.'; end if;
  insert into public.fiscal_periods (org_id, period_label, start_date, end_date, status)
    select p_org, to_char(d, 'Mon YYYY'), d::date, (d + interval '1 month' - interval '1 day')::date, 'open'
      from generate_series(v_from::timestamp, v_from::timestamp + interval '11 months', interval '1 month') d
    on conflict (org_id, start_date) do nothing;
  select b.id into v_budget from public.budgets b where b.org_id = p_org and b.fiscal_year = p_fy order by b.created_at desc limit 1 for update;
  if v_budget is null then insert into public.budgets (org_id, name, fiscal_year, status) values (p_org, 'AOP ' || p_fy, p_fy, 'approved') returning id into v_budget; end if;
  delete from public.budget_lines l using public.chart_of_accounts c where l.budget_id = v_budget and c.id = l.account_id and c.account_type = 'expense' and private.cost_kind(c.account_name) = 'pay';
  insert into public.budget_lines (budget_id, account_id, period_id, business_unit_id, amount)
    select v_budget, v_account, p.id, v.bu, case when p.n < 12 then round(v.amt / 12, 2) else v.amt - 11 * round(v.amt / 12, 2) end -- March takes what rounding leaves over
      from (select c.bu, round(c.direct_fixed + c.direct_variable + c.mid_fixed + c.mid_variable + c.support_fixed + c.support_variable + c.mgmt_fixed + c.mgmt_variable, 2) amt from private.payroll_live(p_org, array[p_fy]) c) v
      cross join (select p.id, row_number() over (order by p.start_date) n from public.fiscal_periods p where p.org_id = p_org and p.start_date >= v_from and p.start_date < v_from + interval '1 year') p
     where v.amt > 0;
end $$;

-- p_sheets: [{period, version, lines: [{allocation, unit, fixed, variable}]}], the whole sheet of each period; lines null removes it.
-- All of them are saved, or none is.
create or replace function public.fn_payroll_save(p_sheets jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); x record; s public.payroll_sheets; v text; v_was numeric; v_now numeric; v_done jsonb := '[]'; v_names text[] := '{}';
begin
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO or the Owner can enter payroll.' using errcode = '42501'; end if;
  if jsonb_typeof(p_sheets) is distinct from 'array' or jsonb_array_length(p_sheets) not between 1 and 20 then raise exception 'There is no payroll to save.'; end if;
  perform private.lock_months(m.org_id);
  for x in select e ->> 'period' period, (e ->> 'version')::int version, e -> 'lines' lines from jsonb_array_elements(p_sheets) e order by 1 loop
    if x.period !~ ' (M..|EST)$' then perform pg_advisory_xact_lock(hashtextextended('aop_mis ' || m.org_id::text || x.period, 0)); end if; -- as in fn_aop_approve
    v := private.payroll_shut(m.org_id, x.period);
    if v is not null then raise exception '%', v; end if;
    if jsonb_typeof(x.lines) is null or jsonb_typeof(x.lines) not in ('array','null') then raise exception 'The payroll of % could not be read.', private.payroll_name(x.period); end if;
    insert into public.payroll_sheets (org_id, period) values (m.org_id, x.period) on conflict do nothing;
    select * into s from public.payroll_sheets where org_id = m.org_id and period = x.period for update;
    if s.version <> coalesce(x.version, 0) then raise exception 'Someone else has changed the payroll of %. Reload the page to see the latest.', private.payroll_name(x.period); end if;
    select coalesce(sum(l.fixed_inr + l.variable_inr), 0) into v_was from public.payroll_lines l where l.org_id = m.org_id and l.period = x.period;
    if jsonb_typeof(x.lines) = 'null' then
      delete from public.payroll_sheets where org_id = m.org_id and period = x.period;
      v_now := null;
    else
      if jsonb_array_length(x.lines) > 2000 or exists (select 1 from jsonb_to_recordset(x.lines) l(allocation text, unit uuid, fixed numeric, variable numeric)
           where l.allocation is null or l.allocation not in ('vertical','mid','common','mgmt') or (l.allocation = 'vertical') <> (l.unit is not null)
              or (l.unit is not null and not exists (select 1 from public.business_units b where b.id = l.unit and b.org_id = m.org_id))) then
        raise exception 'Each payroll line needs a vertical, Mid Office, Support or Management.';
      end if;
      if exists (select 1 from jsonb_to_recordset(x.lines) l(fixed numeric, variable numeric) where l.fixed is null or l.variable is null or l.fixed not between 0 and 1000000000000 or l.variable not between 0 and 1000000000000) then
        raise exception 'Fixed and variable pay must be zero or more.';
      end if;
      if exists (select 1 from jsonb_to_recordset(x.lines) l(allocation text, unit uuid) group by l.allocation, l.unit having count(*) > 1) then raise exception 'Each vertical can have one payroll line in %.', private.payroll_name(x.period); end if;
      delete from public.payroll_lines where org_id = m.org_id and period = x.period;
      insert into public.payroll_lines (org_id, period, allocation, business_unit_id, fixed_inr, variable_inr)
        select m.org_id, x.period, l.allocation, l.unit, round(l.fixed, 2), round(l.variable, 2) from jsonb_to_recordset(x.lines) l(allocation text, unit uuid, fixed numeric, variable numeric) where round(l.fixed, 2) > 0 or round(l.variable, 2) > 0;
      update public.payroll_sheets set version = s.version + 1, updated_name = m.full_name, updated_by = auth.uid(), updated_at = now() where org_id = m.org_id and period = x.period;
      select coalesce(sum(l.fixed_inr + l.variable_inr), 0) into v_now from public.payroll_lines l where l.org_id = m.org_id and l.period = x.period;
      if x.period !~ ' (M..|EST)$' and not private.aop_planned(m.org_id, x.period) then perform private.payroll_to_mis(m.org_id, x.period); end if;
    end if;
    v_done := v_done || jsonb_build_object('period', x.period, 'before_inr', v_was, 'after_inr', v_now);
    v_names := v_names || private.payroll_name(x.period);
  end loop;
  perform private.note_audit(m.org_id, 'payroll.save', 'payroll_sheets', 'Saved payroll: ' || array_to_string(v_names, ', '), jsonb_build_object('periods', v_done));
end $$;

-- p_months: [{month, amount_inr}], April = 1, with the total CTC as it was on screen.
create or replace function public.fn_payroll_freeze(p_fy text, p_months jsonb, p_freeze boolean, p_note text default null) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); x record; v_k text; v text; v_sum numeric; v_all numeric := 0; v_note text := nullif(btrim(p_note), ''); v_names text[] := '{}'; n integer := 0;
begin
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO and the Owner can freeze payroll.' using errcode = '42501'; end if;
  if p_freeze is null or private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
  if not p_freeze and m.role::text = 'finance' then raise exception 'Only the CFO or the Owner can unfreeze a month.' using errcode = '42501'; end if;
  if not p_freeze and v_note is null then raise exception 'State the reason for unfreezing.'; end if;
  if length(v_note) > 500 then raise exception 'Keep the reason within 500 characters.'; end if;
  if jsonb_typeof(p_months) is distinct from 'array' or jsonb_array_length(p_months) not between 1 and 12 then raise exception 'Choose at least one month.'; end if;
  perform private.lock_months(m.org_id);
  for x in select (e ->> 'month')::int n, (e ->> 'amount_inr')::numeric amt from jsonb_array_elements(p_months) e order by 1 loop
    if x.n is null or x.n not between 1 and 12 then raise exception 'Choose at least one month.'; end if;
    v_k := p_fy || ' M' || lpad(x.n::text, 2, '0');
    if p_freeze then
      v := private.payroll_shut(m.org_id, v_k);
      if v is not null then raise exception '%', v; end if;
      select coalesce(sum(l.fixed_inr + l.variable_inr), 0) into v_sum from public.payroll_lines l where l.org_id = m.org_id and l.period = v_k;
      if v_sum = 0 then raise exception 'No payroll is entered for %.', private.month_name(v_k); end if;
      if x.amt is null or abs(v_sum - x.amt) >= 1 then raise exception 'The payroll of % has changed since you opened this page. Reload it and check the total.', private.month_name(v_k); end if;
      update public.payroll_sheets set frozen_at = now(), frozen_by = auth.uid(), frozen_name = m.full_name where org_id = m.org_id and period = v_k;
      v_all := v_all + v_sum;
    else
      if exists (select 1 from public.fiscal_periods p where p.org_id = m.org_id and p.status = 'closed' and private.month_key(p.start_date) = v_k) then raise exception '% is closed in Month Close. Reopen it there first.', private.month_name(v_k); end if;
      update public.payroll_sheets set frozen_at = null, frozen_by = null, frozen_name = null where org_id = m.org_id and period = v_k and frozen_at is not null;
      if not found then raise exception 'The payroll of % is not frozen.', private.month_name(v_k); end if;
    end if;
    v_names := v_names || private.month_name(v_k); n := n + 1;
  end loop;
  perform private.note_audit(m.org_id, case when p_freeze then 'payroll.freeze' else 'payroll.unfreeze' end, 'payroll_sheets', case when p_freeze then 'Froze' else 'Unfroze' end || ' the payroll of ' || array_to_string(v_names, ', '),
    jsonb_build_object('fiscal_year', p_fy, 'months', to_jsonb(v_names), 'note', v_note) || case when p_freeze then jsonb_build_object('amount_inr', v_all) else '{}' end);
  return n;
end $$;

-- ---- 3. Payroll in the P&L ---------------------------------------------------
-- What a P&L shows: the frozen months, a closed month as it was when it closed, and the AOP of a year that is in MIS.
create or replace function private.payroll_cost(p_org uuid) returns table (k text, bu uuid, direct_fixed numeric, direct_variable numeric, mid_fixed numeric, mid_variable numeric, support_fixed numeric, support_variable numeric, mgmt_fixed numeric, mgmt_variable numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with want as (select array(select s.period from public.payroll_sheets s where s.org_id = p_org
                               and case when s.period like '% M__' then s.frozen_at is not null when s.period like '% EST' then false else not private.aop_planned(p_org, s.period) end
                               and s.period not in (select c.period from public.payroll_closed c where c.org_id = p_org)) ks)
  select c.period, c.business_unit_id, c.direct_fixed, c.direct_variable, c.mid_fixed, c.mid_variable, c.support_fixed, c.support_variable, c.mgmt_fixed, c.mgmt_variable from public.payroll_closed c where c.org_id = p_org
  union all
  select v.* from want, private.payroll_live(p_org, want.ks) v
$$;
-- For the pages. A Business Head and a Managing Director get their own verticals.
create or replace function public.fn_payroll_cost() returns table (period text, business_unit_id uuid, direct_fixed numeric, direct_variable numeric, mid_fixed numeric, mid_variable numeric, support_fixed numeric, support_variable numeric, mgmt_fixed numeric, mgmt_variable numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.* from (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1) me, private.payroll_cost(me.org_id) c
   where me.role <> 'bh' or c.bu in (select private.my_bu_ids())
$$;
-- The same for the server alone, for every vertical (as fn_dept_frozen_cost, 029).
create or replace function public.fn_payroll_cost_of(p_org uuid) returns table (period text, business_unit_id uuid, direct_fixed numeric, direct_variable numeric, mid_fixed numeric, mid_variable numeric, support_fixed numeric, support_variable numeric, mgmt_fixed numeric, mgmt_variable numeric)
language sql stable security definer set search_path = public, pg_temp as $$ select c.* from private.payroll_cost(p_org) c $$;
-- The payroll AOP of a year that is being planned. A Business Head and a Managing Director get the payroll of their own verticals, which
-- is nil for one that has none once payroll is entered for the year.
create or replace function public.fn_payroll_plan(p_fy text) returns table (allocation text, business_unit_id uuid, fixed numeric, variable numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  typed as (select me.role, l.* from me join public.payroll_lines l on l.org_id = me.org_id and l.period = p_fy and private.fy_start(p_fy) is not null)
  select t.allocation, t.business_unit_id, t.fixed_inr, t.variable_inr from typed t where t.role <> 'bh'
  union all
  select 'vertical', b.id, coalesce(t.fixed_inr, 0), coalesce(t.variable_inr, 0)
    from me join public.business_units b on b.org_id = me.org_id and b.id in (select private.my_bu_ids())
    left join typed t on t.business_unit_id = b.id
   where me.role = 'bh' and exists (select 1 from typed)
$$;

-- All that is frozen, by month, vertical and kind of cost. It stands in place of the ledger's accounts of that kind.
create or replace function private.pl_cost(p_org uuid) returns table (pid uuid, bu uuid, kind text, cost numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select d.pid, d.bu, 'other', d.cost from private.dept_pl_cost(p_org) d
  union all
  select p.id, c.bu, 'pay', c.direct_fixed + c.direct_variable + c.mid_fixed + c.mid_variable + c.support_fixed + c.support_variable + c.mgmt_fixed + c.mgmt_variable from private.payroll_cost(p_org) c join public.fiscal_periods p on p.org_id = p_org and private.month_key(p.start_date) = c.k
$$;
-- Months whose cost is complete without the ledger: payroll and non payroll are both frozen.
create or replace function private.frozen_months(p_org uuid) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id from public.fiscal_periods p
   where p.org_id = p_org and private.month_key(p.start_date) in (select s.period from public.payroll_sheets s where s.org_id = p_org and s.frozen_at is not null)
     and private.month_key(p.start_date) in (select f.fiscal_year from public.dept_cost_freezes f where f.org_id = p_org)
$$;

-- Closing a month in Month Close keeps each vertical's part; reopening lets it follow the rules again (as keep_dept_month, 029).
create or replace function private.keep_payroll_month() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_k text := private.month_key(new.start_date);
begin
  if new.status is not distinct from old.status then return new; end if;
  delete from public.payroll_closed c where c.org_id = new.org_id and c.period = v_k;
  if new.status = 'closed' and exists (select 1 from public.payroll_sheets s where s.org_id = new.org_id and s.period = v_k and s.frozen_at is not null) then
    insert into public.payroll_closed (org_id, period, business_unit_id, direct_fixed, direct_variable, mid_fixed, mid_variable, support_fixed, support_variable, mgmt_fixed, mgmt_variable) select new.org_id, v.* from private.payroll_live(new.org_id, array[v_k]) v;
  end if;
  return new;
end $$;
drop trigger if exists keep_payroll_month on public.fiscal_periods;
create trigger keep_payroll_month after update of status on public.fiscal_periods for each row execute function private.keep_payroll_month();

-- Variance Accountability and Month Close as in 029, and the months that are posted as in 028, with frozen payroll beside the
-- frozen department cost. Nothing else in them is changed.
create or replace function private.variance_figures(p_org uuid)
returns table (bu uuid, period_id uuid, label text, month_end date, posted_on date, last_month boolean, revenue numeric, revenue_aop numeric, ebitda numeric, ebitda_aop numeric, on_sample boolean, has_revenue boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with per as (
    select p.id, p.period_label, p.end_date, row_number() over (order by p.start_date) seq from public.fiscal_periods p
     where p.org_id = p_org and p.start_date >= make_date(public.fn_dept_fy_start(), 4, 1) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)
       and p.end_date < (now() at time zone 'Asia/Kolkata')::date
  ), dep as materialized (
    select d.pid, d.bu, d.kind, d.cost from private.pl_cost(p_org) d
  ), own as (
    select dep.pid, dep.bu, sum(dep.cost) cost from dep group by 1, 2
  ), led as (
    select l.business_unit_id bu, j.period_id pid,
           coalesce(sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue'), 0) rev,
           coalesce(sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and (j.period_id, private.cost_kind(c.account_name)) not in (select dep.pid, dep.kind from dep)), 0) cost,
           bool_or(c.account_type = 'revenue') has_rev, bool_or(c.account_type = 'expense') has_cost,
           bool_or(j.created_by is null) smp, min((coalesce(j.posted_at, j.created_at) at time zone 'Asia/Kolkata')::date) posted
      from public.journal_entry_lines l join public.journal_entries j on j.id = l.journal_entry_id join per on per.id = j.period_id
      join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), pl as (
    select b.business_unit_id bu, b.period_id pid,
           coalesce(sum(b.amount) filter (where c.account_type = 'revenue'), 0) rev, coalesce(sum(b.amount) filter (where c.account_type = 'expense'), 0) cost
      from public.budget_lines b join public.chart_of_accounts c on c.id = b.account_id
     where b.budget_id = (select g.id from public.budgets g where g.org_id = p_org
             and g.fiscal_year = 'FY ' || public.fn_dept_fy_start() || '-' || right((public.fn_dept_fy_start() + 1)::text, 2) order by g.created_at desc limit 1) group by 1, 2
  ), mon as (
    select per.id pid, min(led.posted) posted from per join led on led.pid = per.id group by per.id having bool_or(led.has_rev) and (bool_or(led.has_cost) or per.id in (select private.frozen_months(p_org)))
  ), top as (select max(per.seq) seq from per join mon on mon.pid = per.id)
  select u.id, per.id, per.period_label, per.end_date, mon.posted, per.seq = top.seq,
         sum(coalesce(led.rev, 0)) over w, sum(coalesce(pl.rev, 0)) over w,
         sum(coalesce(led.rev, 0) - coalesce(led.cost, 0) - coalesce(own.cost, 0)) over w, sum(coalesce(pl.rev, 0) - coalesce(pl.cost, 0)) over w,
         coalesce(bool_or(led.smp) over w, false), coalesce(led.has_rev, false) -- this month's revenue is in
    from public.business_units u cross join per cross join top
    left join mon on mon.pid = per.id left join led on led.bu = u.id and led.pid = per.id left join pl on pl.bu = u.id and pl.pid = per.id left join own on own.bu = u.id and own.pid = per.id
   where u.org_id = p_org and u.is_active and per.seq <= top.seq
  window w as (partition by u.id order by per.seq)
$$;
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
  ), dep as materialized (
    select d.pid, round(sum(d.cost) filter (where d.kind = 'other'), 2) other, round(sum(d.cost) filter (where d.kind = 'pay'), 2) pay from private.pl_cost(p_org) d group by 1
  ), led as (
    select j.period_id pid, l.business_unit_id bu, sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue') rev,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense') cost,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) = 'other') other,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) = 'pay') pay, count(*) filter (where l.business_unit_id is null)::int loose
      from public.journal_entries j join per on per.id = j.period_id join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), tot as (
    select led.pid, sum(led.rev) rev, sum(led.cost) cost, sum(led.other) other, sum(led.pay) pay, sum(led.loose)::int loose from led group by 1
  ), gap as ( -- verticals with an AOP for the month and no revenue in it
    select per.id pid, array_agg(distinct b.name) names from per
      join public.budget_lines x on x.period_id = per.id
      join (select distinct on (g.fiscal_year) g.id from public.budgets g where g.org_id = p_org order by g.fiscal_year, g.created_at desc) cur on cur.id = x.budget_id
      join public.chart_of_accounts c on c.id = x.account_id and c.account_type = 'revenue'
      join public.business_units b on b.id = x.business_unit_id and b.is_active
     where x.amount > 0 and not exists (select 1 from led where led.pid = per.id and led.bu = b.id and led.rev is not null) group by 1
  )
  select per.id, per.period_label, per.start_date, per.end_date, per.shut, per.over_, coalesce(tot.rev, 0), coalesce(tot.cost, 0) - case when dep.other is null then 0 else coalesce(tot.other, 0) - dep.other end - case when dep.pay is null then 0 else coalesce(tot.pay, 0) - dep.pay end,
         coalesce(sums.drafts, 0), coalesce(sums.unbalanced, 0), coalesce(sums.smp, 0), coalesce(tot.loose, 0), coalesce(gap.names, '{}'),
         array_remove(array[
           case when not per.over_ then 'The month has not ended' end,
           case when tot.rev is null then 'Revenue is not posted' end,
           case when tot.cost is null and (dep.other is null or dep.pay is null) then 'Cost is not posted' end,
           case when dep.other is null and exists (select 1 from public.dept_cost_lines x where x.org_id = p_org and x.fiscal_year like split_part(private.month_key(per.start_date), ' M', 1) || ' M__') then 'Department cost is not frozen' end,
           case when dep.pay is null and exists (select 1 from public.payroll_lines x where x.org_id = p_org and x.period like split_part(private.month_key(per.start_date), ' M', 1) || ' M__') then 'Payroll cost is not frozen' end,
           case when sums.smp > 0 then 'It still holds sample figures' end,
           case when sums.drafts > 0 then sums.drafts || case when sums.drafts = 1 then ' journal entry is not posted' else ' journal entries are not posted' end end,
           case when sums.unbalanced > 0 then sums.unbalanced || case when sums.unbalanced = 1 then ' journal entry does not balance' else ' journal entries do not balance' end end], null)
    from per left join sums on sums.pid = per.id left join tot on tot.pid = per.id left join gap on gap.pid = per.id left join dep on dep.pid = per.id
$$;
-- The months that have revenue in the ledger, and cost there or frozen in full, for the whole company, whoever asks.
create or replace function public.fn_posted_months() returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(x.period_id), '[]') from (
    select j.period_id from public.journal_entries j join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = (select m.org_id from public.org_members m where m.user_id = auth.uid() limit 1) and j.status = 'posted' and c.account_type in ('revenue','expense')
     group by 1 having bool_or(c.account_type = 'revenue') and (bool_or(c.account_type = 'expense') or j.period_id in (select private.frozen_months((select m.org_id from public.org_members m where m.user_id = auth.uid() limit 1))))) x
$$;

-- ---- 4. Payroll in the AOP ---------------------------------------------------
-- As in 028. The vertical's payroll is part of its own cost, and of what is approved.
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
       + (select coalesce(sum(y.fixed_inr + y.variable_inr), 0) from public.payroll_lines y
           where y.org_id = old.org_id and y.business_unit_id = old.business_unit_id and y.period = old.fiscal_year)
    into new.own_cost;
  new.operating_profit := new.committed_brokerage - new.own_cost;
  new.estimated_profit := new.operating_profit - new.overhead_cost;
  return new;
end $$;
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
      select l.business_unit_id, l.amount_inr from public.dept_cost_lines l where l.org_id = m.org_id and l.fiscal_year = p_fy and l.allocation = 'vertical'
      union all
      select y.business_unit_id, y.fixed_inr + y.variable_inr from public.payroll_lines y where y.org_id = m.org_id and y.period = p_fy and y.allocation = 'vertical') s group by 1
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
-- As in 028. Payroll in the file takes the place of the payroll AOP entered here. A file with other cost only leaves it as it is.
create or replace function public.fn_aop_load(p_fy text, p_lines jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me();
begin
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO or the Owner can load the AOP.' using errcode = '42501'; end if;
  if private.fy_start(p_fy) is distinct from make_date(public.fn_dept_fy_start(), 4, 1) then raise exception 'The AOP can be loaded for this financial year only.'; end if;
  perform private.lock_months(m.org_id); -- before the AOP, as in fn_payroll_save
  perform pg_advisory_xact_lock(hashtextextended('aop_mis ' || m.org_id::text || p_fy, 0));
  if exists (select 1 from public.budgets b where b.org_id = m.org_id and b.fiscal_year = p_fy and b.source = 'aop') then
    raise exception 'The % AOP was approved in this system. Reopen it in Board Review to change it.', p_fy;
  end if;
  perform private.check_aop_lines(m.org_id, p_lines);
  perform private.write_aop(m.org_id, p_fy, 'file', p_lines);
  if exists (select 1 from jsonb_to_recordset(p_lines) x(account text) join public.chart_of_accounts c on c.org_id = m.org_id and c.account_code = x.account and c.account_type = 'expense' and private.cost_kind(c.account_name) = 'pay') then
    delete from public.payroll_sheets where org_id = m.org_id and period = p_fy;
  elsif exists (select 1 from public.payroll_sheets s where s.org_id = m.org_id and s.period = p_fy) then
    perform private.payroll_to_mis(m.org_id, p_fy);
  end if;
  perform private.note_audit(m.org_id, 'aop.load', 'budgets', 'Loaded AOP ' || p_fy || ' from Excel', jsonb_build_object('fiscal_year', p_fy, 'lines', jsonb_array_length(p_lines)));
end $$;

-- ---- 5. Department cost during review -----------------------------------------
-- As in 032. Finance, the CFO and the Owner now also read and change a cost that is with the department's head.
create or replace function public.fn_dept_cost_save(p_department text, p_fy text, p_version integer, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; own boolean; shut text := private.dept_sheet_closed(p_fy, false); was jsonb; now_ jsonb; t0 numeric; t1 numeric;
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or x.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'Only the department can enter its own cost.'; end if;
  own := a.kind = 'dept' or (a.kind = 'finance' and p_department in ('finance','sales'));
  p_lines := private.dept_charge(a.org_id, p_department, p_lines);
  if shut is not null then raise exception '%', shut; end if;
  if own then
    insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, p_department, p_fy, 0) on conflict do nothing;
  end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.status = 'approved' then raise exception 'This cost is approved and frozen.'; end if;

  if s.status in ('submitted','hod_approved') and a.kind in ('finance','cfo') then
    if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
    if jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) = 0 then raise exception 'Keep at least one line, or send the cost back to the department.'; end if;
    select jsonb_agg(l), sum(l.amount_inr) into was, t0 from (select vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy) l;
    perform public.fn_dept_put_lines(a.org_id, p_department, p_fy, p_lines);
    select jsonb_agg(l), sum(l.amount_inr) into now_, t1 from (select vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy) l;
    update public.dept_cost_sheets set version = s.version + 1, edited_by_name = a.person, edited_at = now(), updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.edit', private.dept_label(p_department) || ' ' || private.dept_sheet_label(p_fy) || ' cost changed during review',
      jsonb_build_object('department',p_department,'fiscal_year',p_fy,'before_inr',coalesce(t0,0),'after_inr',t1,
        'removed',(select coalesce(jsonb_agg(v),'[]') from (select value v from jsonb_array_elements(was) except all select value from jsonb_array_elements(now_)) q),
        'added',(select coalesce(jsonb_agg(v),'[]') from (select value v from jsonb_array_elements(now_) except all select value from jsonb_array_elements(was)) q)));
    return s.version + 1;
  end if;

  if not own then raise exception 'Only the department can enter its own cost.'; end if;
  if s.status in ('submitted','hod_approved') then raise exception 'This cost is waiting for approval and cannot be changed.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  perform public.fn_dept_put_lines(a.org_id, p_department, p_fy, p_lines);
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  return s.version + 1;
end $$;
create or replace function public.fn_dept_cost_submit(p_department text, p_fy text, p_version integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; n integer; shut text := private.dept_sheet_closed(p_fy, true);
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or (x.kind = 'finance' and p_department in ('finance','sales')) limit 1;
  if a.org_id is null then raise exception 'Only the department can submit its own cost.'; end if;
  if shut is not null then raise exception '%', shut; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null or s.status not in ('draft','returned') then raise exception 'Only a draft or returned sheet can be submitted.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  select count(*), coalesce(sum(amount_inr),0) into n, t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if n = 0 then raise exception 'Add at least one cost line before submitting.'; end if;
  update public.dept_cost_sheets set status = case when private.dept_approver(p_department) is null then 'hod_approved' else 'submitted' end,
         submitted_by_name = a.person, submitted_at = now(), submitted_inr = t, loaded = false, edited_by_name = null, edited_at = null,
         hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, updated_at = now()
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  insert into public.dept_cost_submitted (org_id, department, fiscal_year, lines)
    select a.org_id, p_department, p_fy, jsonb_agg(jsonb_build_object('vendor_name', l.vendor_name, 'expense_head', l.expense_head, 'amount_inr', l.amount_inr, 'allocation', l.allocation,
             'business_unit_id', l.business_unit_id, 'remarks', l.remarks, 'source_key', l.source_key) order by l.sort, l.id)
      from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year = p_fy
    on conflict (org_id, department, fiscal_year) do update set lines = excluded.lines, at = now();
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.submit', private.dept_label(p_department) || ' submitted ' || private.dept_sheet_label(p_fy) || ' cost', jsonb_build_object('department',p_department,'fiscal_year',p_fy,'lines',n,'amount_inr',t));
end $$;
create or replace function public.fn_aop_dept_direct(p_fy text)
returns table (business_unit_id uuid, department text, vendor_name text, expense_head text, amount numeric, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  with seen as (
    select l.business_unit_id, l.department, l.vendor_name, l.expense_head, l.amount_inr, coalesce(s.status, 'draft') as status,
           (coalesce(s.status in ('hod_approved','approved'), false) or (s.status = 'submitted' and l.org_id in (select private.orgs_as('{owner,cfo,finance}'))) or (l.department like 'sales:%' and l.business_unit_id in (select private.own_bu_ids())))
             and l.org_id not in (select private.orgs_as('{viewer}')) as open
      from public.dept_cost_lines l
      left join public.dept_cost_sheets s on s.org_id = l.org_id and s.department = l.department and s.fiscal_year = l.fiscal_year
     where l.fiscal_year = p_fy and l.allocation = 'vertical' and l.business_unit_id is not null
       and (l.org_id in (select private.orgs_as('{owner,cfo,ceo,finance,viewer}'))
            or l.business_unit_id in (select private.own_bu_ids())
            or l.business_unit_id in (select private.md_bu_ids()))
  )
  select v.business_unit_id, v.department, case when v.open then v.vendor_name end, case when v.open then v.expense_head end, sum(v.amount_inr), v.status
    from seen v group by 1, 2, 3, 4, 6 order by 1, 2, 5 desc
$$;
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  case when fiscal_year like '% M__' then
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo') and (org_id, fiscal_year) in (select f.org_id, f.fiscal_year from public.dept_cost_freezes f))
  else
    (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
    or (department = 'sales' and (org_id, business_unit_id) in (select a.org_id, private.dept_unit(a.department) from public.fn_dept_actor() a where a.kind = 'dept'))
    or (department in ('finance','sales') and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
        and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','returned')))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
        and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned')))
  end);
drop policy if exists dept_estimates_read on public.dept_cost_estimates;
create policy dept_estimates_read on public.dept_cost_estimates for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department in ('finance','sales') and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','returned')))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned'))));
-- What was submitted is read by whoever reads the sheet.
drop policy if exists dept_submitted_read on public.dept_cost_submitted;
create policy dept_submitted_read on public.dept_cost_submitted for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department in ('finance','sales') and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','returned')))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned'))));

-- ---- Who may call what -------------------------------------------------------
do $$ declare f record; begin
  for f in select o.oid::regprocedure as sig from pg_proc o join pg_namespace n on n.oid = o.pronamespace where n.nspname = 'private' and o.proname = any (array[
      'payroll_name','aop_planned','payroll_shut','payroll_live','payroll_to_mis','payroll_cost','pl_cost','frozen_months','keep_payroll_month','variance_figures','month_books','keep_owner_figures']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
revoke all on function public.fn_payroll_save(jsonb), public.fn_payroll_shut(text[]), public.fn_payroll_freeze(text,jsonb,boolean,text), public.fn_payroll_cost(), public.fn_payroll_plan(text), public.fn_posted_months(), public.fn_aop_approve(text,jsonb), public.fn_aop_load(text,jsonb),
  public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer), public.fn_aop_dept_direct(text) from public, anon;
grant execute on function public.fn_payroll_save(jsonb), public.fn_payroll_shut(text[]), public.fn_payroll_freeze(text,jsonb,boolean,text), public.fn_payroll_cost(), public.fn_payroll_plan(text), public.fn_posted_months(), public.fn_aop_approve(text,jsonb), public.fn_aop_load(text,jsonb),
  public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer), public.fn_aop_dept_direct(text) to authenticated;
revoke all on function public.fn_payroll_cost_of(uuid) from public, anon, authenticated;
grant execute on function public.fn_payroll_cost_of(uuid) to service_role;
