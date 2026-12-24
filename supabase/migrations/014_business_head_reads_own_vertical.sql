-- A Business Head READS only their own vertical. The screens already filtered
-- this way; now the database does too. Every other role reads as before.
-- Apply only after the app that calls fn_vertical_shares() is live: older code
-- works out a vertical's share from rows a Business Head can no longer see.

-- Ledger entries that touch a vertical the caller heads.
create or replace function private.own_entry_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct l.journal_entry_id from public.journal_entry_lines l where l.business_unit_id in (select private.own_bu_ids())
$$;
revoke all on function private.own_entry_ids() from public, anon;
grant execute on function private.own_entry_ids() to authenticated;

do $$
declare
  t text; o text;
  company constant text := 'org_id in (select private.orgs_as(''{owner,cfo,ceo,finance,viewer}''))';
  own     constant text := 'business_unit_id in (select private.own_bu_ids())';
begin
  drop policy if exists org_all on public.policy_register;
  for t, o in select tablename, policyname from pg_policies where schemaname = 'public' and cmd = 'SELECT'
      and tablename = any (array['clients','policies','policy_register','aop_plan_lines','aop_cost_lines','le_forecast_lines','aop_submissions',
        'adjustment_entries','journal_entries','journal_entry_lines','budget_lines','forecast_lines','ledger_uploads','board_reports',
        'reconciliations','aop_statements','debtor_payable','aop_opening_balances','aop_reminder_log']) loop
    execute format('drop policy %I on public.%I', o, t);
  end loop;

  foreach t in array array['clients','policies','policy_register','aop_plan_lines','aop_cost_lines','le_forecast_lines','aop_submissions','adjustment_entries'] loop
    execute format('create policy scoped_read on public.%I for select to authenticated using (%s or %s)', t, company, own);
  end loop;
  -- Company-level records: not for Business Heads.
  foreach t in array array['ledger_uploads','board_reports','reconciliations','aop_statements','debtor_payable','aop_opening_balances','aop_reminder_log'] loop
    execute format('create policy scoped_read on public.%I for select to authenticated using (%s)', t, company);
  end loop;
  foreach t in array array['journal_entry_lines:journal_entry_id:journal_entries','budget_lines:budget_id:budgets','forecast_lines:forecast_id:forecasts'] loop
    execute format('create policy scoped_read on public.%I for select to authenticated using (%I in (select p.id from public.%I p where p.%s) or %s)',
      split_part(t,':',1), split_part(t,':',2), split_part(t,':',3), company, own);
  end loop;
end $$;
create policy scoped_read on public.journal_entries for select to authenticated using (
  org_id in (select private.orgs_as('{owner,cfo,ceo,finance,viewer}')) or id in (select private.own_entry_ids()));
