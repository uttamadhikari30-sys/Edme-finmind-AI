-- 031: A Managing Director reads the books of the verticals that report to them.
--
-- Read only. Until now they saw the plans, the clients and the shortfalls of their directors (022 to 028), and the books
-- of a vertical they run themselves. They now also see the revenue, cost, AOP, Latest Estimate and policies of the
-- verticals that report to them, one by one and together, and nothing of any other. Nobody else sees more or less than
-- before, and entering or submitting anything stays with the head of each vertical.
-- It changes no data and can run twice.

-- The verticals the caller may read: those they run, and those that report to them.
create or replace function private.my_bu_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select private.own_bu_ids() union select private.md_bu_ids()
$$;
create or replace function private.md_entry_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct l.journal_entry_id from public.journal_entry_lines l where l.business_unit_id in (select private.md_bu_ids())
$$;
revoke all on function private.my_bu_ids(), private.md_entry_ids() from public, anon;
grant execute on function private.my_bu_ids(), private.md_entry_ids() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['policy_register','policies','le_forecast_lines','adjustment_entries','journal_entry_lines','budget_lines','forecast_lines'] loop
    execute format('drop policy if exists md_read on public.%I', t);
    execute format('create policy md_read on public.%I for select to authenticated using (business_unit_id in (select private.md_bu_ids()))', t);
  end loop;
end $$;
drop policy if exists md_read on public.journal_entries;
create policy md_read on public.journal_entries for select to authenticated using (id in (select private.md_entry_ids()));

-- For the pages: which verticals those are.
create or replace function public.fn_my_verticals() returns table (id uuid, code text, name text)
language sql stable security definer set search_path = public, pg_temp as $$
  select b.id, b.code, b.name from public.business_units b where b.id in (select private.my_bu_ids()) order by b.code
$$;
revoke all on function public.fn_my_verticals() from public, anon;
grant execute on function public.fn_my_verticals() to authenticated;

-- The four functions below give a Business Head their own vertical. A Managing Director now gets each of theirs.
-- As in 028.
create or replace function public.fn_vertical_shares() returns table (business_unit_id uuid, share numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  rev as (select r.bu, r.amt from me, private.revenue_by_unit(me.org_id) r),
  tot as (select sum(amt) as t from rev)
  select rev.bu, rev.amt / tot.t from rev, tot, me
   where tot.t > 0 and rev.bu is not null
     and (me.role <> 'bh' or rev.bu in (select private.my_bu_ids()))
$$;
-- As in 029.
create or replace function public.fn_allocation_shares()
returns table (rule_id uuid, purpose text, cost_category text, pool_pct numeric, is_active boolean, business_unit_id uuid, share numeric, revenue_share numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.* from (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1) me, private.allocation_shares(me.org_id) s
   where me.role <> 'bh' or s.business_unit_id in (select private.my_bu_ids())
$$;
create or replace function public.fn_dept_month_cost()
returns table (fiscal_year text, business_unit_id uuid, direct numeric, mid numeric, support numeric, frozen boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.k, c.bu, c.direct, c.mid, c.support, c.frozen
    from (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1) me, private.dept_month_cost(me.org_id, me.role in ('owner','cfo','finance')) c
   where me.role <> 'bh' or c.bu in (select private.my_bu_ids())
$$;
create or replace function public.fn_dept_cost_approved()
returns table (fiscal_year text, allocation text, business_unit_id uuid, amount numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.fiscal_year, l.allocation,
         case when m.role::text <> 'bh' or l.business_unit_id in (select private.my_bu_ids()) then l.business_unit_id end,
         sum(l.amount_inr)
    from (select * from public.org_members where user_id = auth.uid() limit 1) m
    join public.dept_cost_sheets s on s.org_id = m.org_id and s.status = 'approved' and (s.fiscal_year not like '% M__' or m.role::text in ('owner','cfo','finance'))
    join public.dept_cost_lines l on l.org_id = s.org_id and l.department = s.department and l.fiscal_year = s.fiscal_year
   group by 1, 2, 3
$$;
