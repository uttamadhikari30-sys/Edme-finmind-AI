-- Who may CHANGE what. Until now any company member could write to these 30
-- tables directly, past the screens. The rules below match what each screen
-- already allows. Reading is unchanged here; see 014.
--
--   Owner, CFO, Finance        ledger, budgets, accounts, allocation rules, masters
--   + CEO                      AOP cycle, overhead, balances, debtors, estimates
--   Owner, Finance             AOP plan lines and vertical costs, any vertical
--   Owner, CFO, CEO            approve or freeze an AOP
--   Business Head              own vertical's plan, costs, estimate, new clients
--                              and submission, and only while the plan is open

create schema if not exists private;
grant usage on schema private to authenticated;

-- Companies where the caller holds one of these roles.
create or replace function private.orgs_as(p_roles text[]) returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role::text = any (p_roles)
$$;

-- Verticals the caller heads.
create or replace function private.own_bu_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select b.id from public.business_units b
    join public.org_members m on m.org_id = b.org_id and m.user_id = auth.uid() and m.role::text = 'bh'
   where b.manager_user_id = auth.uid()
$$;

-- A vertical's plan is open until it is submitted, or the year is frozen.
create or replace function private.plan_open(p_org uuid, p_bu uuid, p_fy text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from public.aop_submissions s where s.org_id = p_org and s.business_unit_id = p_bu
                        and s.fiscal_year = p_fy and s.status in ('submitted','finance_updated','approved'))
     and not exists (select 1 from public.aop_versions v where v.org_id = p_org and v.fiscal_year = p_fy
                        and v.status in ('frozen','approved'))
$$;
revoke all on function private.orgs_as(text[]), private.own_bu_ids(), private.plan_open(uuid,uuid,text) from public, anon;
grant execute on function private.orgs_as(text[]), private.own_bu_ids(), private.plan_open(uuid,uuid,text) to authenticated;

