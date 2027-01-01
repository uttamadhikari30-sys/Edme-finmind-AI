-- 032: the Sales Team's cost is entered by the verticals.
--   1  Each vertical has a Sales Team sheet of its own, department 'sales:<vertical>'. Its Business Head fills it in
--      as a department fills in its own: next year's AOP, the months left of this year, a changed party name and an
--      expense added this year. It goes to Finance and then to the CFO, who approves it. All of it is charged to that
--      vertical, and the Business Head sees no other vertical's cost and no other department's.
--   2  'sales' keeps the Sales Team cost of no single vertical, Mid Office and Support. Finance enters it, as it
--      enters Finance's own.
--   3  This year stays where it is, under 'sales': the AOP and the actual from Excel, every month, the changed names and
--      the added expenses. A vertical's sheet shows the part that is charged to that vertical.
-- No figure that exists is changed. One empty row per vertical with Sales Team cost is added to dept_cost_sheets (4).
-- Safe to run twice.

-- ---- 1. Which sheet is whose -------------------------------------------------
-- The vertical of a Sales Team sheet; null for every other department.
create or replace function private.dept_unit(p_department text) returns uuid
language sql immutable set search_path = public, pg_temp as $$
  select substring(p_department from '^sales:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$')::uuid
$$;

do $$ declare t text; begin
  foreach t in array array['dept_cost_sheets','dept_cost_lines'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_department_check');
    execute format('alter table public.%I add constraint %I check (department in (''admin'',''marketing'',''hr'',''legal'',''it'',''strategy'',''sales'',''finance'')
      or (department ~ ''^sales:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'' and fiscal_year not like ''%% M__''))', t, t || '_department_check');
  end loop;
end $$;

-- As in 019, with 'Sales Team, <vertical>'.
create or replace function private.dept_label(p_department text) returns text
language sql stable set search_path = public, pg_temp as $$
  select case when p_department like 'sales:%' then 'Sales Team, ' || coalesce((select b.name from public.business_units b where b.id = private.dept_unit(p_department)), 'vertical')
              else case p_department when 'hr' then 'HR' when 'legal' then 'Legal & Compliance' when 'it' then 'IT' when 'strategy' then 'Research & Strategy' when 'sales' then 'Sales Team' else initcap(p_department) end end
$$;

-- The vertical that a line of this year is charged to, from its key: '…|vertical|<vertical>#1' (lib/dept-costs/model.ts),
-- or 'added|<expense>', which its months tell.
create or replace function private.dept_key_unit(p_org uuid, p_fy text, p_key text) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select case when p_key like 'added|%' then (select l.business_unit_id from public.dept_cost_lines l where l.org_id = p_org and l.department = 'sales' and l.fiscal_year like p_fy || ' M__' and l.source_key = p_key limit 1)
              else substring(p_key from '\|vertical\|([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})#[0-9]+$')::uuid end
$$;

-- Does a line charged to this vertical belong on this sheet? Each active vertical has its own Sales Team sheet; 'sales' holds the rest.
create or replace function private.dept_holds(p_org uuid, p_department text, p_unit uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select case when p_department like 'sales:%' then coalesce(p_unit = private.dept_unit(p_department), false)
              when p_department = 'sales' then not exists (select 1 from public.business_units b where b.org_id = p_org and b.id = p_unit and b.is_active)
              else true end
$$;

-- The lines as a sheet may hold them: a vertical's Sales Team sheet charges that vertical and nothing else.
create or replace function private.dept_charge(p_org uuid, p_department text, p_lines jsonb) returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_unit uuid := private.dept_unit(p_department);
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then return p_lines; end if;
  if v_unit is not null then
    return (select coalesce(jsonb_agg(e.l || jsonb_build_object('allocation', 'vertical', 'business_unit_id', v_unit) order by e.ord), '[]') from jsonb_array_elements(p_lines) with ordinality e(l, ord));
  end if;
  if p_department = 'sales' and exists (select 1 from jsonb_array_elements(p_lines) l join public.business_units b on b.id = nullif(l ->> 'business_unit_id', '')::uuid where l ->> 'allocation' = 'vertical' and b.org_id = p_org and b.is_active) then
    raise exception 'The Sales Team cost of a vertical is entered by its Business Head.';
  end if;
  return p_lines;
end $$;

-- A vertical with Sales Team cost in a year has a row for its sheet, which says that its Business Head is to submit one.
-- The row's version moves on with the figures, so that nobody saves over what they have not seen.
create or replace function private.sales_touch(p_org uuid, p_fy text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_units uuid[];
begin
  v_units := array(select b.id from public.business_units b where b.org_id = p_org and b.is_active and (
       exists (select 1 from public.dept_cost_lines l where l.org_id = p_org and l.department = 'sales' and (l.fiscal_year = p_fy or l.fiscal_year like p_fy || ' M__') and l.business_unit_id = b.id)
    or exists (select 1 from public.dept_cost_added g where g.org_id = p_org and g.department = 'sales' and g.fiscal_year = p_fy and g.business_unit_id = b.id)));
  delete from public.dept_cost_sheets s where s.org_id = p_org and s.fiscal_year = p_fy and s.department like 'sales:%' and s.loaded and private.dept_unit(s.department) <> all (v_units);
  insert into public.dept_cost_sheets as s (org_id, department, fiscal_year, version, status, loaded) select p_org, 'sales:' || u, p_fy, 1, 'approved', true from unnest(v_units) u
    on conflict (org_id, department, fiscal_year) do update set version = s.version + 1, updated_at = now();
end $$;

-- ---- 2. Who is calling -------------------------------------------------------
-- As in 019. A Business Head enters the Sales Team cost of their own verticals, one row for each.
create or replace function public.fn_dept_actor()
returns table (org_id uuid, kind text, department text, person text)
language sql stable security definer set search_path = public, pg_temp as $$
  (select m.org_id,
          case when m.role::text in ('owner','cfo') then 'cfo' else m.role::text end,
          null::text, coalesce(m.full_name, auth.jwt() ->> 'email')
     from public.org_members m
    where m.user_id = auth.uid() and m.role::text in ('owner','cfo','finance','ceo')
    limit 1)
  union all
  (select d.org_id, case when d.approver is null then 'dept' else 'hod' end, x.dep, coalesce(d.full_name, d.email)
     from public.dept_users d
     join unnest(array['admin','marketing','hr','legal','it','strategy','sales','finance']) x(dep)
       on x.dep = d.department or private.dept_approver(x.dep) = d.approver
    where d.user_id = auth.uid() and d.is_active
      and not exists (select 1 from public.org_members m where m.user_id = auth.uid()))
  union all
  (select m.org_id, 'dept', 'sales:' || b.id, coalesce(m.full_name, auth.jwt() ->> 'email')
     from public.org_members m
     join public.business_units b on b.org_id = m.org_id and b.manager_user_id = m.user_id and b.is_active
    where m.user_id = auth.uid() and m.role::text = 'bh'
    order by b.code)
$$;

-- As in 011. A Business Head is given their own verticals only.
create or replace function public.fn_dept_verticals()
returns table (id uuid, name text) language sql stable security definer set search_path = public, pg_temp as $$
  with me as materialized (select a.org_id, private.dept_unit(a.department) bu from public.fn_dept_actor() a)
  select b.id, b.name from public.business_units b
   where b.is_active and (b.org_id in (select me.org_id from me where me.bu is null) or b.id in (select me.bu from me)) order by b.name
$$;

-- As in 011. What a Business Head does here is recorded as done by a Business Head.
create or replace function public.fn_dept_audit(p_org uuid, p_person text, p_kind text, p_action text, p_summary text, p_meta jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
  values (p_org, auth.uid(), auth.jwt() ->> 'email', p_person,
          case when p_kind = 'dept' and exists (select 1 from public.org_members m where m.user_id = auth.uid() and m.role::text = 'bh') then 'bh' else p_kind end,
          p_action, 'dept_cost_sheets', p_summary, p_meta)
$$;

-- ---- 3. Who may read what ----------------------------------------------------
-- As before. In addition a Business Head reads this year's AOP, names and added expenses that are charged to their vertical (the
-- actual comes from fn_dept_year_actual), and Finance reads its own draft of 'sales'.
drop policy if exists dept_names_read on public.dept_cost_names;
create policy dept_names_read on public.dept_cost_names for select to authenticated using (
  org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
  or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department = 'sales' and (org_id, private.dept_key_unit(org_id, fiscal_year, line_key)) in (select a.org_id, private.dept_unit(a.department) from public.fn_dept_actor() a where a.kind = 'dept')));
drop policy if exists dept_added_read on public.dept_cost_added;
create policy dept_added_read on public.dept_cost_added for select to authenticated using (
  org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
  or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department = 'sales' and (org_id, business_unit_id) in (select a.org_id, private.dept_unit(a.department) from public.fn_dept_actor() a where a.kind = 'dept')));
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  case when fiscal_year like '% M__' then
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo') and (org_id, fiscal_year) in (select f.org_id, f.fiscal_year from public.dept_cost_freezes f))
  else
    (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
    or (department = 'sales' and (org_id, business_unit_id) in (select a.org_id, private.dept_unit(a.department) from public.fn_dept_actor() a where a.kind = 'dept'))
    or (department in ('finance','sales') and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
        and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                       where s.status in ('draft','submitted','returned')))
  end);
