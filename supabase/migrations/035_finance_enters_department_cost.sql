-- 035: Finance, the CFO and the Owner enter a department's cost too
--
-- Until now next year's AOP of a department was typed by that department alone (for the Sales Team of a vertical by its
-- Business Head), and Finance, the CFO and the Owner saw it once it was submitted. Now they can enter, save and submit it
-- for any of them as well, so they read a sheet from its first draft on.
--   * The steps stay as they are: a submitted cost goes to the department's head, then to the CFO, whose approval freezes
--     it. What Finance, the CFO or the Owner submits while that head has no login goes to the CFO directly, because
--     nobody could approve it in between.
--   * Two people on one sheet: as before, the second save is refused by the version of the sheet.
--   * The audit trail says when a cost was entered or submitted for a department, with what it was before.
-- The CEO still sees a cost once the department's head has approved it. Nothing that is stored is changed.

-- Whose sheet it is, in words.
create or replace function private.dept_enters(p_department text) returns text
language sql immutable set search_path = public, pg_temp as $$ select case when p_department like 'sales:%' then 'Business Head' else 'department' end $$;

-- The department heads who can sign in. Someone who is a member of the company signs in as that, never as a head (032).
create or replace function private.dept_heads(p_org uuid) returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select distinct u.approver from public.dept_users u
   where u.org_id = p_org and u.approver is not null and u.is_active and not exists (select 1 from public.org_members m where m.user_id = u.user_id)
$$;
-- The same for the screen of Finance, the CFO and the Owner: to whom a sheet goes when they submit it.
create or replace function public.fn_dept_heads() returns setof text
language sql stable security definer set search_path = public, pg_temp as $$
  select h from public.fn_dept_actor() a cross join lateral private.dept_heads(a.org_id) h where a.kind in ('cfo','finance')
$$;

-- As in 034, and for a sheet that is not submitted yet.
create or replace function public.fn_dept_cost_save(p_department text, p_fy text, p_version integer, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; own boolean; review boolean; shut text := private.dept_sheet_closed(p_fy, false); was jsonb; now_ jsonb; t0 numeric; t1 numeric;
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or x.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'You can enter the cost of your own department only.'; end if;
  own := a.kind = 'dept' or (a.kind = 'finance' and p_department in ('finance','sales'));
  p_lines := private.dept_charge(a.org_id, p_department, p_lines);
  if shut is not null then raise exception '%', shut; end if;
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, p_department, p_fy, 0) on conflict do nothing;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.status = 'approved' then raise exception 'This cost is approved and frozen.'; end if;
  review := s.status in ('submitted','hod_approved');
  if review and a.kind = 'dept' then raise exception 'This cost is waiting for approval and cannot be changed.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  if review and jsonb_typeof(p_lines) = 'array' and jsonb_array_length(p_lines) = 0 then raise exception 'Keep at least one line, or send the cost back to the department.'; end if;

  select jsonb_agg(l), sum(l.amount_inr) into was, t0 from (select vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy order by sort, id) l;
  perform public.fn_dept_put_lines(a.org_id, p_department, p_fy, p_lines);
  select jsonb_agg(l), sum(l.amount_inr) into now_, t1 from (select vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy order by sort, id) l;
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now(), edited_by_name = case when review then a.person else edited_by_name end, edited_at = case when review then now() else edited_at end
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if review or (not own and was is distinct from now_) then
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, case when review then 'dept_cost.edit' else 'dept_cost.enter' end, private.dept_label(p_department) || ' ' || private.dept_sheet_label(p_fy) || ' cost '
        || case when review then 'changed during review' else 'entered for the ' || private.dept_enters(p_department) end,
      jsonb_build_object('department',p_department,'fiscal_year',p_fy,'before_inr',coalesce(t0,0),'after_inr',coalesce(t1,0),
        'removed',(select coalesce(jsonb_agg(v),'[]') from (select value v from jsonb_array_elements(was) except all select value from jsonb_array_elements(now_)) q),
        'added',(select coalesce(jsonb_agg(v),'[]') from (select value v from jsonb_array_elements(now_) except all select value from jsonb_array_elements(was)) q)));
  end if;
  return s.version + 1;
end $$;

-- As in 034. Finance, the CFO and the Owner submit for any department; see above for where it goes.
create or replace function public.fn_dept_cost_submit(p_department text, p_fy text, p_version integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; n integer; own boolean; v_head text := private.dept_approver(p_department); shut text := private.dept_sheet_closed(p_fy, true);
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or x.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'You can submit the cost of your own department only.'; end if;
  own := a.kind = 'dept' or (a.kind = 'finance' and p_department in ('finance','sales'));
  if shut is not null then raise exception '%', shut; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null or s.status not in ('draft','returned') then raise exception 'Only a draft or returned sheet can be submitted.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  select count(*), coalesce(sum(amount_inr),0) into n, t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if n = 0 then raise exception 'Add at least one cost line before submitting.'; end if;
  update public.dept_cost_sheets set status = case when v_head is null or (a.kind <> 'dept' and v_head not in (select private.dept_heads(a.org_id))) then 'hod_approved' else 'submitted' end,
         submitted_by_name = a.person, submitted_at = now(), submitted_inr = t, loaded = false, edited_by_name = null, edited_at = null,
         hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, updated_at = now()
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  insert into public.dept_cost_submitted (org_id, department, fiscal_year, lines)
    select a.org_id, p_department, p_fy, jsonb_agg(jsonb_build_object('vendor_name', l.vendor_name, 'expense_head', l.expense_head, 'amount_inr', l.amount_inr, 'allocation', l.allocation,
             'business_unit_id', l.business_unit_id, 'remarks', l.remarks, 'source_key', l.source_key) order by l.sort, l.id)
      from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year = p_fy
    on conflict (org_id, department, fiscal_year) do update set lines = excluded.lines, at = now();
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.submit', case when own then private.dept_label(p_department) || ' submitted ' || private.dept_sheet_label(p_fy) || ' cost'
      else private.dept_label(p_department) || ' ' || private.dept_sheet_label(p_fy) || ' cost submitted for the ' || private.dept_enters(p_department) end, jsonb_build_object('department',p_department,'fiscal_year',p_fy,'lines',n,'amount_inr',t));
