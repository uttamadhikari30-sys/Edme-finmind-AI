-- 021: the running year's Excel load is final, and next year's AOP starts from it.
-- 1. What Finance or the CFO loads from Excel counts in the P&L at once; no CFO
--    approval. Loading again replaces only what came from Excel, never a sheet a
--    department entered or the CFO approved by hand.
-- 2. A line of next year's AOP remembers which current-year line it came from, so
--    the comparison survives a new vendor name or expense head.
-- Safe to run twice. No existing row is changed.

alter table public.dept_cost_lines add column if not exists source_key text;

create or replace function public.fn_dept_put_lines(p_org uuid, p_department text, p_fy text, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare n integer;
begin
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'No cost lines were sent.'; end if;
  if jsonb_array_length(p_lines) > 2000 then raise exception 'A sheet can hold up to 2,000 lines.'; end if;
  if exists (select 1 from jsonb_array_elements(p_lines) l
              where l ->> 'allocation' = 'vertical'
                and not exists (select 1 from public.business_units b
                                 where b.id = nullif(l ->> 'business_unit_id','')::uuid and b.org_id = p_org)) then
    raise exception 'Choose a vertical for every line marked as a specific vertical.';
  end if;
  delete from public.dept_cost_lines where org_id = p_org and department = p_department and fiscal_year = p_fy;
  insert into public.dept_cost_lines (org_id, department, fiscal_year, sort, vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks, source_key, updated_by)
  select p_org, p_department, p_fy, x.ord::int, btrim(x.l ->> 'vendor_name'), btrim(x.l ->> 'expense_head'), (x.l ->> 'amount_inr')::numeric,
         coalesce(x.l ->> 'allocation','common'),
         case when x.l ->> 'allocation' = 'vertical' then (x.l ->> 'business_unit_id')::uuid end,
         nullif(btrim(x.l ->> 'remarks'),''), left(nullif(x.l ->> 'source_key',''),600), auth.uid()
    from jsonb_array_elements(p_lines) with ordinality x(l, ord);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.fn_dept_put_lines(uuid,text,text,jsonb) from public, anon, authenticated;

create or replace function public.fn_dept_cost_load(p_fy text, p_aop jsonb, p_actual jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; x record; d text; shut text; part jsonb; t numeric; n integer := 0; c integer;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance and the CFO can load a cost sheet.'; end if;
  if p_fy is null or p_fy like '% M__' then raise exception 'This year is not valid.'; end if;
  if substr(p_fy,4,4) is distinct from extract(year from private.dept_today() - interval '3 months')::int::text then raise exception 'Only the current year can be loaded from Excel.'; end if;
  if jsonb_typeof(p_aop) is distinct from 'array' or jsonb_typeof(p_actual) is distinct from 'array' then raise exception 'The file has no cost lines.'; end if;
  for x in select p_fy as k, p_aop as lines
           union all select p_fy || ' M' || lpad(e ->> 'month', 2, '0'), e -> 'lines' from jsonb_array_elements(p_actual) e
           order by 1 loop
    shut := private.dept_sheet_closed(x.k, true);
    if shut is not null then raise exception '%: %', private.dept_sheet_label(x.k), shut; end if;
    for d in select distinct l ->> 'department' from jsonb_array_elements(x.lines) l loop
      insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, d, x.k, 0) on conflict do nothing;
      select * into s from public.dept_cost_sheets where org_id = a.org_id and department = d and fiscal_year = x.k for update;
      if not s.loaded then
        if s.status = 'approved' then raise exception '% %: already approved and frozen. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k); end if;
        if s.status <> 'draft' or exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = d and l.fiscal_year = x.k) then
          raise exception '% %: the department has already entered this. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k);
        end if;
      end if;
      select jsonb_agg(e.l order by e.ord) into part from jsonb_array_elements(x.lines) with ordinality e(l, ord) where e.l ->> 'department' = d;
      c := public.fn_dept_put_lines(a.org_id, d, x.k, part);
      select coalesce(sum(amount_inr),0) into t from public.dept_cost_lines where org_id = a.org_id and department = d and fiscal_year = x.k;
      update public.dept_cost_sheets set status = 'approved', loaded = true, version = s.version + 1, submitted_by_name = a.person, submitted_at = now(), submitted_inr = t,
             hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, edited_by_name = null, edited_at = null, updated_at = now()
       where org_id = a.org_id and department = d and fiscal_year = x.k;
      n := n + c;
    end loop;
  end loop;
  if n = 0 then raise exception 'The file has no cost lines.'; end if;
  -- A line dropped from the file must not stay in the P&L from an earlier load.
  for s in select * from public.dept_cost_sheets q where q.org_id = a.org_id and q.loaded and split_part(q.fiscal_year, ' M', 1) = p_fy
             and not exists (select 1 from jsonb_array_elements(case when q.fiscal_year = p_fy then p_aop else
                   (select coalesce(jsonb_agg(l), '[]') from jsonb_array_elements(p_actual) e, jsonb_array_elements(e -> 'lines') l where p_fy || ' M' || lpad(e ->> 'month', 2, '0') = q.fiscal_year) end) l
                   where l ->> 'department' = q.department) for update loop
    delete from public.dept_cost_lines where org_id = a.org_id and department = s.department and fiscal_year = s.fiscal_year;
    delete from public.dept_cost_sheets where org_id = a.org_id and department = s.department and fiscal_year = s.fiscal_year;
  end loop;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.load', 'Loaded the ' || p_fy || ' cost sheet from Excel, straight into the P&L', jsonb_build_object('fiscal_year',p_fy,'lines',n,'aop_inr',(select sum((l ->> 'amount_inr')::numeric) from jsonb_array_elements(p_aop) l),'actual_months',jsonb_array_length(p_actual)));
  return n;
end $$;
revoke all on function public.fn_dept_cost_load(text,jsonb,jsonb) from public, anon;
grant execute on function public.fn_dept_cost_load(text,jsonb,jsonb) to authenticated;