drop policy if exists dept_estimates_read on public.dept_cost_estimates;
create policy dept_estimates_read on public.dept_cost_estimates for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department in ('finance','sales') and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                     where s.status in ('draft','submitted','returned'))));

-- As in 029. A Business Head gets the Sales Team's lines of their own vertical. A figure typed for the months left of a
-- vertical's sheet divides that vertical's lines only.
create or replace function public.fn_dept_year_actual(p_fy text)
returns table (department text, fiscal_year text, sort integer, vendor_name text, expense_head text, amount_inr numeric, allocation text, business_unit_id uuid, remarks text, source_key text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as materialized (select a.org_id, a.kind, a.department, private.dept_unit(a.department) bu from public.fn_dept_actor() a),
  l as (
    select x.*, right(x.fiscal_year, 2)::int m,
           row_number() over (partition by x.department, x.fiscal_year, private.plain(x.vendor_name), private.plain(x.expense_head), x.allocation, x.business_unit_id, private.plain(x.remarks), x.source_key order by x.sort, x.id) n
      from public.dept_cost_lines x
     where x.fiscal_year like p_fy || ' M__' and exists (select 1 from me where me.org_id = x.org_id and (me.kind in ('cfo','finance','ceo') or me.department = x.department or (x.department = 'sales' and me.bu = x.business_unit_id)))
  ), top as (select x.department d, max(right(x.fiscal_year, 2)::int) m from public.dept_cost_lines x where x.org_id in (select me.org_id from me) and x.fiscal_year like p_fy || ' M__' group by 1),
  cut as (
    select split_part(e.department, ':', 1) d, private.dept_unit(e.department) bu, e.from_month::int m from public.dept_cost_estimates e where e.org_id in (select me.org_id from me) and private.fy_start(e.fiscal_year) = private.fy_start(p_fy) + interval '1 year'
    union select g.department, case when g.department = 'sales' then g.business_unit_id end, g.rest_from from public.dept_cost_added g where g.org_id in (select me.org_id from me) and g.fiscal_year = p_fy and g.rest_from is not null
  ), part as (select l.*, coalesce((select min(cut.m) - 1 from cut where cut.d = l.department and (cut.bu is null or cut.bu = l.business_unit_id) and cut.m > l.m and cut.m <= top.m), top.m) upto from l join top on top.d = l.department)
  select p.department, p_fy || ' M' || lpad(p.upto::text, 2, '0'), min(p.m * 10000 + p.sort)::int, (array_agg(p.vendor_name order by p.m))[1], (array_agg(p.expense_head order by p.m))[1], sum(p.amount_inr), p.allocation, p.business_unit_id, (array_agg(p.remarks order by p.m))[1], p.source_key
    from part p group by p.department, p.upto, private.plain(p.vendor_name), private.plain(p.expense_head), p.allocation, p.business_unit_id, private.plain(p.remarks), p.source_key, p.n
$$;

-- The last month with an actual of the Sales Team, for a Business Head: their own lines may end earlier.
create or replace function public.fn_dept_last_month(p_fy text) returns integer
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(max(right(x.fiscal_year, 2)::int), 0) from public.dept_cost_lines x
   where x.department = 'sales' and x.fiscal_year like p_fy || ' M__' and x.org_id in (select a.org_id from public.fn_dept_actor() a where private.dept_unit(a.department) is not null)
$$;

-- As in 026. A Business Head also sees the vendors on their own Sales Team sheet before it is submitted.
create or replace function public.fn_aop_dept_direct(p_fy text)
returns table (business_unit_id uuid, department text, vendor_name text, expense_head text, amount numeric, status text)
language sql stable security definer set search_path = public, pg_temp as $$
  with seen as (
    select l.business_unit_id, l.department, l.vendor_name, l.expense_head, l.amount_inr, coalesce(s.status, 'draft') as status,
           (coalesce(s.status in ('hod_approved','approved'), false) or (l.department like 'sales:%' and l.business_unit_id in (select private.own_bu_ids())))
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

-- ---- 4. Entering it ----------------------------------------------------------
-- As in 019. Finance also enters 'sales', and every line is charged as its sheet allows.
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

  if s.status = 'hod_approved' and a.kind in ('finance','cfo') then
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

  if not own then
    if s.status = 'submitted' then raise exception 'The department''s head has to approve this before it can be edited.'; end if;
    raise exception 'Only the department can enter its own cost.';
  end if;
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
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.submit', private.dept_label(p_department) || ' submitted ' || private.dept_sheet_label(p_fy) || ' cost', jsonb_build_object('department',p_department,'fiscal_year',p_fy,'lines',n,'amount_inr',t));
end $$;

-- As in 027.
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
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.estimate', private.dept_label(p_department) || ' estimate for the rest of the year changed during review',
      jsonb_build_object('department',p_department,'fiscal_year',p_fy,'before',was,'after',now_));
  end if;
  return v;
end $$;

-- As in 029. A vertical's Sales Team sheet holds the names and the added expenses of that vertical, 'sales' those of no
-- vertical; both are stored under 'sales', and neither save touches the other's.
create or replace function public.fn_dept_year_save(p_department text, p_fy text, p_version integer, p_names jsonb, p_added jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; o public.dept_cost_added; x record; v_locked integer[]; v_last integer; v_at integer[]; v_keys text[] := '{}'; v_more text[]; v_src text; v_k text;
        v_fixed numeric; v_now numeric; v_rest numeric; v_left numeric; v_old numeric; v_new numeric; v_was jsonb; v_is jsonb; v_log jsonb := '[]'; v_n integer; i integer;
        v_dept text := split_part(p_department, ':', 1);
begin
  select * into a from public.fn_dept_actor() k where (k.kind = 'dept' and k.department = p_department) or k.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'Only the department and Finance can change this year''s expenses.'; end if;
  if p_fy is distinct from split_part(private.month_key(private.dept_today()), ' M', 1) then raise exception 'Only the current year''s expenses can be changed.'; end if;
  if jsonb_typeof(p_names) is distinct from 'array' or jsonb_typeof(p_added) is distinct from 'array' then raise exception 'The changes are not valid.'; end if;
  if jsonb_array_length(p_names) > 2000 or jsonb_array_length(p_added) > 500 then raise exception 'A sheet can hold up to 2,000 lines.'; end if;
  if p_department like '%:%' and not exists (select 1 from public.business_units b where b.org_id = a.org_id and b.id = private.dept_unit(p_department) and b.is_active) then raise exception 'This vertical was not found. Reload the page to see the latest.'; end if;
  p_added := private.dept_charge(a.org_id, p_department, p_added);
  perform private.dept_check_charge(a.org_id, p_added);
  perform private.lock_months(a.org_id);
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version, status, loaded) values (a.org_id, p_department, p_fy, 0, 'approved', true) on conflict do nothing;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.version <> p_version or exists (select 1 from jsonb_array_elements(p_names) e where not private.dept_holds(a.org_id, p_department, private.dept_key_unit(a.org_id, p_fy, e ->> 'key'))) then
    raise exception 'Someone else has changed this sheet. Reload the page to see the latest.';
  end if;

  select coalesce(jsonb_object_agg(n.line_key, n.vendor_name), '{}') into v_was from public.dept_cost_names n where n.org_id = a.org_id and n.department = v_dept and n.fiscal_year = p_fy
     and private.dept_holds(a.org_id, p_department, private.dept_key_unit(a.org_id, p_fy, n.line_key));
  delete from public.dept_cost_names n where n.org_id = a.org_id and n.department = v_dept and n.fiscal_year = p_fy
     and private.dept_holds(a.org_id, p_department, private.dept_key_unit(a.org_id, p_fy, n.line_key)) and not exists (select 1 from jsonb_array_elements(p_names) e where e ->> 'key' = n.line_key);
  insert into public.dept_cost_names as n (org_id, department, fiscal_year, line_key, vendor_name, by_name, updated_by)
  select a.org_id, v_dept, p_fy, e ->> 'key', btrim(e ->> 'vendor_name'), a.person, auth.uid() from jsonb_array_elements(p_names) e
  on conflict (org_id, department, fiscal_year, line_key) do update set vendor_name = excluded.vendor_name, by_name = excluded.by_name, updated_by = excluded.updated_by, updated_at = now()
   where n.vendor_name <> excluded.vendor_name;
  select coalesce(jsonb_object_agg(n.line_key, n.vendor_name), '{}') into v_is from public.dept_cost_names n where n.org_id = a.org_id and n.department = v_dept and n.fiscal_year = p_fy
     and private.dept_holds(a.org_id, p_department, private.dept_key_unit(a.org_id, p_fy, n.line_key));
  select coalesce(jsonb_agg(jsonb_build_object('line', q.k, 'before', v_was ->> q.k, 'after', v_is ->> q.k)), '[]') into v_log
    from (select jsonb_object_keys(v_was || v_is) k) q where v_was ->> q.k is distinct from v_is ->> q.k;
  v_n := jsonb_array_length(v_log);

  v_locked := private.dept_locked(a.org_id, p_fy);
  select coalesce(max(right(l.fiscal_year, 2)::int), 0) into v_last from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__';

  for o in select d.* from public.dept_cost_added d where d.org_id = a.org_id and d.department = v_dept and d.fiscal_year = p_fy and private.dept_holds(a.org_id, p_department, d.business_unit_id)
              and not exists (select 1 from jsonb_array_elements(p_added) e where (e ->> 'id')::uuid = d.id) loop
    v_src := 'added|' || o.id;
    if exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and l.amount_inr > 0 and right(l.fiscal_year, 2)::int = any (v_locked)) then
      raise exception '% is in a frozen month, so it cannot be removed.', o.vendor_name;
    end if;
    with gone as (delete from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and right(l.fiscal_year, 2)::int <> all (v_locked) returning l.fiscal_year)
    select array_agg(gone.fiscal_year) into v_more from gone;
    v_keys := v_keys || coalesce(v_more, '{}');
    delete from public.dept_cost_added where id = o.id;
    v_log := v_log || jsonb_build_object('removed', o.vendor_name, 'head', o.expense_head);
  end loop;

  for x in select (e.l ->> 'id')::uuid id, btrim(e.l ->> 'vendor_name') vendor, btrim(e.l ->> 'expense_head') head, e.l ->> 'allocation' alloc, nullif(e.l ->> 'business_unit_id', '')::uuid bu, nullif(btrim(e.l ->> 'remarks'), '') remarks,
                  round(coalesce((e.l ->> 'ytd_inr')::numeric, 0), 2) ytd, round((e.l ->> 'rest_inr')::numeric, 2) rest, (e.l ->> 'rest_from')::int rest_from, e.l
             from jsonb_array_elements(p_added) with ordinality e(l, ord) order by e.ord loop
    v_src := 'added|' || x.id;
    if x.ytd not between 0 and 1000000000000 then raise exception '%: enter a valid cost.', x.vendor; end if;
    select * into o from public.dept_cost_added d where d.id = x.id;
    if o.id is not null and ((o.org_id, o.department, o.fiscal_year) is distinct from (a.org_id, v_dept, p_fy) or not private.dept_holds(a.org_id, p_department, o.business_unit_id)) then raise exception 'This expense was not found. Reload the page to see the latest.'; end if;
    select coalesce(sum(l.amount_inr) filter (where right(l.fiscal_year, 2)::int = any (v_locked)), 0), coalesce(sum(l.amount_inr), 0) into v_fixed, v_now
      from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src;
    if v_fixed > 0 and (private.plain(o.expense_head), o.allocation, o.business_unit_id) is distinct from (private.plain(x.head), x.alloc, x.bu) then
      raise exception '% is in a frozen month. Its expense head and the vertical it is charged to cannot be changed.', o.vendor_name;
    end if;
    insert into public.dept_cost_added as d (id, org_id, department, fiscal_year, vendor_name, expense_head, allocation, business_unit_id, remarks, rest_inr, rest_from, by_name, updated_by)
    values (x.id, a.org_id, v_dept, p_fy, x.vendor, x.head, x.alloc, x.bu, x.remarks, x.rest, case when x.rest is not null then x.rest_from end, a.person, auth.uid())
    on conflict (id) do update set vendor_name = excluded.vendor_name, expense_head = excluded.expense_head, allocation = excluded.allocation, business_unit_id = excluded.business_unit_id, remarks = excluded.remarks,
      rest_inr = excluded.rest_inr, rest_from = excluded.rest_from, by_name = excluded.by_name, updated_by = excluded.updated_by, updated_at = now()
     where (d.vendor_name, d.expense_head, d.allocation, d.business_unit_id, d.remarks, d.rest_inr, d.rest_from) is distinct from (excluded.vendor_name, excluded.expense_head, excluded.allocation, excluded.business_unit_id, excluded.remarks, excluded.rest_inr, excluded.rest_from);
    get diagnostics i = row_count;
    if i > 0 or x.ytd <> v_now then
      v_log := v_log || jsonb_build_object('expense', x.vendor, 'head', x.head, 'new', o.id is null, 'before', case when o.id is not null then jsonb_build_object('vendor', o.vendor_name, 'head', o.expense_head, 'charged', coalesce(o.business_unit_id::text, o.allocation), 'actual_inr', v_now, 'rest_inr', o.rest_inr) end,
        'after', jsonb_build_object('charged', coalesce(x.bu::text, x.alloc), 'actual_inr', x.ytd, 'rest_inr', x.rest));
    end if;
    if x.ytd <> v_now then
      if v_last = 0 then raise exception '%: no actual is recorded for this year yet. Enter the cost under the months left.', x.vendor; end if;
      v_rest := x.ytd - v_fixed;
      if v_rest < 0 then raise exception '%: the frozen months already hold ₹%, so its actual cannot be lower.', x.vendor, trim(to_char(v_fixed, 'FM99,99,99,99,99,990')); end if;
      v_at := case when v_now > v_fixed
        then array(select right(l.fiscal_year, 2)::int from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and l.amount_inr > 0 and right(l.fiscal_year, 2)::int <> all (v_locked) order by 1)
        else array(select g from generate_series(1, v_last) g where g <> all (v_locked) order by 1) end;
      if cardinality(v_at) = 0 then raise exception '%: every month up to % is frozen. Enter the cost under the months left.', x.vendor, private.month_name(p_fy || ' M' || lpad(v_last::text, 2, '0')); end if;
      v_left := v_rest;
      for i in 1 .. cardinality(v_at) loop
        v_k := p_fy || ' M' || lpad(v_at[i]::text, 2, '0');
        select coalesce(sum(l.amount_inr), 0) into v_old from public.dept_cost_lines l where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year = v_k and l.source_key = v_src;
        v_new := case when i = cardinality(v_at) then v_left when v_now > v_fixed then least(v_left, round(v_old * v_rest / (v_now - v_fixed), 2)) else least(v_left, round(v_rest / cardinality(v_at), 2)) end;
        v_left := v_left - v_new;
        perform private.dept_put_month(a.org_id, v_dept, v_k, v_src, x.l, v_new);
        v_keys := v_keys || v_k;
      end loop;
    end if;
    with same as (update public.dept_cost_lines l set vendor_name = x.vendor, expense_head = x.head, allocation = x.alloc, business_unit_id = x.bu, remarks = x.remarks, updated_by = auth.uid(), updated_at = now()
      where l.org_id = a.org_id and l.department = v_dept and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and right(l.fiscal_year, 2)::int <> all (v_locked)
        and (l.vendor_name, l.expense_head, l.allocation, l.business_unit_id, l.remarks) is distinct from (x.vendor, x.head, x.alloc, x.bu, x.remarks) returning l.fiscal_year)
    select array_agg(same.fiscal_year) into v_more from same;
    v_keys := v_keys || coalesce(v_more, '{}');
  end loop;

  if v_log = '[]' then return s.version; end if;
  perform private.dept_touch(a.org_id, v_dept, v_keys);
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  i := jsonb_array_length(v_log) - v_n;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.year', private.dept_label(p_department) || ' ' || p_fy || ' expenses changed: '
      || concat_ws(', ', case when v_n > 0 then v_n || case when v_n = 1 then ' party name' else ' party names' end end, case when i > 0 then i || case when i = 1 then ' added expense' else ' added expenses' end end),
    jsonb_build_object('department', p_department, 'fiscal_year', p_fy, 'changes', v_log));
  return s.version + 1;
