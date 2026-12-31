-- 029: this year's department expenses can be changed, and each month is frozen for the P&L.
--   1  A department, or Finance, changes a party name or adds an expense in the current year.
--   2  Finance, the CFO and the Owner see and edit the expenses month by month. Nobody else does.
--   3  Finance freezes a month. Its non-payroll cost in every P&L is then what was frozen: direct
--      cost in its vertical, Mid Office and Support shared by the Allocation Rules. A month that
--      is not frozen keeps the cost in the ledger.
--   4  The Excel import leaves frozen months and added expenses as they are.
-- This file freezes nothing and changes no figure that exists. Safe to run twice.

-- ---- Shared ------------------------------------------------------------------
create or replace function private.plain(p text) returns text
language sql immutable set search_path = public, pg_temp as $$ select btrim(regexp_replace(lower(coalesce(p, '')), '\s+', ' ', 'g')) $$;

-- 2026-11-01 -> 'FY 2026-27 M08'
create or replace function private.month_key(p_day date) returns text
language sql immutable set search_path = public, pg_temp as $$
  select 'FY ' || y || '-' || right((y + 1)::text, 2) || ' M' || lpad(((extract(month from p_day)::int + 8) % 12 + 1)::text, 2, '0')
    from (select extract(year from p_day - interval '3 months')::int y) q
$$;
-- 'FY 2026-27 M08' -> 'November 2026'
create or replace function private.month_name(p_key text) returns text
language sql immutable set search_path = public, pg_temp as $$ select replace(private.dept_sheet_label(p_key), ' actual', '') $$;

-- The kind of an expense account, by its name. The same rule as lib/pl/kinds.ts.
create or replace function private.cost_kind(p_name text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when p_name ~* 'travel|convey' then 'travel'
              when p_name ~* 'salar|wage|payroll|bonus|incentive|gratuity|provident|\ypf\y|\yesic?\y|staff|employee|ltip' then 'pay' else 'other' end
$$;

-- Everything that changes a month waits its turn, Month Close (028) included.
create or replace function private.lock_months(p_org uuid) returns void
language sql set search_path = public, pg_temp as $$ select pg_advisory_xact_lock(hashtextextended('month_close ' || p_org::text, 0)) $$;

-- ---- Tables ------------------------------------------------------------------
-- Another party name for a line of this year. The line keeps the name it was planned under, so its
-- AOP, its actual and the next Excel import still meet.
create table if not exists public.dept_cost_names (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null,
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  line_key     text not null check (length(line_key) between 1 and 600), -- as in dept_cost_lines.source_key
  vendor_name  text not null check (length(btrim(vendor_name)) between 1 and 200),
  by_name      text,
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  primary key (org_id, department, fiscal_year, line_key)
);
-- An expense that was not in the AOP. Its months are ordinary lines with source_key 'added|' and this id.
create table if not exists public.dept_cost_added (
  id           uuid primary key,
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null,
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  vendor_name  text not null check (length(btrim(vendor_name)) between 1 and 200),
  expense_head text not null check (length(btrim(expense_head)) between 1 and 200),
  allocation   text not null check (allocation in ('common','mid','vertical')),
  business_unit_id uuid references public.business_units(id),
  remarks      text check (length(remarks) <= 500),
  rest_inr     numeric(16,2) check (rest_inr between 0 and 1000000000000), -- typed for the months left, as in dept_cost_estimates
  rest_from    smallint check (rest_from between 1 and 12),
  by_name      text,
  created_at   timestamptz not null default now(),
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  check ((allocation = 'vertical') = (business_unit_id is not null)),
  check ((rest_inr is null) = (rest_from is null))
);
create index if not exists dept_cost_added_sheet on public.dept_cost_added (org_id, department, fiscal_year);
-- The frozen months, all departments together. No amounts: every member may see which months are frozen.
create table if not exists public.dept_cost_freezes (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2} M(0[1-9]|1[0-2])$'),
  by_id        uuid,
  by_name      text,
  at           timestamptz not null default now(),
  primary key (org_id, fiscal_year)
);
-- Each vertical's part of a month, kept when Month Close closes it. Until then it follows revenue and the Allocation Rules.
create table if not exists public.dept_cost_closed (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  fiscal_year  text not null,
  business_unit_id uuid references public.business_units(id) on delete cascade,
  direct_inr   numeric not null,
  mid_inr      numeric not null,
  support_inr  numeric not null
);
create index if not exists dept_cost_closed_month on public.dept_cost_closed (org_id, fiscal_year);

alter table public.dept_cost_names enable row level security;
alter table public.dept_cost_added enable row level security;
alter table public.dept_cost_freezes enable row level security;
alter table public.dept_cost_closed enable row level security;
revoke all on public.dept_cost_names, public.dept_cost_added, public.dept_cost_freezes, public.dept_cost_closed from public, anon, authenticated;
grant select on public.dept_cost_names, public.dept_cost_added, public.dept_cost_freezes to authenticated;
grant all on public.dept_cost_names, public.dept_cost_added, public.dept_cost_freezes, public.dept_cost_closed to service_role;

drop policy if exists dept_names_read on public.dept_cost_names;
create policy dept_names_read on public.dept_cost_names for select to authenticated using (
  org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
  or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod')));
drop policy if exists dept_added_read on public.dept_cost_added;
create policy dept_added_read on public.dept_cost_added for select to authenticated using (
  org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
  or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod')));
drop policy if exists dept_freezes_read on public.dept_cost_freezes;
create policy dept_freezes_read on public.dept_cost_freezes for select to authenticated using (
  org_id in (select m.org_id from public.org_members m where m.user_id = (select auth.uid())) or org_id in (select a.org_id from public.fn_dept_actor() a));

-- The months are for Finance, the CFO and the Owner; the CEO reads the frozen ones. A department and its head
-- see their year to date (fn_dept_year_actual). The yearly sheets are read as before (017, 019).
drop policy if exists dept_sheets_read on public.dept_cost_sheets;
create policy dept_sheets_read on public.dept_cost_sheets for select to authenticated using (
  case when fiscal_year like '% M__' then
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo') and (org_id, fiscal_year) in (select f.org_id, f.fiscal_year from public.dept_cost_freezes f))
  else
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
    or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  end);
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  case when fiscal_year like '% M__' then
    org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'ceo') and (org_id, fiscal_year) in (select f.org_id, f.fiscal_year from public.dept_cost_freezes f))
  else
    (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
    or (department = 'finance' and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
    or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
        and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                       where s.status in ('draft','submitted','returned')))
  end);

