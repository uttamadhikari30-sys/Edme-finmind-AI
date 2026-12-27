-- A cost that a department marks direct to a vertical counts in that vertical's AOP as
-- soon as it is saved. A Business Head sees it for their own vertical, a Managing Director
-- for the verticals that report to them, and the company roles for all of them.
-- Until the department's head has approved it, only the amount per department is given,
-- so vendors and expense heads stay with the department as before (migration 017).

create or replace function public.fn_aop_dept_direct(p_fy text)
returns table (business_unit_id uuid, department text, vendor_name text, expense_head text, amount numeric, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  with seen as (
    select l.business_unit_id, l.department, l.vendor_name, l.expense_head, l.amount_inr, coalesce(s.status, 'draft') as status,
           coalesce(s.status in ('hod_approved','approved'), false)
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
revoke all on function public.fn_aop_dept_direct(text) from public, anon;
grant execute on function public.fn_aop_dept_direct(text) to authenticated;

-- When Finance posts cost, the vertical's own cost is worked out again with it.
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
  select (select coalesce(sum(c.amount), 0) from public.aop_cost_lines c
           where c.org_id = old.org_id and c.business_unit_id = old.business_unit_id and c.fiscal_year = old.fiscal_year and c.category in ('hiring','direct'))
       + (select coalesce(sum(l.amount_inr), 0) from public.dept_cost_lines l
           where l.org_id = old.org_id and l.business_unit_id = old.business_unit_id and l.fiscal_year = old.fiscal_year and l.allocation = 'vertical')
    into new.own_cost;
  new.operating_profit := new.committed_brokerage - new.own_cost;
  new.estimated_profit := new.operating_profit - new.overhead_cost;
  return new;
end $$;
