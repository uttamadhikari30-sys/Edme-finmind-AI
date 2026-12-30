-- 027: a department can type its own cost for the months left in this year (the
--      "JFM" column) beside next year's AOP. A line without one keeps the estimate
--      worked out from its average actual.
-- Adds one table and one function; nothing that exists is changed. Safe to run twice.

create table if not exists public.dept_cost_estimates (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null,
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'), -- the AOP it was entered with
  line_key     text not null check (length(line_key) between 1 and 600),       -- the current-year line, as in dept_cost_lines.source_key
  from_month   smallint not null check (from_month between 1 and 12),          -- first month covered, April = 1; always up to March
  amount_inr   numeric not null check (amount_inr >= 0 and amount_inr <= 1000000000000),
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  primary key (org_id, department, fiscal_year, line_key)
);
alter table public.dept_cost_estimates enable row level security;
revoke all on public.dept_cost_estimates from public, anon, authenticated;
grant select on public.dept_cost_estimates to authenticated;
grant all on public.dept_cost_estimates to service_role;

-- Seen by the same people, at the same step, as the cost lines (019).
drop policy if exists dept_estimates_read on public.dept_cost_estimates;
create policy dept_estimates_read on public.dept_cost_estimates for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department = 'finance' and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                     where s.status in ('draft','submitted','returned'))));

-- Saves the lines and the typed figures together. Who may save, frozen sheets and
-- stale copies are all decided by fn_dept_cost_save; if it refuses, nothing is stored.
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
  if a.kind in ('finance','cfo') and not (a.kind = 'finance' and p_department = 'finance') and was <> now_ then
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.estimate', private.dept_label(p_department) || ' estimate for the rest of the year changed during review',
      jsonb_build_object('department',p_department,'fiscal_year',p_fy,'before',was,'after',now_));
  end if;
  return v;
end $$;
revoke all on function public.fn_dept_cost_save_sheet(text,text,integer,jsonb,jsonb) from public, anon;
grant execute on function public.fn_dept_cost_save_sheet(text,text,integer,jsonb,jsonb) to authenticated;