-- A month has no approval steps of its own any more: Finance keeps it, and freezes it.
alter table public.dept_cost_sheets drop constraint if exists dept_cost_sheets_month_final;
alter table public.dept_cost_sheets add constraint dept_cost_sheets_month_final check (fiscal_year not like '% M__' or status = 'approved');
drop function if exists public.fn_dept_cost_months(text,text,text,jsonb,text);
-- As in 019, and a department no longer fills in a month (p_submit = false is asked by fn_dept_cost_save only).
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
  if not p_submit then return 'Monthly expenses are entered by Finance.'; end if;
  m := right(p_fy,2)::int;
  if fy = y - 1 then return case when cur > 3 then 'Last year''s actual cost is closed.' end; end if;
  if fy <> y then return 'Actual cost can be entered for the current year only.'; end if;
  if m > cur then return 'This month has not started yet.'; end if;
  if m = cur then return 'This month is not over yet.'; end if;
  return null;
end $$;

-- The months of a year that take no change: frozen here, or closed in Month Close.
create or replace function private.dept_locked(p_org uuid, p_fy text) returns integer[]
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(array_agg(x.m order by x.m), '{}') from (
    select right(f.fiscal_year, 2)::int m from public.dept_cost_freezes f where f.org_id = p_org and f.fiscal_year like p_fy || ' M__'
    union select right(private.month_key(p.start_date), 2)::int from public.fiscal_periods p where p.org_id = p_org and p.status = 'closed' and private.month_key(p.start_date) like p_fy || ' M__') x
$$;
create or replace function private.dept_month_shut(p_org uuid, p_key text) returns text
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v text := private.dept_sheet_closed(p_key, true);
begin
  if v is not null then return coalesce(private.month_name(p_key) || ': ', '') || v; end if;
  if exists (select 1 from public.fiscal_periods p where p.org_id = p_org and p.status = 'closed' and private.month_key(p.start_date) = p_key) then return private.month_name(p_key) || ' is closed in Month Close.'; end if;
  if exists (select 1 from public.dept_cost_freezes f where f.org_id = p_org and f.fiscal_year = p_key) then return private.month_name(p_key) || ' is frozen. The CFO or the Owner can unfreeze it.'; end if;
  return null;
end $$;

-- A frozen month takes no change from anyone who is signed in, whichever function they come through.
create or replace function private.guard_frozen_month() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v text;
begin
  if auth.uid() is not null then
    if tg_op <> 'INSERT' then select f.fiscal_year into v from public.dept_cost_freezes f where f.org_id = old.org_id and f.fiscal_year = old.fiscal_year; end if;
    if v is null and tg_op <> 'DELETE' then select f.fiscal_year into v from public.dept_cost_freezes f where f.org_id = new.org_id and f.fiscal_year = new.fiscal_year; end if;
    if v is not null then raise exception '% is frozen. The CFO or the Owner can unfreeze it.', private.month_name(v) using errcode = 'P0001'; end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists guard_frozen_month on public.dept_cost_lines;
create trigger guard_frozen_month before insert or update or delete on public.dept_cost_lines for each row execute function private.guard_frozen_month();
drop trigger if exists guard_frozen_month on public.dept_cost_sheets;
create trigger guard_frozen_month before insert or update or delete on public.dept_cost_sheets for each row execute function private.guard_frozen_month();

-- ---- Writing a month ---------------------------------------------------------
create or replace function private.dept_check_charge(p_org uuid, p_lines jsonb) returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from jsonb_array_elements(p_lines) l where (l ->> 'allocation' = 'vertical') is distinct from (nullif(l ->> 'business_unit_id', '') is not null)
                or (l ->> 'allocation' = 'vertical' and not exists (select 1 from public.business_units b where b.id = (l ->> 'business_unit_id')::uuid and b.org_id = p_org))) then
    raise exception 'Choose a vertical for every line marked as a specific vertical.';
  end if;
end $$;

-- One line of a month, found by its source_key. The month's sheet is made with its first line.
create or replace function private.dept_put_month(p_org uuid, p_department text, p_key text, p_source text, p_line jsonb, p_amount numeric) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_source is not null then
    update public.dept_cost_lines l set vendor_name = btrim(p_line ->> 'vendor_name'), expense_head = btrim(p_line ->> 'expense_head'), allocation = p_line ->> 'allocation',
           business_unit_id = nullif(p_line ->> 'business_unit_id', '')::uuid, remarks = nullif(btrim(p_line ->> 'remarks'), ''), amount_inr = p_amount, updated_by = auth.uid(), updated_at = now()
     where l.org_id = p_org and l.department = p_department and l.fiscal_year = p_key and l.source_key = p_source;
    if found then return; end if;
  end if;
  if p_amount = 0 then return; end if;
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version, status, loaded) values (p_org, p_department, p_key, 0, 'approved', true) on conflict do nothing;
  insert into public.dept_cost_lines (org_id, department, fiscal_year, sort, vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks, source_key, updated_by)
  select p_org, p_department, p_key, coalesce(max(l.sort), 0) + 1, btrim(p_line ->> 'vendor_name'), btrim(p_line ->> 'expense_head'), p_amount, p_line ->> 'allocation',
         nullif(p_line ->> 'business_unit_id', '')::uuid, nullif(btrim(p_line ->> 'remarks'), ''), p_source, auth.uid()
    from public.dept_cost_lines l where l.org_id = p_org and l.department = p_department and l.fiscal_year = p_key;
end $$;

-- p_typed: the months in which Finance typed a figure. edited_at says so until the next import (5).
create or replace function private.dept_touch(p_org uuid, p_department text, p_keys text[], p_typed text[] default '{}', p_person text default null) returns void
language sql security definer set search_path = public, pg_temp as $$
  update public.dept_cost_sheets s set version = s.version + 1, updated_at = now(),
         edited_by_name = case when s.fiscal_year = any (p_typed) then p_person else s.edited_by_name end, edited_at = case when s.fiscal_year = any (p_typed) then now() else s.edited_at end
   where s.org_id = p_org and s.department = p_department and s.fiscal_year = any (p_keys)
$$;

