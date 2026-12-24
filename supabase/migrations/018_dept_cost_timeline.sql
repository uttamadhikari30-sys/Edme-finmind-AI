-- Dates for each step of the department cost flow, one set per year, and a
-- record of every reminder. Who is reminded and when is in lib/dept-costs/timeline.ts.

create table if not exists public.dept_cost_deadlines (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  submit_by    date not null,
  head_by      date not null,
  cfo_by       date not null,
  set_by_name  text,
  updated_at   timestamptz not null default now(),
  primary key (org_id, fiscal_year),
  check (submit_by <= head_by and head_by <= cfo_by)
);

-- One row per department, step and day, so nobody is reminded twice in a day.
create table if not exists public.dept_cost_reminders (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  fiscal_year  text not null,
  department   text not null,
  step         text not null check (step in ('submit','head','cfo')),
  run_on       date not null,
  days_left    integer not null,
  sent_to      jsonb not null default '[]',
  escalated_to jsonb not null default '[]',
  sent         boolean not null default false,
  detail       text,
  created_at   timestamptz not null default now(),
  primary key (org_id, fiscal_year, department, step, run_on)
);

alter table public.dept_cost_deadlines enable row level security;
alter table public.dept_cost_reminders enable row level security;
revoke all on public.dept_cost_deadlines, public.dept_cost_reminders from anon, authenticated;
grant select on public.dept_cost_deadlines, public.dept_cost_reminders to authenticated;
grant all on public.dept_cost_deadlines, public.dept_cost_reminders to service_role;

drop policy if exists dept_deadlines_read on public.dept_cost_deadlines;
create policy dept_deadlines_read on public.dept_cost_deadlines for select to authenticated
  using (org_id in (select a.org_id from public.fn_dept_actor() a));
drop policy if exists dept_reminders_read on public.dept_cost_reminders;
create policy dept_reminders_read on public.dept_cost_reminders for select to authenticated
  using (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo')));

-- Finance or the CFO sets the dates. All three empty removes them, which stops the reminders.
create or replace function public.fn_dept_deadline_set(p_fy text, p_submit_by date, p_head_by date, p_cfo_by date)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; o public.dept_cost_deadlines; y integer := public.fn_dept_fy_start(); today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into a from public.fn_dept_actor() x where x.kind in ('cfo','finance') limit 1;
  if a.org_id is null then raise exception 'Only Finance or the CFO can set the dates.'; end if;
  if p_fy is null or p_fy not in ('FY ' || y || '-' || right((y+1)::text,2), 'FY ' || (y+1) || '-' || right((y+2)::text,2)) then raise exception 'Dates can be set for the current year and next year only.'; end if;
  if p_submit_by is null and p_head_by is null and p_cfo_by is null then
    delete from public.dept_cost_deadlines where org_id = a.org_id and fiscal_year = p_fy;
    perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.timeline', 'Removed the ' || p_fy || ' department cost dates', jsonb_build_object('fiscal_year',p_fy));
    return;
  end if;
  if p_submit_by is null or p_head_by is null or p_cfo_by is null then raise exception 'Enter all three dates.'; end if;
  if p_submit_by > p_head_by or p_head_by > p_cfo_by then raise exception 'The dates must be in order: department, then head, then CFO.'; end if;
  if p_cfo_by > today + 400 then raise exception 'That date is more than a year away.'; end if;
  select * into o from public.dept_cost_deadlines where org_id = a.org_id and fiscal_year = p_fy;
  if p_submit_by < today and p_submit_by is distinct from o.submit_by then raise exception 'The submission date has already passed. Choose today or later.'; end if;
  insert into public.dept_cost_deadlines (org_id, fiscal_year, submit_by, head_by, cfo_by, set_by_name)
    values (a.org_id, p_fy, p_submit_by, p_head_by, p_cfo_by, a.person)
    on conflict (org_id, fiscal_year) do update set submit_by = excluded.submit_by, head_by = excluded.head_by, cfo_by = excluded.cfo_by, set_by_name = excluded.set_by_name, updated_at = now();
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.timeline', 'Set the ' || p_fy || ' department cost dates', jsonb_build_object('fiscal_year',p_fy,'submit_by',p_submit_by,'head_by',p_head_by,'cfo_by',p_cfo_by));
end $$;
revoke all on function public.fn_dept_deadline_set(text,date,date,date) from public, anon;
grant execute on function public.fn_dept_deadline_set(text,date,date,date) to authenticated;