end $$;

-- As in 029, for the whole Sales Team at once.
create or replace function public.fn_dept_months_save(p_department text, p_fy text, p_versions jsonb, p_cells jsonb, p_new jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; x record; c record; v_k text; v_shut text; v_have integer; v_was numeric; v_keys text[] := '{}'; v_log jsonb := '[]'; v_sum numeric;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance, the CFO and the Owner can edit the monthly expenses.'; end if;
  if private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
  if p_department like '%:%' then raise exception 'The monthly expenses are kept for the whole Sales Team.'; end if;
  if jsonb_typeof(p_versions) is distinct from 'object' or jsonb_typeof(p_cells) is distinct from 'array' or jsonb_typeof(p_new) is distinct from 'array' then raise exception 'The changes are not valid.'; end if;
  if jsonb_array_length(p_cells) + jsonb_array_length(p_new) = 0 then raise exception 'There is nothing to save.'; end if;
  if jsonb_array_length(p_cells) > 10000 or jsonb_array_length(p_new) > 500 then raise exception 'Too many changes at once. Save them in parts.'; end if;
  perform private.dept_check_charge(a.org_id, p_new || coalesce((select jsonb_agg(e) from jsonb_array_elements(p_cells) e where e ->> 'id' is null), '[]'));
  perform private.lock_months(a.org_id);
  for x in select distinct (u.e ->> 'month')::int m from (select jsonb_array_elements(p_cells) e union all select jsonb_array_elements(q -> 'months') from jsonb_array_elements(p_new) q) u order by 1 loop
    v_k := p_fy || ' M' || lpad(x.m::text, 2, '0');
    v_shut := private.dept_month_shut(a.org_id, v_k);
    if v_shut is not null then raise exception '%', v_shut; end if;
    select q.version into v_have from public.dept_cost_sheets q where q.org_id = a.org_id and q.department = p_department and q.fiscal_year = v_k for update;
    if coalesce(v_have, 0) <> coalesce((p_versions ->> x.m::text)::int, 0) then raise exception 'Someone else has changed %. Reload the page to see the latest.', private.month_name(v_k); end if;
    v_keys := v_keys || v_k; v_have := null;
  end loop;

  for x in select (e ->> 'month')::int m, (e ->> 'id')::uuid id, nullif(e ->> 'key', '') src, round((e ->> 'amount_inr')::numeric, 2) amt, e from jsonb_array_elements(p_cells) e loop
    v_k := p_fy || ' M' || lpad(x.m::text, 2, '0');
    if x.amt is null or x.amt not between 0 and 1000000000000 then raise exception 'Enter a valid cost for %.', private.month_name(v_k); end if;
    if x.id is not null then
      select l.amount_inr, l.vendor_name, l.expense_head into c from public.dept_cost_lines l where l.id = x.id and l.org_id = a.org_id and l.department = p_department and l.fiscal_year = v_k;
      if not found then raise exception 'Someone else has changed %. Reload the page to see the latest.', private.month_name(v_k); end if;
      update public.dept_cost_lines set amount_inr = x.amt, updated_by = auth.uid(), updated_at = now() where id = x.id;
      v_log := v_log || jsonb_build_object('month', private.month_name(v_k), 'vendor', c.vendor_name, 'head', c.expense_head, 'before', c.amount_inr, 'after', x.amt);
    else
      select coalesce(sum(l.amount_inr), 0) into v_was from public.dept_cost_lines l where x.src is not null and l.org_id = a.org_id and l.department = p_department and l.fiscal_year = v_k and l.source_key = left(x.src, 600);
      perform private.dept_put_month(a.org_id, p_department, v_k, left(x.src, 600), x.e, x.amt);
      v_log := v_log || jsonb_build_object('month', private.month_name(v_k), 'vendor', x.e ->> 'vendor_name', 'head', x.e ->> 'expense_head', 'before', v_was, 'after', x.amt);
    end if;
  end loop;

  for x in select (e ->> 'id')::uuid id, e from jsonb_array_elements(p_new) e loop
    insert into public.dept_cost_added (id, org_id, department, fiscal_year, vendor_name, expense_head, allocation, business_unit_id, remarks, by_name, updated_by)
    values (x.id, a.org_id, p_department, p_fy, btrim(x.e ->> 'vendor_name'), btrim(x.e ->> 'expense_head'), x.e ->> 'allocation', nullif(x.e ->> 'business_unit_id', '')::uuid, nullif(btrim(x.e ->> 'remarks'), ''), a.person, auth.uid());
    v_sum := 0;
    for c in select (e ->> 'month')::int m, round((e ->> 'amount_inr')::numeric, 2) amt from jsonb_array_elements(x.e -> 'months') e loop
      v_k := p_fy || ' M' || lpad(c.m::text, 2, '0');
      if c.amt is null or c.amt not between 0 and 1000000000000 then raise exception 'Enter a valid cost for %.', private.month_name(v_k); end if;
      perform private.dept_put_month(a.org_id, p_department, v_k, 'added|' || x.id, x.e, c.amt);
      v_sum := v_sum + c.amt;
    end loop;
    if v_sum = 0 then raise exception '%: enter the cost of at least one month.', x.e ->> 'vendor_name'; end if;
    v_log := v_log || jsonb_build_object('added', x.e ->> 'vendor_name', 'head', x.e ->> 'expense_head', 'amount_inr', v_sum);
  end loop;

  perform private.dept_touch(a.org_id, p_department, v_keys, array(select p_fy || ' M' || lpad(e ->> 'month', 2, '0') from jsonb_array_elements(p_cells) e), a.person);
  -- The yearly sheet shows these figures too: whoever has it open must see them before saving over them.
  insert into public.dept_cost_sheets as s (org_id, department, fiscal_year, version, status, loaded) values (a.org_id, p_department, p_fy, 1, 'approved', true)
    on conflict (org_id, department, fiscal_year) do update set version = s.version + 1, updated_at = now();
  if p_department = 'sales' then perform private.sales_touch(a.org_id, p_fy); end if;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.months', private.dept_label(p_department) || ' monthly expenses changed: ' || jsonb_array_length(v_log) || case when jsonb_array_length(v_log) = 1 then ' figure' else ' figures' end,
    jsonb_build_object('department', p_department, 'fiscal_year', p_fy, 'changes', v_log));
  return (select coalesce(jsonb_object_agg(right(s.fiscal_year, 2)::int, s.version), '{}') from public.dept_cost_sheets s where s.org_id = a.org_id and s.department = p_department and s.fiscal_year = any (v_keys));