-- ---- 1. This year, by the department or Finance ------------------------------
-- p_names: every changed party name of the department, [{key, vendor_name}].
-- p_added: every added expense, [{id, vendor_name, expense_head, allocation, business_unit_id, remarks, ytd_inr, rest_inr, rest_from}].
-- Both lists replace what is stored. A new year-to-date amount goes to the months not frozen: evenly the first
-- time, and after that in the proportion they have. Returns the sheet's version.
create or replace function public.fn_dept_year_save(p_department text, p_fy text, p_version integer, p_names jsonb, p_added jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; o public.dept_cost_added; x record; v_locked integer[]; v_last integer; v_at integer[]; v_keys text[] := '{}'; v_more text[]; v_src text; v_k text;
        v_fixed numeric; v_now numeric; v_rest numeric; v_left numeric; v_old numeric; v_new numeric; v_was jsonb; v_is jsonb; v_log jsonb := '[]'; v_n integer; i integer;
begin
  select * into a from public.fn_dept_actor() k where (k.kind = 'dept' and k.department = p_department) or k.kind in ('finance','cfo') limit 1;
  if a.org_id is null then raise exception 'Only the department and Finance can change this year''s expenses.'; end if;
  if p_fy is distinct from split_part(private.month_key(private.dept_today()), ' M', 1) then raise exception 'Only the current year''s expenses can be changed.'; end if;
  if jsonb_typeof(p_names) is distinct from 'array' or jsonb_typeof(p_added) is distinct from 'array' then raise exception 'The changes are not valid.'; end if;
  if jsonb_array_length(p_names) > 2000 or jsonb_array_length(p_added) > 500 then raise exception 'A sheet can hold up to 2,000 lines.'; end if;
  perform private.dept_check_charge(a.org_id, p_added);
  perform private.lock_months(a.org_id);
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version, status, loaded) values (a.org_id, p_department, p_fy, 0, 'approved', true) on conflict do nothing;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;

  select coalesce(jsonb_object_agg(n.line_key, n.vendor_name), '{}') into v_was from public.dept_cost_names n where n.org_id = a.org_id and n.department = p_department and n.fiscal_year = p_fy;
  delete from public.dept_cost_names n where n.org_id = a.org_id and n.department = p_department and n.fiscal_year = p_fy and not exists (select 1 from jsonb_array_elements(p_names) e where e ->> 'key' = n.line_key);
  insert into public.dept_cost_names as n (org_id, department, fiscal_year, line_key, vendor_name, by_name, updated_by)
  select a.org_id, p_department, p_fy, e ->> 'key', btrim(e ->> 'vendor_name'), a.person, auth.uid() from jsonb_array_elements(p_names) e
  on conflict (org_id, department, fiscal_year, line_key) do update set vendor_name = excluded.vendor_name, by_name = excluded.by_name, updated_by = excluded.updated_by, updated_at = now()
   where n.vendor_name <> excluded.vendor_name;
  select coalesce(jsonb_object_agg(n.line_key, n.vendor_name), '{}') into v_is from public.dept_cost_names n where n.org_id = a.org_id and n.department = p_department and n.fiscal_year = p_fy;
  select coalesce(jsonb_agg(jsonb_build_object('line', q.k, 'before', v_was ->> q.k, 'after', v_is ->> q.k)), '[]') into v_log
    from (select jsonb_object_keys(v_was || v_is) k) q where v_was ->> q.k is distinct from v_is ->> q.k;
  v_n := jsonb_array_length(v_log);

  v_locked := private.dept_locked(a.org_id, p_fy);
  select coalesce(max(right(l.fiscal_year, 2)::int), 0) into v_last from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__';

  for o in select d.* from public.dept_cost_added d where d.org_id = a.org_id and d.department = p_department and d.fiscal_year = p_fy
              and not exists (select 1 from jsonb_array_elements(p_added) e where (e ->> 'id')::uuid = d.id) loop
    v_src := 'added|' || o.id;
    if exists (select 1 from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and l.amount_inr > 0 and right(l.fiscal_year, 2)::int = any (v_locked)) then
      raise exception '% is in a frozen month, so it cannot be removed.', o.vendor_name;
    end if;
    with gone as (delete from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and right(l.fiscal_year, 2)::int <> all (v_locked) returning l.fiscal_year)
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
    if o.id is not null and (o.org_id, o.department, o.fiscal_year) is distinct from (a.org_id, p_department, p_fy) then raise exception 'This expense was not found. Reload the page to see the latest.'; end if;
    select coalesce(sum(l.amount_inr) filter (where right(l.fiscal_year, 2)::int = any (v_locked)), 0), coalesce(sum(l.amount_inr), 0) into v_fixed, v_now
      from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src;
    if v_fixed > 0 and (private.plain(o.expense_head), o.allocation, o.business_unit_id) is distinct from (private.plain(x.head), x.alloc, x.bu) then
      raise exception '% is in a frozen month. Its expense head and the vertical it is charged to cannot be changed.', o.vendor_name;
    end if;
    insert into public.dept_cost_added as d (id, org_id, department, fiscal_year, vendor_name, expense_head, allocation, business_unit_id, remarks, rest_inr, rest_from, by_name, updated_by)
    values (x.id, a.org_id, p_department, p_fy, x.vendor, x.head, x.alloc, x.bu, x.remarks, x.rest, case when x.rest is not null then x.rest_from end, a.person, auth.uid())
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
        then array(select right(l.fiscal_year, 2)::int from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and l.amount_inr > 0 and right(l.fiscal_year, 2)::int <> all (v_locked) order by 1)
        else array(select g from generate_series(1, v_last) g where g <> all (v_locked) order by 1) end;
      if cardinality(v_at) = 0 then raise exception '%: every month up to % is frozen. Enter the cost under the months left.', x.vendor, private.month_name(p_fy || ' M' || lpad(v_last::text, 2, '0')); end if;
      v_left := v_rest;
      for i in 1 .. cardinality(v_at) loop
        v_k := p_fy || ' M' || lpad(v_at[i]::text, 2, '0');
        select coalesce(sum(l.amount_inr), 0) into v_old from public.dept_cost_lines l where l.org_id = a.org_id and l.department = p_department and l.fiscal_year = v_k and l.source_key = v_src;
        v_new := case when i = cardinality(v_at) then v_left when v_now > v_fixed then least(v_left, round(v_old * v_rest / (v_now - v_fixed), 2)) else least(v_left, round(v_rest / cardinality(v_at), 2)) end;
        v_left := v_left - v_new;
        perform private.dept_put_month(a.org_id, p_department, v_k, v_src, x.l, v_new);
        v_keys := v_keys || v_k;
      end loop;
    end if;
    with same as (update public.dept_cost_lines l set vendor_name = x.vendor, expense_head = x.head, allocation = x.alloc, business_unit_id = x.bu, remarks = x.remarks, updated_by = auth.uid(), updated_at = now()
      where l.org_id = a.org_id and l.department = p_department and l.fiscal_year like p_fy || ' M__' and l.source_key = v_src and right(l.fiscal_year, 2)::int <> all (v_locked)
        and (l.vendor_name, l.expense_head, l.allocation, l.business_unit_id, l.remarks) is distinct from (x.vendor, x.head, x.alloc, x.bu, x.remarks) returning l.fiscal_year)
    select array_agg(same.fiscal_year) into v_more from same;
    v_keys := v_keys || coalesce(v_more, '{}');
  end loop;

  if v_log = '[]' then return s.version; end if;
  perform private.dept_touch(a.org_id, p_department, v_keys);
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  i := jsonb_array_length(v_log) - v_n;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.year', private.dept_label(p_department) || ' ' || p_fy || ' expenses changed: '
      || concat_ws(', ', case when v_n > 0 then v_n || case when v_n = 1 then ' party name' else ' party names' end end, case when i > 0 then i || case when i = 1 then ' added expense' else ' added expenses' end end),
    jsonb_build_object('department', p_department, 'fiscal_year', p_fy, 'changes', v_log));
  return s.version + 1;
