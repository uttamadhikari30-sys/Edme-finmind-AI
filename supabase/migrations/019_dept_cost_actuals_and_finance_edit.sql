-- Department costs: three sheets, Finance and CFO editing, Sales Team, and loading
-- the year's cost sheet from Excel.
--
-- 1. Three sheets instead of last / current / next year:
--      Current Year AOP      one amount per vendor for the year   'FY 2026-27'
--      Current Year Actual   one amount per vendor per month      'FY 2026-27 M01' (April) .. 'M12' (March)
--      Next Year AOP         one amount per vendor for the year   'FY 2027-28'
--    fiscal_year on a sheet or line is that key. Each actual month is a sheet of
--    its own, so it is submitted, approved and frozen by itself.
--    The upload of last year's expenses is removed.
-- 2. Finance and the CFO can edit a cost that has reached them. Once a cost has reached them, Finance and the CFO can send it back or edit it
-- themselves: change, add or remove lines. It stays with them until the CFO
-- approves. What the department submitted and who changed it is kept.

-- 3. Sales Team is a department. Like Finance it has no head step.
-- 4. Finance loads the running year's cost sheet once (fn_dept_cost_load).

do $$ declare t text; begin
  foreach t in array array['dept_users','dept_cost_sheets','dept_cost_lines'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_department_check');
    execute format('alter table public.%I add constraint %I check (department in (''admin'',''marketing'',''hr'',''legal'',''it'',''strategy'',''sales'',''finance''))', t, t || '_department_check');
  end loop;
end $$;
-- As before, with Sales Team in the list.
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
$$;
create or replace function private.dept_label(p_department text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case p_department when 'hr' then 'HR' when 'legal' then 'Legal & Compliance' when 'it' then 'IT' when 'strategy' then 'Research & Strategy' when 'sales' then 'Sales Team' else initcap(p_department) end
$$;
do $$ declare t text; begin
  foreach t in array array['dept_cost_sheets','dept_cost_lines'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_fiscal_year_check');
    execute format('alter table public.%I add constraint %I check (fiscal_year ~ ''^FY 20[0-9]{2}-[0-9]{2}( M(0[1-9]|1[0-2]))?$'')', t, t || '_fiscal_year_check');
  end loop;
end $$;
drop function if exists public.fn_dept_cost_load_history(text,jsonb);

create or replace function private.dept_today() returns date
language sql stable set search_path = public, pg_temp as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- 'FY 2026-27 M09' -> 'December 2026 actual'; 'FY 2026-27' -> 'FY 2026-27 AOP'.
create or replace function private.dept_sheet_label(p_fy text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when p_fy like '% M__' then (array['April','May','June','July','August','September','October','November','December','January','February','March'])[right(p_fy,2)::int]
                || ' ' || (substr(p_fy,4,4)::int + case when right(p_fy,2)::int > 9 then 1 else 0 end) || ' actual'
              else p_fy || ' AOP' end
$$;

-- Why a sheet cannot be worked on now, or null when it can. An unfinished month
-- can be filled in but not submitted. Last year's months stay open until 30 June.
create or replace function private.dept_sheet_closed(p_fy text, p_submit boolean) returns text
language plpgsql stable set search_path = public, pg_temp as $$
declare t date := private.dept_today(); y integer := extract(year from t - interval '3 months'); cur integer := extract(month from t - interval '3 months'); m integer; fy integer;
begin
  if p_fy is null or p_fy !~ '^FY 20[0-9]{2}-[0-9]{2}( M(0[1-9]|1[0-2]))?$' then return 'This year is not valid.'; end if;
  fy := substr(p_fy,4,4)::int;
  if substr(p_fy,9,2)::int <> (fy + 1) % 100 then return 'This year is not valid.'; end if;
  if p_fy not like '% M__' then
    return case when fy not in (y, y + 1) then 'AOP cost can be entered for the current year and next year only.' end;
  end if;
  m := right(p_fy,2)::int;
  if fy = y - 1 then return case when cur > 3 then 'Last year''s actual cost is closed.' end; end if;
  if fy <> y then return 'Actual cost can be entered for the current year only.'; end if;
  if m > cur then return 'This month has not started yet.'; end if;
  if p_submit and m = cur then return 'This month is not over yet. It can be submitted once it ends.'; end if;
  return null;
end $$;
revoke all on function private.dept_today(), private.dept_sheet_label(text), private.dept_sheet_closed(text,boolean) from public, anon;

-- Finance, the CFO and the CEO see lines only once the department's head has approved that sheet.
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department = 'finance' and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                     where s.status in ('draft','submitted','returned'))));

alter table public.dept_cost_sheets
  add column if not exists loaded boolean not null default false,
  add column if not exists submitted_inr numeric(18,2),
  add column if not exists edited_by_name text,
  add column if not exists edited_at timestamptz;

create or replace function public.fn_dept_cost_save(p_department text, p_fy text, p_version integer, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; own boolean; shut text := private.dept_sheet_closed(p_fy, false); was jsonb; now_ jsonb; t0 numeric; t1 numeric;
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or x.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'Only the department can enter its own cost.'; end if;
  own := a.kind = 'dept' or (a.kind = 'finance' and p_department = 'finance');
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
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or (x.kind = 'finance' and p_department = 'finance') limit 1;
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

-- As before; only the wording in the audit log changes.
create or replace function public.fn_dept_cost_review(p_department text, p_fy text, p_version integer, p_action text, p_note text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; nxt text;
begin
  select * into a from public.fn_dept_actor() x where x.kind in ('cfo','finance') or (x.kind = 'hod' and x.department = p_department) limit 1;
  if a.org_id is null then raise exception 'You cannot review this department''s cost.'; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null then raise exception 'There is nothing to review.'; end if;
  if s.version <> p_version then raise exception 'This sheet has changed since you opened it. Reload the page first.'; end if;
  if p_action = 'hod_approve' then
    if a.kind <> 'hod' then raise exception 'Only the department''s head can give this approval.'; end if;
    if s.status <> 'submitted' then raise exception 'Only a submitted sheet can be approved.'; end if;
    nxt := 'hod_approved';
  elsif p_action = 'approve' then
    if a.kind <> 'cfo' then raise exception 'Only the CFO can approve.'; end if;
    if s.status = 'submitted' then raise exception 'The department''s head has to approve this first.'; end if;
    if s.status <> 'hod_approved' then raise exception 'Only a submitted sheet can be approved.'; end if;
    nxt := 'approved';
  elsif p_action = 'return' then
    if a.kind = 'hod' and s.status <> 'submitted' then raise exception 'This is no longer waiting for you.'; end if;
    if a.kind <> 'hod' and s.status <> 'hod_approved' then raise exception 'Only a cost that has reached Finance can be sent back.'; end if;
    if nullif(btrim(p_note),'') is null then raise exception 'Say what needs to change.'; end if;
    nxt := 'returned';
  elsif p_action = 'reopen' then
    if a.kind <> 'cfo' then raise exception 'Only the CFO can unfreeze a cost.'; end if;
    if s.status <> 'approved' then raise exception 'Only an approved sheet can be unfrozen.'; end if;
    if nullif(btrim(p_note),'') is null then raise exception 'Say why this is being unfrozen.'; end if;
    nxt := 'returned';
  else raise exception 'Unknown action.'; end if;
  select coalesce(sum(amount_inr),0) into t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if nxt = 'hod_approved' then
    update public.dept_cost_sheets set status = nxt, hod_by_name = a.person, hod_at = now(), updated_at = now()
     where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  else
    update public.dept_cost_sheets set status = nxt, loaded = loaded and nxt <> 'returned', reviewed_by_name = a.person, reviewed_at = now(), note = left(nullif(btrim(p_note),''),500), updated_at = now()
     where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  end if;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.' || p_action, private.dept_label(p_department) || ' ' || private.dept_sheet_label(p_fy) || ' cost: ' || replace(nxt,'hod_approved','approved by head'), jsonb_build_object('department',p_department,'fiscal_year',p_fy,'amount_inr',t,'note',p_note));
end $$;

-- Several actual months in one go. All of them go through, or none does.
-- p_months: [{"month": 1, "version": 0, "lines": [...]}], April = 1; lines only when saving.
-- Each month runs through the function above that checks who may do it. Returns the new versions.
create or replace function public.fn_dept_cost_months(p_department text, p_fy text, p_action text, p_months jsonb, p_note text default null)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare x record; k text; v integer; out_ jsonb := '{}';
begin
  if jsonb_typeof(p_months) is distinct from 'array' or jsonb_array_length(p_months) not between 1 and 12 then raise exception 'Choose at least one month.'; end if;
  for x in select (e ->> 'month')::int as m, (e ->> 'version')::int as version, e -> 'lines' as lines from jsonb_array_elements(p_months) e order by 1 loop
    if x.m is null or x.m not between 1 and 12 or out_ ? x.m::text then raise exception 'Choose each month once.'; end if;
    k := p_fy || ' M' || lpad(x.m::text, 2, '0');
    v := x.version;
    begin
      if p_action = 'save' then v := public.fn_dept_cost_save(p_department, k, x.version, x.lines);
      elsif p_action = 'submit' then perform public.fn_dept_cost_submit(p_department, k, x.version);
      else perform public.fn_dept_cost_review(p_department, k, x.version, p_action, p_note); end if;
    exception when raise_exception then
      raise exception '%: %', (array['April','May','June','July','August','September','October','November','December','January','February','March'])[x.m], sqlerrm;
    end;
    out_ := out_ || jsonb_build_object(x.m::text, v);
  end loop;
  return out_;
end $$;
revoke all on function public.fn_dept_cost_months(text,text,text,jsonb,text) from public, anon;
grant execute on function public.fn_dept_cost_months(text,text,text,jsonb,text) to authenticated;

-- Actual months are due on fixed days of the following month, so nobody sets
-- twelve sets of dates. Months already over when this is first switched on count
-- from starts_on, so a department is not late the moment the days are set.
create table if not exists public.dept_cost_month_days (
  org_id      uuid primary key references public.organizations(id) on delete cascade,
  submit_day  smallint not null check (submit_day between 1 and 28),
  head_day    smallint not null check (head_day between submit_day and 28),
  cfo_day     smallint not null check (cfo_day between head_day and 28),
  starts_on   date not null,
  set_by_name text,
  updated_at  timestamptz not null default now()
);
alter table public.dept_cost_month_days enable row level security;
revoke all on public.dept_cost_month_days from anon, authenticated;
grant select on public.dept_cost_month_days to authenticated;
grant all on public.dept_cost_month_days to service_role;
drop policy if exists dept_month_days_read on public.dept_cost_month_days;
create policy dept_month_days_read on public.dept_cost_month_days for select to authenticated
  using (org_id in (select a.org_id from public.fn_dept_actor() a));

create or replace function public.fn_dept_month_days_set(p_submit integer, p_head integer, p_cfo integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record;
begin
  select * into a from public.fn_dept_actor() x where x.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance or the CFO can set the dates.'; end if;
  if p_submit is null and p_head is null and p_cfo is null then
    delete from public.dept_cost_month_days where org_id = a.org_id;
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.timeline', 'Removed the monthly actual cost dates', '{}');
    return;
  end if;
  if p_submit is null or p_head is null or p_cfo is null then raise exception 'Choose all three days.'; end if;
  if p_submit < 1 or p_cfo > 28 then raise exception 'Choose days from 1 to 28.'; end if;
  if p_submit > p_head or p_head > p_cfo then raise exception 'The days must be in order: department, then head, then CFO.'; end if;
  insert into public.dept_cost_month_days (org_id, submit_day, head_day, cfo_day, starts_on, set_by_name)
    values (a.org_id, p_submit, p_head, p_cfo, private.dept_today(), a.person)
    on conflict (org_id) do update set submit_day = excluded.submit_day, head_day = excluded.head_day, cfo_day = excluded.cfo_day, set_by_name = excluded.set_by_name, updated_at = now();
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.timeline', 'Set the monthly actual cost dates', jsonb_build_object('submit_day',p_submit,'head_day',p_head,'cfo_day',p_cfo));
end $$;
revoke all on function public.fn_dept_month_days_set(integer,integer,integer) from public, anon;
grant execute on function public.fn_dept_month_days_set(integer,integer,integer) to authenticated;

-- Finance or the CFO loads the running year's cost sheet: the AOP and the actual
-- for each finished month, for every department in the file. It goes straight to
-- the CFO. A sheet a department has worked on, or the CFO has approved, is never
-- replaced; loading again only replaces what was loaded before.
create or replace function public.fn_dept_cost_load(p_fy text, p_aop jsonb, p_actual jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; x record; d text; shut text; part jsonb; t numeric; n integer := 0; c integer;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance and the CFO can load a cost sheet.'; end if;
  if p_fy is null or p_fy like '% M__' then raise exception 'This year is not valid.'; end if;
  if jsonb_typeof(p_aop) is distinct from 'array' or jsonb_typeof(p_actual) is distinct from 'array' then raise exception 'The file has no cost lines.'; end if;
  for x in select p_fy as k, p_aop as lines
           union all select p_fy || ' M' || lpad(e ->> 'month', 2, '0'), e -> 'lines' from jsonb_array_elements(p_actual) e
           order by 1 loop
    shut := private.dept_sheet_closed(x.k, true);
    if shut is not null then raise exception '%: %', private.dept_sheet_label(x.k), shut; end if;
    for d in select distinct l ->> 'department' from jsonb_array_elements(x.lines) l loop
      insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, d, x.k, 0) on conflict do nothing;
      select * into s from public.dept_cost_sheets where org_id = a.org_id and department = d and fiscal_year = x.k for update;
      if s.status = 'approved' then raise exception '% %: already approved and frozen. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k); end if;
      if not s.loaded and (s.status <> 'draft' or exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = d and l.fiscal_year = x.k)) then
        raise exception '% %: the department has already entered this. Nothing was loaded.', private.dept_label(d), private.dept_sheet_label(x.k);
      end if;
      select jsonb_agg(e.l order by e.ord) into part from jsonb_array_elements(x.lines) with ordinality e(l, ord) where e.l ->> 'department' = d;
      c := public.fn_dept_put_lines(a.org_id, d, x.k, part);
      select coalesce(sum(amount_inr),0) into t from public.dept_cost_lines where org_id = a.org_id and department = d and fiscal_year = x.k;
      update public.dept_cost_sheets set status = 'hod_approved', loaded = true, version = s.version + 1, submitted_by_name = a.person, submitted_at = now(), submitted_inr = t,
             hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, edited_by_name = null, edited_at = null, updated_at = now()
       where org_id = a.org_id and department = d and fiscal_year = x.k;
      n := n + c;
    end loop;
  end loop;
  if n = 0 then raise exception 'The file has no cost lines.'; end if;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.load', 'Loaded the ' || p_fy || ' cost sheet from Excel', jsonb_build_object('fiscal_year',p_fy,'lines',n,'aop_inr',(select sum((l ->> 'amount_inr')::numeric) from jsonb_array_elements(p_aop) l),'actual_months',jsonb_array_length(p_actual)));
  return n;
end $$;
revoke all on function public.fn_dept_cost_load(text,jsonb,jsonb) from public, anon;
grant execute on function public.fn_dept_cost_load(text,jsonb,jsonb) to authenticated;
