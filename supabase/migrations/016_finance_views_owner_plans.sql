-- The Business Head provides and submits the AOP; Finance only views it.
-- Finance still enters Mid Office and Support cost, and posts it on a submitted
-- plan. Replaces the plan, cost and submission write rules from 013.

do $$
declare
  t text; w text; c text;
  own constant text := 'org_id in (select private.orgs_as(''{bh}'')) and business_unit_id in (select private.own_bu_ids())';
begin
  for t, c in select tablename, policyname from pg_policies where schemaname = 'public' and policyname in ('role_insert','role_update','role_delete')
      and tablename in ('aop_plan_lines','aop_cost_lines','aop_submissions') loop
    execute format('drop policy %I on public.%I', c, t);
  end loop;

  -- Plan lines, hiring and direct cost: the Owner, or a Business Head's own while open.
  w := format('org_id in (select private.orgs_as(''{owner}'')) or (%s and private.plan_open(org_id, business_unit_id, fiscal_year))', own);
  -- Mid Office and Support cost stays with management.
  c := format('(category in (''hiring'',''direct'') and (%s)) or (category not in (''hiring'',''direct'') and org_id in (select private.orgs_as(''{owner,cfo,ceo,finance}'')))', w);
  foreach t in array array['aop_plan_lines','aop_cost_lines'] loop
    if t = 'aop_cost_lines' then w := c; end if;
    execute format('create policy role_insert on public.%I for insert to authenticated with check (%s)', t, w);
    execute format('create policy role_update on public.%I for update to authenticated using (%s) with check (%s)', t, w, w);
    execute format('create policy role_delete on public.%I for delete to authenticated using (%s)', t, w);
  end loop;

  -- Submissions: a Business Head can only submit their own; Finance can only
  -- post cost on a plan that is already submitted.
  w := format('%s and status = ''submitted'' and submitted_by = (select auth.uid()) and overhead_cost = 0 and finance_by is null and finance_at is null and decided_by is null and decided_at is null', own);
  execute format($p$create policy role_insert on public.aop_submissions for insert to authenticated with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}')) or (%s))$p$, w);
  execute format($p$create policy role_update on public.aop_submissions for update to authenticated using (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status in ('submitted','finance_updated'))
      or (%s and status not in ('submitted','finance_updated','approved')))
    with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status = 'finance_updated') or (%s))$p$, own, w);
end $$;

-- When Finance posts cost, the owner's own figures are worked out again from the
-- owner's saved plan, whatever was sent. Same sums as lib/aop/economics.ts.
create or replace function private.keep_owner_figures() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.org_id not in (select private.orgs_as('{finance}')) then return new; end if;
  new.org_id := old.org_id; new.business_unit_id := old.business_unit_id; new.fiscal_year := old.fiscal_year;
  new.stance := old.stance; new.growth_pct := old.growth_pct; new.submitted_by := old.submitted_by; new.submitted_at := old.submitted_at;
  new.decided_by := old.decided_by; new.decided_at := old.decided_at; new.decision_note := old.decision_note;
  select coalesce(sum(p.planned_premium * p.brokerage_pct * (1 + coalesce(p.irdai_pct, 0) / 100) / 100), 0) into new.committed_brokerage
    from public.aop_plan_lines p where p.org_id = old.org_id and p.business_unit_id = old.business_unit_id and p.fiscal_year = old.fiscal_year
     and (p.basis = 'renewal' or p.conversion_pct >= 60);
  select coalesce(sum(c.amount), 0) into new.own_cost from public.aop_cost_lines c
   where c.org_id = old.org_id and c.business_unit_id = old.business_unit_id and c.fiscal_year = old.fiscal_year and c.category in ('hiring','direct');
  new.operating_profit := new.committed_brokerage - new.own_cost;
  new.estimated_profit := new.operating_profit - new.overhead_cost;
  return new;
end $$;
revoke all on function private.keep_owner_figures() from public, anon;
drop trigger if exists keep_owner_figures on public.aop_submissions;
create trigger keep_owner_figures before update on public.aop_submissions for each row execute function private.keep_owner_figures();