end $$;

-- The sheet's one Save: this year's part and next year's AOP together, or neither. A part left out (null) is not touched.
create or replace function public.fn_dept_sheet_save(p_department text, p_fy text, p_version integer, p_lines jsonb, p_estimates jsonb, p_year text, p_year_version integer, p_names jsonb, p_added jsonb)
returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare v integer := p_version; y integer := p_year_version;
begin
  if p_names is null and p_lines is null then raise exception 'There is nothing to save.'; end if;
  if p_names is not null then y := public.fn_dept_year_save(p_department, p_year, p_year_version, p_names, coalesce(p_added, '[]')); end if;
  if p_lines is not null then v := public.fn_dept_cost_save_sheet(p_department, p_fy, p_version, p_lines, p_estimates); end if;
  return jsonb_build_object('version', v, 'year_version', y);
end $$;

-- What a department, its head and the CEO see of the actual: each line's year to date, never its months. Where a figure
-- was typed for the months left, what came before it and what came since stay apart (lib/dept-costs/one-sheet.ts).
create or replace function public.fn_dept_year_actual(p_fy text)
returns table (department text, fiscal_year text, sort integer, vendor_name text, expense_head text, amount_inr numeric, allocation text, business_unit_id uuid, remarks text, source_key text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as materialized (select a.org_id, a.kind, a.department from public.fn_dept_actor() a),
  l as (
    select x.*, right(x.fiscal_year, 2)::int m,
           row_number() over (partition by x.department, x.fiscal_year, private.plain(x.vendor_name), private.plain(x.expense_head), x.allocation, x.business_unit_id, private.plain(x.remarks), x.source_key order by x.sort, x.id) n
      from public.dept_cost_lines x
     where x.fiscal_year like p_fy || ' M__' and exists (select 1 from me where me.org_id = x.org_id and (me.kind in ('cfo','finance','ceo') or me.department = x.department))
  ), top as (select l.department d, max(l.m) m from l group by 1),
  cut as (
    select e.department d, e.from_month::int m from public.dept_cost_estimates e where e.org_id in (select me.org_id from me) and private.fy_start(e.fiscal_year) = private.fy_start(p_fy) + interval '1 year'
    union select g.department, g.rest_from from public.dept_cost_added g where g.org_id in (select me.org_id from me) and g.fiscal_year = p_fy and g.rest_from is not null
  ), part as (select l.*, coalesce((select min(cut.m) - 1 from cut where cut.d = l.department and cut.m > l.m and cut.m <= top.m), top.m) upto from l join top on top.d = l.department)
  select p.department, p_fy || ' M' || lpad(p.upto::text, 2, '0'), min(p.m * 10000 + p.sort)::int, (array_agg(p.vendor_name order by p.m))[1], (array_agg(p.expense_head order by p.m))[1], sum(p.amount_inr), p.allocation, p.business_unit_id, (array_agg(p.remarks order by p.m))[1], p.source_key
    from part p group by p.department, p.upto, private.plain(p.vendor_name), private.plain(p.expense_head), p.allocation, p.business_unit_id, private.plain(p.remarks), p.source_key, p.n
$$;

-- ---- 2. Month by month, by Finance -------------------------------------------
-- p_cells: [{month, id, amount_inr}] for a line that is there, or [{month, key, amount_inr, vendor_name, …}] for a month that had none.
-- p_new: expenses to add, [{id, vendor_name, …, months: [{month, amount_inr}]}]. p_versions: the month sheets as they were on screen.
create or replace function public.fn_dept_months_save(p_department text, p_fy text, p_versions jsonb, p_cells jsonb, p_new jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; x record; c record; v_k text; v_shut text; v_have integer; v_was numeric; v_keys text[] := '{}'; v_log jsonb := '[]'; v_sum numeric;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance, the CFO and the Owner can edit the monthly expenses.'; end if;
  if private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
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
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.months', private.dept_label(p_department) || ' monthly expenses changed: ' || jsonb_array_length(v_log) || case when jsonb_array_length(v_log) = 1 then ' figure' else ' figures' end,
    jsonb_build_object('department', p_department, 'fiscal_year', p_fy, 'changes', v_log));
  return (select coalesce(jsonb_object_agg(right(s.fiscal_year, 2)::int, s.version), '{}') from public.dept_cost_sheets s where s.org_id = a.org_id and s.department = p_department and s.fiscal_year = any (v_keys));
end $$;

-- ---- 3. Freezing a month -----------------------------------------------------
-- p_months: [{month, amount_inr}], with the total of all departments as it was on screen.
create or replace function public.fn_dept_months_freeze(p_fy text, p_months jsonb, p_freeze boolean, p_note text default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; x record; v_k text; v_shut text; v_sum numeric; v_all numeric := 0; v_note text := nullif(btrim(p_note), ''); v_names text[] := '{}'; n integer := 0;
begin
  select * into a from public.fn_dept_actor() k where k.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance, the CFO and the Owner can freeze the monthly expenses.'; end if;
  if p_freeze is null or private.fy_start(p_fy) is null then raise exception 'This year is not valid.'; end if;
  if not p_freeze and a.kind <> 'cfo' then raise exception 'Only the CFO or the Owner can unfreeze a month.'; end if;
  if not p_freeze and v_note is null then raise exception 'State the reason for unfreezing.'; end if;
  if length(v_note) > 500 then raise exception 'Keep the reason within 500 characters.'; end if;
  if jsonb_typeof(p_months) is distinct from 'array' or jsonb_array_length(p_months) not between 1 and 12 then raise exception 'Choose at least one month.'; end if;
  perform private.lock_months(a.org_id);
  for x in select (e ->> 'month')::int m, (e ->> 'amount_inr')::numeric amt from jsonb_array_elements(p_months) e order by 1 loop
    if x.m is null or x.m not between 1 and 12 then raise exception 'Choose at least one month.'; end if;
    v_k := p_fy || ' M' || lpad(x.m::text, 2, '0');
    if exists (select 1 from public.fiscal_periods p where p.org_id = a.org_id and p.status = 'closed' and private.month_key(p.start_date) = v_k) then raise exception '% is closed in Month Close. Reopen it there first.', private.month_name(v_k); end if;
    if p_freeze then
      v_shut := private.dept_month_shut(a.org_id, v_k);
      if v_shut is not null then raise exception '%', v_shut; end if;
      select coalesce(sum(l.amount_inr), 0) into v_sum from public.dept_cost_lines l where l.org_id = a.org_id and l.fiscal_year = v_k;
      if v_sum = 0 then raise exception '% has no expenses to freeze.', private.month_name(v_k); end if;
      if x.amt is null or abs(v_sum - x.amt) >= 1 then raise exception 'The expenses of % have changed since you opened this page. Reload it and check the total.', private.month_name(v_k); end if;
      insert into public.dept_cost_freezes (org_id, fiscal_year, by_id, by_name) values (a.org_id, v_k, auth.uid(), a.person);
      v_all := v_all + v_sum;
    else
      delete from public.dept_cost_freezes f where f.org_id = a.org_id and f.fiscal_year = v_k;
      if not found then raise exception '% is not frozen.', private.month_name(v_k); end if;
    end if;
    v_names := v_names || private.month_name(v_k); n := n + 1;
  end loop;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, case when p_freeze then 'dept_cost.freeze' else 'dept_cost.unfreeze' end, case when p_freeze then 'Froze' else 'Unfroze' end || ' the department expenses of ' || array_to_string(v_names, ', '),
    jsonb_build_object('fiscal_year', p_fy, 'months', to_jsonb(v_names), 'note', v_note) || case when p_freeze then jsonb_build_object('amount_inr', v_all) else '{}' end);
  return n;
end $$;

-- ---- 4. The cost of a month in the P&L ---------------------------------------
-- As in 028, for any year and any caller. The two functions people call give the same as before.
drop function if exists private.revenue_by_unit(uuid);
create or replace function private.revenue_by_unit(p_org uuid, p_start integer default public.fn_dept_fy_start()) returns table (bu uuid, amt numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with y as (
    select l.business_unit_id bu, p.start_date >= make_date(p_start, 4, 1) this_year, sum(l.credit_amount - l.debit_amount) amt
      from public.journal_entry_lines l join public.journal_entries j on j.id = l.journal_entry_id and j.status = 'posted' join public.fiscal_periods p on p.id = j.period_id
      join public.chart_of_accounts c on c.id = l.account_id and c.account_type = 'revenue'
     where j.org_id = p_org and p.start_date >= make_date(p_start - 1, 4, 1) and p.start_date < make_date(p_start + 1, 4, 1) group by 1, 2)
  select y.bu, y.amt from y where y.this_year = exists (select 1 from y z where z.this_year and z.amt <> 0)
$$;
create or replace function private.allocation_shares(p_org uuid, p_start integer default public.fn_dept_fy_start())
returns table (rule_id uuid, purpose text, cost_category text, pool_pct numeric, is_active boolean, business_unit_id uuid, share numeric, revenue_share numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select p_org as org_id),
  y as (select p_start as s),
  yrs as (select v.purpose, v.pref, 'FY ' || (y.s + v.off) || '-' || right((y.s + v.off + 1)::text, 2) as fy
            from y, (values ('mis',1,0),('aop',1,1),('aop',2,0)) v(purpose, pref, off)),
  bu as (select b.id, b.is_active from public.business_units b join me on me.org_id = b.org_id),
  rev as (select r.bu as id, greatest(r.amt, 0) as amt from me, private.revenue_by_unit(me.org_id, p_start) r where r.bu is not null),
  reg as (select p.business_unit_id as id, sum(p.premium) as premium, count(*)::numeric as policies, count(distinct p.client_id)::numeric as clients,
                 sum(p.brokerage_amt) as brok, coalesce(sum(p.brokerage_amt) filter (where pl.code in ('GMC','GPA','GTL','GTLI','EB')), 0) as eb
            from public.policy_register p join me on me.org_id = p.org_id
            left join public.product_lines pl on pl.id = p.product_line_id
           where p.inception_date > current_date - 365 group by 1),
  pool as (select r.* from public.allocation_rules r join me on me.org_id = r.org_id where r.method = 'driver'),
  slot as (select p.id as rid, 1 as n, p.driver as d, case when p.driver2 is null then 100 else p.mix_pct end as mix, p.purpose, p.band_weights from pool p
           union all
           select p.id, 2, p.driver2, 100 - p.mix_pct, p.purpose, p.band_weights from pool p where p.driver2 is not null),
  -- Volumes entered by Finance.
  typed as (select s.rid, s.n, yr.pref, v.business_unit_id as id,
                   sum(v.value * case when s.d = 'claims_count' then s.band_weights[right(v.driver, 1)::int] else 1 end) as val
              from slot s join yrs yr on yr.purpose = s.purpose
              join public.allocation_drivers v on v.org_id = (select org_id from me) and v.fiscal_year = yr.fy
               and (v.driver = s.d or (s.d = 'claims_count' and v.driver ~ '^claims_n[1-5]$') or (s.d = 'claims_value' and v.driver ~ '^claims_v[1-5]$'))
             group by 1, 2, 3, 4),
  -- Volumes the platform already holds.
  auto as (select s.rid, s.n, 1 as pref, bu.id,
                  case s.d when 'revenue' then rev.amt
                           when 'eb_revenue' then rev.amt * reg.eb / nullif(reg.brok, 0)
                           when 'non_eb_revenue' then rev.amt * (1 - coalesce(reg.eb / nullif(reg.brok, 0), 0))
                           when 'premium' then reg.premium when 'policies' then reg.policies when 'clients' then reg.clients
                           when 'equal' then case when bu.is_active then 1 else 0 end end as val
             from slot s cross join bu left join rev on rev.id = bu.id left join reg on reg.id = bu.id
            where s.d in ('revenue','eb_revenue','non_eb_revenue','premium','policies','clients','equal')),
  vol as (select * from typed union all select * from auto),
  tot as (select rid, n, pref, sum(val) as t from vol group by 1, 2, 3 having sum(val) > 0),
  pick as (select distinct on (rid, n) rid, n, pref, t from tot order by rid, n, pref),
  -- With two drivers, weight only the ones that have volumes.
  live as (select s.rid, sum(s.mix) filter (where k.t is not null) as mix, count(*) filter (where s.mix > 0) as wanted,
                  count(*) filter (where s.mix > 0 and k.t is not null) as found, max(k.pref) as pref
             from slot s left join pick k on k.rid = s.rid and k.n = s.n group by 1),
  drv as (select s.rid, v.id, sum(v.val / k.t * s.mix) as score
            from slot s join pick k on k.rid = s.rid and k.n = s.n join vol v on v.rid = s.rid and v.n = s.n and v.pref = k.pref group by 1, 2),
  base as (select bu.id, coalesce(rev.amt, 0) / nullif((select sum(amt) from rev), 0) as rs from bu left join rev on rev.id = bu.id)
  select p.id, p.purpose, p.cost_category, p.pool_pct, p.is_active, base.id,
         case when coalesce(live.mix, 0) > 0 then coalesce(drv.score, 0) / live.mix else base.rs end,
         base.rs,
         case when coalesce(live.mix, 0) = 0 then 'revenue' when live.found < live.wanted then 'partial' when live.pref = 2 then 'current' else 'ready' end
    from pool p join live on live.rid = p.id cross join base left join drv on drv.rid = p.id and drv.id = base.id
$$;
create or replace function public.fn_allocation_shares()
returns table (rule_id uuid, purpose text, cost_category text, pool_pct numeric, is_active boolean, business_unit_id uuid, share numeric, revenue_share numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  select s.* from (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1) me, private.allocation_shares(me.org_id) s
   where me.role <> 'bh' or s.business_unit_id in (select private.own_bu_ids())
$$;

-- Each vertical's fraction of the Mid Office and Support cost of this year's sheets. The same rule as lib/pl/dept-cost.ts:
-- Mid Office by the cost drivers in use, else by revenue; Support by the fixed percentage rule, else the drivers, else revenue.
create or replace function private.dept_shared(p_org uuid, p_fy text) returns table (bu uuid, mid numeric, support numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with raw as (select r.bu, r.amt, sum(r.amt) over () t from private.revenue_by_unit(p_org, substr(p_fy, 4, 4)::int) r),
  rev as (select raw.bu, raw.amt / raw.t part from raw where raw.t > 0),
  drv as (select s.cost_category cat, s.business_unit_id bu, sum(s.pool_pct / 100 * s.share) part from private.allocation_shares(p_org, substr(p_fy, 4, 4)::int) s where s.purpose = 'mis' and s.is_active group by 1, 2),
  rule as (select r.id, r.method from public.allocation_rules r where r.org_id = p_org and r.purpose = 'mis' and r.is_active and r.source_type = 'expense' and r.method <> 'driver' and coalesce(r.source_account::text, '') = '' order by r.priority, r.created_at limit 1),
  tgt as (select t.business_unit_id bu, t.weight, rule.method, row_number() over (order by t.weight desc) n from public.allocation_rule_targets t join rule on rule.id = t.rule_id where rule.method in ('percent','direct')),
  fix as (select q.bu, q.weight / q.t part from (select tgt.*, sum(tgt.weight) over () t from tgt where tgt.method = 'percent' or tgt.n = 1) q where q.t > 0)
  select b.id,
         case when exists (select 1 from drv where drv.cat = 'mid') then coalesce(dm.part, 0) else coalesce(rev.part, 0) end,
         case when exists (select 1 from fix) then coalesce(fix.part, 0) when exists (select 1 from drv where drv.cat = 'support') then coalesce(ds.part, 0) else coalesce(rev.part, 0) end
    from public.business_units b left join rev on rev.bu = b.id left join drv dm on dm.cat = 'mid' and dm.bu = b.id left join drv ds on ds.cat = 'support' and ds.bu = b.id left join fix on fix.bu = b.id
   where b.org_id = p_org
$$;

-- The cost of some months by vertical, as the sheets and the rules stand now. Every vertical has a row in every month.
-- bu null: the part that nobody has, because revenue was posted without a vertical.
create or replace function private.dept_month_live(p_org uuid, p_keys text[]) returns table (k text, bu uuid, direct numeric, mid numeric, support numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  with l as (select x.fiscal_year k, x.allocation, x.business_unit_id bu, sum(x.amount_inr) amt from public.dept_cost_lines x where x.org_id = p_org and x.fiscal_year = any (p_keys) group by 1, 2, 3),
  t as (select l.k, split_part(l.k, ' M', 1) fy, coalesce(sum(l.amt) filter (where l.allocation = 'mid'), 0) mid, coalesce(sum(l.amt) filter (where l.allocation = 'common'), 0) sup from l group by 1),
  part as materialized (select y.fy, p.bu, p.mid, p.support from (select distinct t.fy from t) y, lateral private.dept_shared(p_org, y.fy) p),
  left_ as (select part.fy, 1 - sum(part.mid) mid, 1 - sum(part.support) support from part group by 1)
  select t.k, part.bu, coalesce(d.amt, 0), t.mid * part.mid, t.sup * part.support from t join part on part.fy = t.fy left join l d on d.k = t.k and d.allocation = 'vertical' and d.bu = part.bu
  union all
  select t.k, null, 0, case when abs(left_.mid) > 1e-9 then t.mid * left_.mid else 0 end, case when abs(left_.support) > 1e-9 then t.sup * left_.support else 0 end from t join left_ on left_.fy = t.fy
$$;

-- The same, with a closed month as it was when it closed. p_all: months that are not frozen too.
create or replace function private.dept_month_cost(p_org uuid, p_all boolean) returns table (k text, bu uuid, direct numeric, mid numeric, support numeric, frozen boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with fz as (select f.fiscal_year k from public.dept_cost_freezes f where f.org_id = p_org),
  want as (select array(select distinct x.fiscal_year from public.dept_cost_lines x where x.org_id = p_org and x.fiscal_year like '% M__' and (p_all or x.fiscal_year in (select fz.k from fz))
                           and x.fiscal_year not in (select c.fiscal_year from public.dept_cost_closed c where c.org_id = p_org)) ks)
  select c.fiscal_year, c.business_unit_id, c.direct_inr, c.mid_inr, c.support_inr, true from public.dept_cost_closed c where c.org_id = p_org
  union all
  select v.k, v.bu, v.direct, v.mid, v.support, v.k in (select fz.k from fz) from want, private.dept_month_live(p_org, want.ks) v
$$;

-- Frozen months as the P&L functions below take them: in place of the ledger accounts that are neither payroll nor travel.
create or replace function private.dept_pl_cost(p_org uuid) returns table (pid uuid, bu uuid, cost numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, c.bu, c.direct + c.mid + c.support from private.dept_month_cost(p_org, false) c join public.fiscal_periods p on p.org_id = p_org and private.month_key(p.start_date) = c.k where c.frozen
$$;

-- For the pages. Finance, the CFO and the Owner also get the months not frozen yet; a Business Head gets the frozen months of their own vertical.
create or replace function public.fn_dept_month_cost()
returns table (fiscal_year text, business_unit_id uuid, direct numeric, mid numeric, support numeric, frozen boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.k, c.bu, c.direct, c.mid, c.support, c.frozen
    from (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1) me, private.dept_month_cost(me.org_id, me.role in ('owner','cfo','finance')) c
   where me.role <> 'bh' or c.bu in (select private.own_bu_ids())
$$;
-- The frozen months of every vertical, for the server alone: a Business Head's part of what the cost drivers share is worked out from the whole company there.
create or replace function public.fn_dept_frozen_cost(p_org uuid)
returns table (fiscal_year text, business_unit_id uuid, direct numeric, mid numeric, support numeric, frozen boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  select c.k, c.bu, c.direct, c.mid, c.support, c.frozen from private.dept_month_cost(p_org, false) c
$$;

-- As in 011, with the months for Finance, the CFO and the Owner only.
create or replace function public.fn_dept_cost_approved()
returns table (fiscal_year text, allocation text, business_unit_id uuid, amount numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.fiscal_year, l.allocation,
         case when m.role::text <> 'bh' or b.manager_user_id = auth.uid() then l.business_unit_id end,
         sum(l.amount_inr)
    from (select * from public.org_members where user_id = auth.uid() limit 1) m
    join public.dept_cost_sheets s on s.org_id = m.org_id and s.status = 'approved' and (s.fiscal_year not like '% M__' or m.role::text in ('owner','cfo','finance'))
    join public.dept_cost_lines l on l.org_id = s.org_id and l.department = s.department and l.fiscal_year = s.fiscal_year
    left join public.business_units b on b.id = l.business_unit_id
   group by 1, 2, 3
$$;

-- Closing a month in Month Close keeps each vertical's part; reopening lets it follow the rules again.
create or replace function private.keep_dept_month() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_k text := private.month_key(new.start_date);
begin
  if new.status is not distinct from old.status then return new; end if;
  delete from public.dept_cost_closed c where c.org_id = new.org_id and c.fiscal_year = v_k;
  if new.status = 'closed' and exists (select 1 from public.dept_cost_freezes f where f.org_id = new.org_id and f.fiscal_year = v_k) then
    insert into public.dept_cost_closed (org_id, fiscal_year, business_unit_id, direct_inr, mid_inr, support_inr) select new.org_id, v.k, v.bu, v.direct, v.mid, v.support from private.dept_month_live(new.org_id, array[v_k]) v;
  end if;
  return new;
end $$;
drop trigger if exists keep_dept_month on public.fiscal_periods;
create trigger keep_dept_month after update of status on public.fiscal_periods for each row execute function private.keep_dept_month();

-- Variance Accountability (023) and Month Close (028), with the frozen cost of a month. Nothing else in them is changed.
create or replace function private.variance_figures(p_org uuid)
returns table (bu uuid, period_id uuid, label text, month_end date, posted_on date, last_month boolean, revenue numeric, revenue_aop numeric, ebitda numeric, ebitda_aop numeric, on_sample boolean, has_revenue boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with per as (
    select p.id, p.period_label, p.end_date, row_number() over (order by p.start_date) seq from public.fiscal_periods p
     where p.org_id = p_org and p.start_date >= make_date(public.fn_dept_fy_start(), 4, 1) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)
       and p.end_date < (now() at time zone 'Asia/Kolkata')::date
  ), dep as materialized (
    select d.pid, d.bu, d.cost from private.dept_pl_cost(p_org) d
  ), led as (
    select l.business_unit_id bu, j.period_id pid,
           coalesce(sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue'), 0) rev,
           coalesce(sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and not (private.cost_kind(c.account_name) = 'other' and j.period_id in (select dep.pid from dep))), 0) cost,
           bool_or(c.account_type = 'revenue') has_rev, bool_or(c.account_type = 'expense') has_cost,
           bool_or(j.created_by is null) smp, min((coalesce(j.posted_at, j.created_at) at time zone 'Asia/Kolkata')::date) posted
      from public.journal_entry_lines l join public.journal_entries j on j.id = l.journal_entry_id join per on per.id = j.period_id
      join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), pl as (
    select b.business_unit_id bu, b.period_id pid,
           coalesce(sum(b.amount) filter (where c.account_type = 'revenue'), 0) rev, coalesce(sum(b.amount) filter (where c.account_type = 'expense'), 0) cost
      from public.budget_lines b join public.chart_of_accounts c on c.id = b.account_id
     where b.budget_id = (select g.id from public.budgets g where g.org_id = p_org
             and g.fiscal_year = 'FY ' || public.fn_dept_fy_start() || '-' || right((public.fn_dept_fy_start() + 1)::text, 2) order by g.created_at desc limit 1) group by 1, 2
  ), mon as (
    select per.id pid, min(led.posted) posted from per join led on led.pid = per.id group by per.id having bool_or(led.has_rev) and bool_or(led.has_cost)
  ), top as (select max(per.seq) seq from per join mon on mon.pid = per.id)
  select u.id, per.id, per.period_label, per.end_date, mon.posted, per.seq = top.seq,
         sum(coalesce(led.rev, 0)) over w, sum(coalesce(pl.rev, 0)) over w,
         sum(coalesce(led.rev, 0) - coalesce(led.cost, 0) - coalesce(dep.cost, 0)) over w, sum(coalesce(pl.rev, 0) - coalesce(pl.cost, 0)) over w,
         coalesce(bool_or(led.smp) over w, false), coalesce(led.has_rev, false) -- this month's revenue is in
    from public.business_units u cross join per cross join top
    left join mon on mon.pid = per.id left join led on led.bu = u.id and led.pid = per.id left join pl on pl.bu = u.id and pl.pid = per.id left join dep on dep.bu = u.id and dep.pid = per.id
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
    select d.pid, round(sum(d.cost), 2) cost from private.dept_pl_cost(p_org) d group by 1
  ), led as (
    select j.period_id pid, l.business_unit_id bu, sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue') rev,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense') cost,
           sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense' and private.cost_kind(c.account_name) = 'other') other, count(*) filter (where l.business_unit_id is null)::int loose
      from public.journal_entries j join per on per.id = j.period_id join public.journal_entry_lines l on l.journal_entry_id = j.id join public.chart_of_accounts c on c.id = l.account_id
     where j.org_id = p_org and j.status = 'posted' and c.account_type in ('revenue','expense') group by 1, 2
  ), tot as (
    select led.pid, sum(led.rev) rev, sum(led.cost) cost, sum(led.other) other, sum(led.loose)::int loose from led group by 1
  ), gap as ( -- verticals with an AOP for the month and no revenue in it
    select per.id pid, array_agg(distinct b.name) names from per
      join public.budget_lines x on x.period_id = per.id
      join (select distinct on (g.fiscal_year) g.id from public.budgets g where g.org_id = p_org order by g.fiscal_year, g.created_at desc) cur on cur.id = x.budget_id
      join public.chart_of_accounts c on c.id = x.account_id and c.account_type = 'revenue'
      join public.business_units b on b.id = x.business_unit_id and b.is_active
     where x.amount > 0 and not exists (select 1 from led where led.pid = per.id and led.bu = b.id and led.rev is not null) group by 1
  )
  select per.id, per.period_label, per.start_date, per.end_date, per.shut, per.over_, coalesce(tot.rev, 0), coalesce(tot.cost, 0) - case when dep.pid is null then 0 else coalesce(tot.other, 0) - dep.cost end,
         coalesce(sums.drafts, 0), coalesce(sums.unbalanced, 0), coalesce(sums.smp, 0), coalesce(tot.loose, 0), coalesce(gap.names, '{}'),
         array_remove(array[
           case when not per.over_ then 'The month has not ended' end,
           case when tot.rev is null then 'Revenue is not posted' end,
           case when tot.cost is null then 'Cost is not posted' end,
           case when dep.pid is null and exists (select 1 from public.dept_cost_lines x where x.org_id = p_org and x.fiscal_year like split_part(private.month_key(per.start_date), ' M', 1) || ' M__') then 'Department cost is not frozen' end,
           case when sums.smp > 0 then 'It still holds sample figures' end,
           case when sums.drafts > 0 then sums.drafts || case when sums.drafts = 1 then ' journal entry is not posted' else ' journal entries are not posted' end end,
           case when sums.unbalanced > 0 then sums.unbalanced || case when sums.unbalanced = 1 then ' journal entry does not balance' else ' journal entries do not balance' end end], null)
    from per left join sums on sums.pid = per.id left join tot on tot.pid = per.id left join gap on gap.pid = per.id left join dep on dep.pid = per.id
$$;

-- ---- 5. The Excel import -----------------------------------------------------
-- As in 021, except that a frozen month is left as it is, and so is what departments added this year. An added expense
-- that the file now carries itself gives way to the file's line. A month the file does not reach stays when Finance has
-- typed figures in it, and goes when it came from an earlier file.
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
  for s in select * from public.dept_cost_sheets q where q.org_id = a.org_id and q.loaded and split_part(q.fiscal_year, ' M', 1) = p_fy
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
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.load', 'Loaded the ' || p_fy || ' cost sheet from Excel', jsonb_build_object('fiscal_year',p_fy,'lines',n,'aop_inr',(select sum((l ->> 'amount_inr')::numeric) from jsonb_array_elements(p_aop) l),'actual_months',jsonb_array_length(p_actual),'frozen_months',to_jsonb(v_locked),'added_now_in_file',v_given));
  return n;
end $$;

-- ---- Who may call what -------------------------------------------------------
do $$ declare f record; begin
  for f in select o.oid::regprocedure as sig from pg_proc o join pg_namespace n on n.oid = o.pronamespace where n.nspname = 'private' and o.proname = any (array[
      'plain','month_key','month_name','cost_kind','lock_months','dept_sheet_closed','dept_locked','dept_month_shut','guard_frozen_month','dept_check_charge','dept_put_month','dept_touch','revenue_by_unit','allocation_shares',
      'dept_shared','dept_month_live','dept_month_cost','dept_pl_cost','keep_dept_month','variance_figures','month_books']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
revoke all on function public.fn_dept_year_save(text,text,integer,jsonb,jsonb), public.fn_dept_sheet_save(text,text,integer,jsonb,jsonb,text,integer,jsonb,jsonb), public.fn_dept_year_actual(text),
  public.fn_dept_months_save(text,text,jsonb,jsonb,jsonb), public.fn_dept_months_freeze(text,jsonb,boolean,text), public.fn_dept_month_cost(), public.fn_dept_cost_approved(), public.fn_allocation_shares(), public.fn_dept_cost_load(text,jsonb,jsonb) from public, anon;
grant execute on function public.fn_dept_year_save(text,text,integer,jsonb,jsonb), public.fn_dept_sheet_save(text,text,integer,jsonb,jsonb,text,integer,jsonb,jsonb), public.fn_dept_year_actual(text),
  public.fn_dept_months_save(text,text,jsonb,jsonb,jsonb), public.fn_dept_months_freeze(text,jsonb,boolean,text), public.fn_dept_month_cost(), public.fn_dept_cost_approved(), public.fn_allocation_shares(), public.fn_dept_cost_load(text,jsonb,jsonb) to authenticated;
revoke all on function public.fn_dept_frozen_cost(uuid) from public, anon, authenticated;
grant execute on function public.fn_dept_frozen_cost(uuid) to service_role;