end $$;

-- As in 029. The file holds the whole Sales Team; it is not taken once the Business Heads have entered that year's AOP.
create or replace function public.fn_dept_cost_load(p_fy text, p_aop jsonb, p_actual jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; x record; d text; shut text; part jsonb; keep jsonb; t numeric; n integer := 0; c integer; v_locked integer[]; v_typed integer[]; v_given integer;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance and the CFO can load a cost sheet.'; end if;
  if p_fy is null or p_fy like '% M__' then raise exception 'This year is not valid.'; end if;
  if substr(p_fy,4,4) is distinct from extract(year from private.dept_today() - interval '3 months')::int::text then raise exception 'Only the current year can be loaded from Excel.'; end if;
  if jsonb_typeof(p_aop) is distinct from 'array' or jsonb_typeof(p_actual) is distinct from 'array' then raise exception 'The file has no cost lines.'; end if;
  perform private.lock_months(a.org_id);
  v_locked := private.dept_locked(a.org_id, p_fy);
  v_typed := array(select distinct right(q.fiscal_year, 2)::int from public.dept_cost_sheets q where q.org_id = a.org_id and q.fiscal_year like p_fy || ' M__' and q.edited_at is not null
                      and not exists (select 1 from jsonb_array_elements(p_actual) e where (e ->> 'month')::int = right(q.fiscal_year, 2)::int));

  -- A frozen month keeps the name the expense had then. When that is another one, its present name is noted, so that it stays with the file's line.
  with gone as (
    delete from public.dept_cost_added g where g.org_id = a.org_id and g.fiscal_year = p_fy and exists (
      select 1 from (select jsonb_array_elements(p_aop) l union all select jsonb_array_elements(e -> 'lines') from jsonb_array_elements(p_actual) e) f
       where f.l ->> 'department' = g.department and private.plain(f.l ->> 'vendor_name') = private.plain(g.vendor_name) and private.plain(f.l ->> 'expense_head') = private.plain(g.expense_head)
         and f.l ->> 'allocation' = g.allocation and nullif(f.l ->> 'business_unit_id', '')::uuid is not distinct from g.business_unit_id) returning g.*
  ), noted as (
    insert into public.dept_cost_names (org_id, department, fiscal_year, line_key, vendor_name, by_name, updated_by)
    select g.org_id, g.department, g.fiscal_year, 'added|' || g.id, g.vendor_name, a.person, auth.uid() from gone g
     where exists (select 1 from public.dept_cost_lines l where l.org_id = g.org_id and l.department = g.department and l.fiscal_year like p_fy || ' M__' and l.source_key = 'added|' || g.id
                      and right(l.fiscal_year, 2)::int = any (v_locked) and private.plain(l.vendor_name) <> private.plain(g.vendor_name))
  ) select count(*) into v_given from gone;

  for x in select p_fy as k, p_aop as lines
           union all select p_fy || ' M' || lpad(e ->> 'month', 2, '0'), e -> 'lines' from jsonb_array_elements(p_actual) e
           order by 1 loop
    shut := case when x.k like '% M__' then private.dept_month_shut(a.org_id, x.k) else private.dept_sheet_closed(x.k, true) end;
    if shut is not null then raise exception '%', shut; end if;
    for d in select distinct l ->> 'department' from jsonb_array_elements(x.lines) l loop
      insert into public.dept_cost_sheets (org_id, department, fiscal_year, version, status, loaded) values (a.org_id, d, x.k, 0, case when x.k like '% M__' then 'approved' else 'draft' end, x.k like '% M__') on conflict do nothing;
      select * into s from public.dept_cost_sheets where org_id = a.org_id and department = d and fiscal_year = x.k for update;
      if d = 'sales' and x.k not like '% M__' and exists (select 1 from public.dept_cost_sheets q where q.org_id = a.org_id and q.department like 'sales:%' and q.fiscal_year = x.k and not q.loaded
           and (q.status <> 'draft' or exists (select 1 from public.dept_cost_lines l where l.org_id = q.org_id and l.department = q.department and l.fiscal_year = q.fiscal_year))) then
        raise exception '% %: the Business Heads have already entered this. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k);
      end if;
      if not s.loaded and x.k not like '% M__' then
        if s.status = 'approved' then raise exception '% %: already approved and frozen. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k); end if;
        if s.status <> 'draft' or exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = d and l.fiscal_year = x.k) then
          raise exception '% %: the department has already entered this. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k);
        end if;
      end if;
      select jsonb_agg(e.l order by e.ord) into part from jsonb_array_elements(x.lines) with ordinality e(l, ord) where e.l ->> 'department' = d;
      select coalesce(jsonb_agg(to_jsonb(l) order by l.sort, l.id), '[]') into keep from public.dept_cost_lines l join public.dept_cost_added g on 'added|' || g.id = l.source_key and g.org_id = l.org_id
       where l.org_id = a.org_id and l.department = d and l.fiscal_year = x.k;
      c := public.fn_dept_put_lines(a.org_id, d, x.k, part || keep);
      select coalesce(sum(amount_inr),0) into t from public.dept_cost_lines where org_id = a.org_id and department = d and fiscal_year = x.k;
      update public.dept_cost_sheets set status = 'approved', loaded = true, version = s.version + 1, submitted_by_name = a.person, submitted_at = now(), submitted_inr = t,
             hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, edited_by_name = null, edited_at = null, updated_at = now()
       where org_id = a.org_id and department = d and fiscal_year = x.k;
      n := n + c - jsonb_array_length(keep);
    end loop;
  end loop;
  if n = 0 then raise exception 'The file has no cost lines.'; end if;
  -- A line dropped from the file must not stay in the P&L from an earlier load.
  for s in select * from public.dept_cost_sheets q where q.org_id = a.org_id and q.loaded and split_part(q.fiscal_year, ' M', 1) = p_fy and q.department not like '%:%'
             and (q.fiscal_year = p_fy or right(q.fiscal_year, 2)::int <> all (v_locked || v_typed))
             and not exists (select 1 from jsonb_array_elements(case when q.fiscal_year = p_fy then p_aop else
                   (select coalesce(jsonb_agg(l), '[]') from jsonb_array_elements(p_actual) e, jsonb_array_elements(e -> 'lines') l where p_fy || ' M' || lpad(e ->> 'month', 2, '0') = q.fiscal_year) end) l
                   where l ->> 'department' = q.department) for update loop
    delete from public.dept_cost_lines l where l.org_id = a.org_id and l.department = s.department and l.fiscal_year = s.fiscal_year
       and not exists (select 1 from public.dept_cost_added g where g.org_id = l.org_id and 'added|' || g.id = l.source_key);
    if exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = s.department and l.fiscal_year = s.fiscal_year) or (s.fiscal_year = p_fy and s.version > 0) then
      update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = s.department and fiscal_year = s.fiscal_year;
    else
      delete from public.dept_cost_sheets where org_id = a.org_id and department = s.department and fiscal_year = s.fiscal_year;
    end if;
  end loop;
  perform private.sales_touch(a.org_id, p_fy);
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.load', 'Loaded the ' || p_fy || ' cost sheet from Excel', jsonb_build_object('fiscal_year',p_fy,'lines',n,'aop_inr',(select sum((l ->> 'amount_inr')::numeric) from jsonb_array_elements(p_aop) l),'actual_months',jsonb_array_length(p_actual),'frozen_months',to_jsonb(v_locked),'added_now_in_file',v_given));
  return n;
end $$;

-- The rows of this year's sheets, for every vertical that has Sales Team cost now.
do $$ declare o uuid; begin
  for o in select distinct l.org_id from public.dept_cost_lines l where l.department = 'sales' loop
    perform private.sales_touch(o, split_part(private.month_key(private.dept_today()), ' M', 1));
  end loop;
end $$;

-- ---- Who may call what -------------------------------------------------------
revoke all on function private.dept_unit(text), private.dept_label(text), private.dept_key_unit(uuid,text,text), private.dept_holds(uuid,text,uuid), private.dept_charge(uuid,text,jsonb), private.sales_touch(uuid,text) from public, anon, authenticated;
grant execute on function private.dept_unit(text), private.dept_key_unit(uuid,text,text) to authenticated; -- the read rules above
revoke all on function public.fn_dept_last_month(text), public.fn_dept_verticals() from public, anon;
grant execute on function public.fn_dept_last_month(text), public.fn_dept_verticals() to authenticated;
revoke all on function public.fn_dept_audit(uuid,text,text,text,text,jsonb) from public, anon, authenticated;