-- Each vertical's share of company revenue. A Business Head gets only their own
-- share, so their P&L can be worked out without showing them the other rows.
create or replace function public.fn_vertical_shares() returns table (business_unit_id uuid, share numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  rev as (select l.business_unit_id as bu, sum(l.credit_amount - l.debit_amount) as amt
            from public.journal_entry_lines l
            join public.journal_entries j on j.id = l.journal_entry_id and j.status = 'posted'
            join me on me.org_id = j.org_id
            join public.chart_of_accounts c on c.id = l.account_id and c.account_type = 'revenue'
           group by 1),
  tot as (select sum(amt) as t from rev)
  select rev.bu, rev.amt / tot.t from rev, tot, me
   where tot.t > 0 and rev.bu is not null
     and (me.role <> 'bh' or rev.bu in (select private.own_bu_ids()))
$$;
revoke all on function public.fn_vertical_shares() from public, anon;
grant execute on function public.fn_vertical_shares() to authenticated;

do $$
declare
  t text; p record;
  fin  constant text := '''{owner,cfo,finance}''';
  mgmt constant text := '''{owner,cfo,ceo,finance}''';
  own  constant text := 'org_id in (select private.orgs_as(''{bh}'')) and business_unit_id in (select private.own_bu_ids())';
  r text; w text; c text;
begin
  -- Start clean on the 30 tables. bu_admin_iud (Owner / CFO manage verticals) stays.
  for p in select tablename, policyname from pg_policies
            where schemaname = 'public' and policyname <> 'bu_admin_iud' and tablename = any (array[
              'aop_versions','fx_rates','forecasts','forecast_lines','chart_of_accounts','business_units','allocation_rules',
              'allocation_rule_targets','ledger_uploads','board_reports','fiscal_periods','journal_entries','journal_entry_lines',
              'budgets','budget_lines','reconciliations','aop_statements','aop_cost_lines','le_forecast_lines','debtor_payable',
              'aop_overhead_status','aop_opening_balances','product_lines','clients','policies','aop_submissions','aop_cycles',
              'aop_plan_lines','sales_teams','branches']) loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;

  -- Tables that carry org_id: everyone in the company reads.
  foreach t in array array['aop_versions','fx_rates','forecasts','chart_of_accounts','business_units','allocation_rules','ledger_uploads',
      'board_reports','fiscal_periods','journal_entries','budgets','reconciliations','aop_statements','aop_cost_lines','le_forecast_lines',
      'debtor_payable','aop_overhead_status','aop_opening_balances','product_lines','clients','policies','aop_submissions','aop_cycles',
      'aop_plan_lines','sales_teams','branches'] loop
    execute format('create policy member_read on public.%I for select to authenticated using (org_id in (select public.user_org_ids()))', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;

  -- One group of roles does all the writing.
  foreach t in array array['fx_rates','forecasts','chart_of_accounts','allocation_rules','ledger_uploads','journal_entries','budgets',
      'reconciliations','aop_statements','product_lines','policies','sales_teams','branches',
      'board_reports','fiscal_periods','debtor_payable','aop_overhead_status','aop_opening_balances','aop_cycles'] loop
    r := case when t in ('board_reports','fiscal_periods','debtor_payable','aop_overhead_status','aop_opening_balances','aop_cycles') then mgmt else fin end;
    w := format('org_id in (select private.orgs_as(%s))', r);
    execute format('create policy role_insert on public.%I for insert to authenticated with check (%s)', t, w);
    execute format('create policy role_update on public.%I for update to authenticated using (%s) with check (%s)', t, w, w);
    execute format('create policy role_delete on public.%I for delete to authenticated using (%s)', t, w);
  end loop;

  -- Lines follow their parent.
  foreach t in array array['journal_entry_lines:journal_entry_id:journal_entries','budget_lines:budget_id:budgets',
      'forecast_lines:forecast_id:forecasts','allocation_rule_targets:rule_id:allocation_rules'] loop
    c := format('%I in (select p.id from public.%I p where p.org_id in (select ', split_part(t,':',2), split_part(t,':',3));
    w := c || format('private.orgs_as(%s)))', fin);
    r := split_part(t,':',1);
    execute format('create policy member_read on public.%I for select to authenticated using (%spublic.user_org_ids())))', r, c);
    execute format('create policy role_insert on public.%I for insert to authenticated with check (%s)', r, w);
    execute format('create policy role_update on public.%I for update to authenticated using (%s) with check (%s)', r, w, w);
    execute format('create policy role_delete on public.%I for delete to authenticated using (%s)', r, w);
    execute format('revoke all on public.%I from anon', r);
  end loop;

  -- AOP plan lines: Owner / Finance any vertical; a Business Head their own while open.
  w := format('org_id in (select private.orgs_as(''{owner,finance}'')) or (%s and private.plan_open(org_id, business_unit_id, fiscal_year))', own);
  -- Vertical costs: the same, plus mid / back office, which is management's alone.
  c := format('(category in (''hiring'',''direct'') and (%s)) or (category not in (''hiring'',''direct'') and org_id in (select private.orgs_as(%s)))', w, mgmt);
  foreach t in array array['aop_plan_lines','aop_cost_lines'] loop
    r := case when t = 'aop_plan_lines' then w else c end;
    execute format('create policy role_insert on public.%I for insert to authenticated with check (%s)', t, r);
    execute format('create policy role_update on public.%I for update to authenticated using (%s) with check (%s)', t, r, r);
    execute format('create policy role_delete on public.%I for delete to authenticated using (%s)', t, r);
  end loop;

  -- Latest estimate: management, or a Business Head for their own vertical.
  w := format('org_id in (select private.orgs_as(%s)) or (%s)', mgmt, own);
  execute format('create policy role_insert on public.le_forecast_lines for insert to authenticated with check (%s)', w);
  execute format('create policy role_update on public.le_forecast_lines for update to authenticated using (%s) with check (%s)', w, w);
  execute format('create policy role_delete on public.le_forecast_lines for delete to authenticated using (%s)', w);

  -- Clients: a Business Head may add a new one to their own vertical, nothing more.
  execute format('create policy role_insert on public.clients for insert to authenticated with check (org_id in (select private.orgs_as(%s)) or (%s and status = ''new''))', mgmt, own);
  execute format('create policy role_update on public.clients for update to authenticated using (org_id in (select private.orgs_as(%s))) with check (org_id in (select private.orgs_as(%s)))', fin, fin);
  execute format('create policy role_delete on public.clients for delete to authenticated using (org_id in (select private.orgs_as(%s)))', fin);

  -- Submissions. A Business Head can only submit: no approving, no Finance figures.
  w := format('%s and status = ''submitted'' and submitted_by = (select auth.uid()) and overhead_cost = 0 and finance_by is null and finance_at is null and decided_by is null and decided_at is null', own);
  execute format($p$create policy role_insert on public.aop_submissions for insert to authenticated with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status in ('submitted','finance_updated')) or (%s))$p$, w);
  execute format($p$create policy role_update on public.aop_submissions for update to authenticated using (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status <> 'approved')
      or (%s and status not in ('submitted','finance_updated','approved')))
    with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status in ('submitted','finance_updated')) or (%s))$p$, own, w);
end $$;

-- The year's AOP version: anyone planning may open a draft; only the board moves it on.
create policy role_insert on public.aop_versions for insert to authenticated with check (
  org_id in (select private.orgs_as('{owner,cfo,ceo}'))
  or (org_id in (select private.orgs_as('{finance,bh}')) and status = 'draft' and approved_by is null and approved_at is null));
create policy role_update on public.aop_versions for update to authenticated
  using (org_id in (select private.orgs_as('{owner,cfo,ceo}'))) with check (org_id in (select private.orgs_as('{owner,cfo,ceo}')));

-- Data Cuts setup lets Finance move a vertical to another reporting team.
create policy finance_update on public.business_units for update to authenticated
  using (org_id in (select private.orgs_as('{finance}'))) with check (org_id in (select private.orgs_as('{finance}')));
