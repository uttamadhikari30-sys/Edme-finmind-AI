-- 036: the distribution fees of Retail in Variance Accountability and Month Close
--
-- Every P&L takes what Retail pays its distributors off its revenue (lib/pl/fees.ts). These two pages work out their
-- figures here and did not know of it, so their EBITDA was higher than on every other page. The rule is the same one:
--   * A fee that is posted, or is a line of the AOP, counts as it is.
--   * Where a Retail vertical has none in a month, it is the rate of the Rule Engine on the revenue of that month.
--   * Sample cost gives way to it as far as that goes. Cost that people have entered stays, and the fee comes on top.
--   * Month Close does not take a fee alone for the cost of a month.
-- Without a rate and without a posted fee every figure is what it was. Nothing that is stored is changed.

-- As in 029, with the fees as a kind of their own. The same rule as lib/pl/kinds.ts: what is spent on distributors, such as
-- a meet or a training, is a cost like any other.
create or replace function private.cost_kind(p_name text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when p_name ~* 'distribut' and p_name !~* 'meet|event|conferen|train|travel|convey|gift|market|salar|wage|staff|team|software|portal' then 'fees'
              when p_name ~* 'travel|convey' then 'travel'
              when p_name ~* 'salar|wage|payroll|bonus|incentive|gratuity|provident|\ypf\y|\yesic?\y|staff|employee|ltip' then 'pay' else 'other' end
$$;

-- What each Retail vertical pays, in percent of its revenue, in this year and the last. From the first year of the Rule
-- Engine on it is the rate kept for the coming year.
create or replace function private.fee_rates(p_org uuid) returns table (bu uuid, start integer, rate numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.id, y.start, y.rate
    from (select max(c.pct_of_rev) filter (where c.profile = 'actual') now_, max(c.pct_of_rev) filter (where c.profile = 'plan') plan
            from public.cost_config c where c.org_id = p_org and c.leaf_code = 'DIST_FEES') k
    cross join lateral (select s as start, case when s >= 2027 then coalesce(k.plan, k.now_) else k.now_ end rate from generate_series(public.fn_dept_fy_start() - 1, public.fn_dept_fy_start()) s) y
    join public.business_units b on b.org_id = p_org
    join public.reporting_units r on r.id = b.reporting_unit_id and r.org_id = p_org and r.layer::text = 'retail'
   where y.rate > 0
$$;

-- What the fee of a month adds to the cost that is there already.
create or replace function private.fee_on_top(p_revenue numeric, p_rate numeric, p_sample numeric, p_has_fee boolean) returns numeric
language sql immutable set search_path = public, pg_temp as $$
  select case when p_rate is null or coalesce(p_has_fee, false) then 0 else round(greatest(coalesce(p_revenue, 0) * p_rate / 100 - greatest(coalesce(p_sample, 0), 0), 0), 2) end
$$;

-- As in 034, with the fee.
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
  ), fee as materialized (
    select f.bu, f.rate from private.fee_rates(p_org) f where f.start = public.fn_dept_fy_start()
  ), led as (
    select l.business_unit_id bu, j.period_id pid,
           coalesce(sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue'), 0) rev,
           coalesce(sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and (j.period_id, private.cost_kind(c.account_name)) not in (select dep.pid, dep.kind from dep)), 0) cost,
           coalesce(sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and j.created_by is null and private.cost_kind(c.account_name) <> 'fees' and (j.period_id, private.cost_kind(c.account_name)) not in (select dep.pid, dep.kind from dep)), 0) sample,
           bool_or(c.account_type = 'expense' and private.cost_kind(c.account_name) = 'fees') has_fee,
           bool_or(c.account_type = 'revenue') has_rev, bool_or(c.account_type = 'expense') has_cost,
           bool_or(j.created_by is null) smp, min((coalesce(j.posted_at, j.created_at) at time zone 'Asia/Kolkata')::date) posted
      from public.journal_entry_lines l join public.journal_entries j on j.id = l.journal_entry_id join per on per.id = j.period_id
      join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), pl as (
    select b.business_unit_id bu, b.period_id pid,
           coalesce(sum(b.amount) filter (where c.account_type = 'revenue'), 0) rev, coalesce(sum(b.amount) filter (where c.account_type = 'expense'), 0) cost,
           bool_or(c.account_type = 'expense' and private.cost_kind(c.account_name) = 'fees') has_fee, bool_or(a.source is null) sample
      from public.budget_lines b join public.budgets a on a.id = b.budget_id join public.chart_of_accounts c on c.id = b.account_id
     where b.budget_id = (select g.id from public.budgets g where g.org_id = p_org
             and g.fiscal_year = 'FY ' || public.fn_dept_fy_start() || '-' || right((public.fn_dept_fy_start() + 1)::text, 2) order by g.created_at desc limit 1) group by 1, 2
  ), mon as (
    select per.id pid, min(led.posted) posted from per join led on led.pid = per.id group by per.id having bool_or(led.has_rev) and (bool_or(led.has_cost) or per.id in (select private.frozen_months(p_org)))
  ), top as (select max(per.seq) seq from per join mon on mon.pid = per.id)
  select u.id, per.id, per.period_label, per.end_date, mon.posted, per.seq = top.seq,
         sum(coalesce(led.rev, 0)) over w, sum(coalesce(pl.rev, 0)) over w,
         sum(coalesce(led.rev, 0) - coalesce(led.cost, 0) - coalesce(own.cost, 0) - private.fee_on_top(led.rev, fee.rate, led.sample, led.has_fee)) over w,
         sum(coalesce(pl.rev, 0) - coalesce(pl.cost, 0) - private.fee_on_top(pl.rev, fee.rate, case when pl.sample then pl.cost end, pl.has_fee)) over w,
         coalesce(bool_or(led.smp) over w, false), coalesce(led.has_rev, false) -- this month's revenue is in
    from public.business_units u cross join per cross join top
    left join mon on mon.pid = per.id left join led on led.bu = u.id and led.pid = per.id left join pl on pl.bu = u.id and pl.pid = per.id left join own on own.bu = u.id and own.pid = per.id left join fee on fee.bu = u.id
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
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) <> 'fees') own, bool_or(c.account_type = 'expense' and private.cost_kind(c.account_name) = 'fees') has_fee,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and j.created_by is null and not (private.cost_kind(c.account_name) = 'fees' or (private.cost_kind(c.account_name) = 'other' and dep.other is not null) or (private.cost_kind(c.account_name) = 'pay' and dep.pay is not null))) sample,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) = 'other') other,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) = 'pay') pay, count(*) filter (where l.business_unit_id is null)::int loose
      from public.journal_entries j join per on per.id = j.period_id join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id left join dep on dep.pid = per.id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), tot as (
    select led.pid, sum(led.rev) rev, coalesce(sum(led.cost), 0) + sum(private.fee_on_top(led.rev, fee.rate, led.sample, led.has_fee)) cost, sum(led.own) own, sum(led.other) other, sum(led.pay) pay, sum(led.loose)::int loose
      from led join per on per.id = led.pid left join private.fee_rates(p_org) fee on fee.bu = led.bu and fee.start = extract(year from per.start_date - interval '3 months') group by 1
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
           case when tot.own is null and (dep.other is null or dep.pay is null) then 'Cost is not posted' end,
           case when dep.other is null and exists (select 1 from public.dept_cost_lines x where x.org_id = p_org and x.fiscal_year like split_part(private.month_key(per.start_date), ' M', 1) || ' M__') then 'Department cost is not frozen' end,
           case when dep.pay is null and exists (select 1 from public.payroll_lines x where x.org_id = p_org and x.period like split_part(private.month_key(per.start_date), ' M', 1) || ' M__') then 'Payroll cost is not frozen' end,
           case when sums.smp > 0 then 'It still holds sample figures' end,
           case when sums.drafts > 0 then sums.drafts || case when sums.drafts = 1 then ' journal entry is not posted' else ' journal entries are not posted' end end,
           case when sums.unbalanced > 0 then sums.unbalanced || case when sums.unbalanced = 1 then ' journal entry does not balance' else ' journal entries do not balance' end end], null)
    from per left join sums on sums.pid = per.id left join tot on tot.pid = per.id left join gap on gap.pid = per.id left join dep on dep.pid = per.id
$$;

revoke all on function private.cost_kind(text), private.fee_rates(uuid), private.fee_on_top(numeric,numeric,numeric,boolean), private.variance_figures(uuid), private.month_books(uuid) from public, anon, authenticated;