end $$;

-- As in 032.
create or replace function public.fn_dept_cost_save_sheet(p_department text, p_fy text, p_version integer, p_lines jsonb, p_estimates jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; v integer; was jsonb; now_ jsonb;
begin
  if p_fy is null or p_fy !~ '^FY 20[0-9]{2}-[0-9]{2}$' then raise exception 'This year is not valid.'; end if;
  if jsonb_typeof(p_estimates) is distinct from 'array' then raise exception 'The estimates are not valid.'; end if;
  if jsonb_array_length(p_estimates) > 2000 then raise exception 'A sheet can hold up to 2,000 lines.'; end if;
  v := public.fn_dept_cost_save(p_department, p_fy, p_version, p_lines);
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or x.kind in ('finance','cfo') limit 1;
  select coalesce(jsonb_object_agg(e.line_key, e.amount_inr), '{}') into was from public.dept_cost_estimates e where e.org_id = a.org_id and e.department = p_department and e.fiscal_year = p_fy;
  delete from public.dept_cost_estimates e where e.org_id = a.org_id and e.department = p_department and e.fiscal_year = p_fy;
  insert into public.dept_cost_estimates (org_id, department, fiscal_year, line_key, from_month, amount_inr, updated_by)
  select a.org_id, p_department, p_fy, l ->> 'key', (l ->> 'from_month')::smallint, (l ->> 'amount_inr')::numeric, auth.uid() from jsonb_array_elements(p_estimates) l;
  select coalesce(jsonb_object_agg(e.line_key, e.amount_inr), '{}') into now_ from public.dept_cost_estimates e where e.org_id = a.org_id and e.department = p_department and e.fiscal_year = p_fy;
  if a.kind in ('finance','cfo') and not (a.kind = 'finance' and p_department in ('finance','sales')) and was <> now_ then
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.estimate', private.dept_label(p_department) || ' estimate for the rest of the year '
        || case when exists (select 1 from public.dept_cost_sheets s where s.org_id = a.org_id and s.department = p_department and s.fiscal_year = p_fy and s.status in ('submitted','hod_approved')) then 'changed during review' else 'entered for the ' || private.dept_enters(p_department) end,
      jsonb_build_object('department',p_department,'fiscal_year',p_fy,'before',was,'after',now_));
  end if;
  return v;
end $$;

-- As in 034. What a department charges to a vertical is shown to them with its vendor from the first draft on.
create or replace function public.fn_aop_dept_direct(p_fy text)
returns table (business_unit_id uuid, department text, vendor_name text, expense_head text, amount numeric, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  with seen as (
    select l.business_unit_id, l.department, l.vendor_name, l.expense_head, l.amount_inr, coalesce(s.status, 'draft') as status,
           (coalesce(s.status in ('hod_approved','approved'), false) or l.org_id in (select private.orgs_as('{owner,cfo,finance}')) or (l.department like 'sales:%' and l.business_unit_id in (select private.own_bu_ids())))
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

-- As in 034. Finance, the CFO and the Owner read every sheet, the CEO one that the department's head has approved.
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  case when fiscal_year like '% M__' then
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo') and (org_id, fiscal_year) in (select f.org_id, f.fiscal_year from public.dept_cost_freezes f))
  else
    (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
    or (department = 'sales' and (org_id, business_unit_id) in (select a.org_id, private.dept_unit(a.department) from public.fn_dept_actor() a where a.kind = 'dept'))
    or org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
        and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned')))
  end);
drop policy if exists dept_estimates_read on public.dept_cost_estimates;
create policy dept_estimates_read on public.dept_cost_estimates for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned'))));
drop policy if exists dept_submitted_read on public.dept_cost_submitted;
create policy dept_submitted_read on public.dept_cost_submitted for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo')
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s where s.status in ('draft','submitted','returned'))));

-- ---- Who may call what -------------------------------------------------------
revoke all on function private.dept_enters(text), private.dept_heads(uuid) from public, anon, authenticated;
revoke all on function public.fn_dept_heads(), public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer), public.fn_dept_cost_save_sheet(text,text,integer,jsonb,jsonb), public.fn_aop_dept_direct(text) from public, anon;
grant execute on function public.fn_dept_heads(), public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer), public.fn_dept_cost_save_sheet(text,text,integer,jsonb,jsonb), public.fn_aop_dept_direct(text) to authenticated;
