-- 033: next year's AOP, month by month.
--   1  The cost of a new joiner starts in the joining month.
--   2  New business falls over the months by percentages that Finance, the CFO or the Owner enter: for all verticals,
--      and where wanted for one vertical on its own.
-- Nothing else is entered: a renewal follows the renewal date in the policy list, and all other cost is the same every
-- month (lib/aop/months.ts). No figure that exists is changed. Safe to run twice.

-- ---- 1. Joining month --------------------------------------------------------
-- April is 1, March is 12. What exists starts in April and keeps its amount.
alter table public.aop_cost_lines add column if not exists start_month smallint not null default 1;
alter table public.aop_cost_lines drop constraint if exists aop_cost_lines_start_month_check;
alter table public.aop_cost_lines add constraint aop_cost_lines_start_month_check check (start_month between 1 and 12);

-- ---- 2. New business by month ------------------------------------------------
-- Twelve percentages, April first, that add up to 100.
create or replace function private.is_month_split(p_pct numeric[]) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(cardinality(p_pct) = 12 and (select count(*) = 12 and sum(v) = 100 from unnest(p_pct) v where v between 0 and 100), false)
$$;
revoke all on function private.is_month_split(numeric[]) from public, anon, authenticated;
grant execute on function private.is_month_split(numeric[]) to service_role;

create table if not exists public.aop_month_splits (
  org_id           uuid not null references public.organizations(id) on delete cascade,
  fiscal_year      text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  business_unit_id uuid references public.business_units(id) on delete cascade, -- null: every vertical without percentages of its own
  pct              numeric[] not null check (private.is_month_split(pct)),
  version          integer not null, -- the same in all rows of a year: they are saved together
  updated_at       timestamptz not null default now(),
  updated_by       uuid,
  updated_name     text
);
create unique index if not exists aop_month_splits_one on public.aop_month_splits (org_id, fiscal_year, coalesce(business_unit_id, '00000000-0000-0000-0000-000000000000'::uuid));
alter table public.aop_month_splits enable row level security;
revoke all on public.aop_month_splits from public, anon, authenticated;
grant select on public.aop_month_splits to authenticated; -- changed only through fn_aop_months_save
grant all on public.aop_month_splits to service_role;

-- A Business Head reads what is for all verticals and for their own, a Managing Director also for those that report to them.
drop policy if exists scoped_read on public.aop_month_splits;
create policy scoped_read on public.aop_month_splits for select to authenticated using (
  org_id in (select private.orgs_as('{owner,cfo,ceo,finance,viewer}'))
  or (org_id in (select private.orgs_as('{bh}'))
      and (business_unit_id is null or business_unit_id in (select private.own_bu_ids()) or business_unit_id in (select private.md_bu_ids()))));

-- For the Audit Trail: the percentages by vertical, April to March.
create or replace function private.month_splits_said(p_org uuid, p_fy text) returns jsonb
language sql stable set search_path = public, pg_temp as $$
  select jsonb_object_agg(coalesce(b.code || ' ' || b.name, 'All verticals'), array_to_string(s.pct, ', '))
    from public.aop_month_splits s left join public.business_units b on b.id = s.business_unit_id where s.org_id = p_org and s.fiscal_year = p_fy
$$;
revoke all on function private.month_splits_said(uuid,text) from public, anon, authenticated;

-- p_lines: [{unit, pct: [12]}], unit null for all verticals. They take the place of what was saved; with none, new
-- business follows the months of this year's AOP again. Returns the new version.
create or replace function public.fn_aop_months_save(p_fy text, p_version integer, p_lines jsonb) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare m public.org_members := private.me(); v_n integer; v_units integer; v_bad text; v_was jsonb; v_version integer;
begin
  if m.role is null or m.role::text not in ('owner','cfo','finance') then raise exception 'Only Finance, the CFO or the Owner can enter the monthly percentages.' using errcode = '42501'; end if;
  if private.fy_start(p_fy) is null or private.fy_start(p_fy) < make_date(public.fn_dept_fy_start(), 4, 1) then raise exception 'This year is not valid.'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' then raise exception 'Check the percentages. Each row needs one for every month.'; end if;

  select count(*), count(distinct coalesce(x.unit, '00000000-0000-0000-0000-000000000000')) into v_n, v_units from jsonb_to_recordset(p_lines) x(unit uuid, pct numeric[]);
  if v_n <> v_units or exists (select 1 from jsonb_to_recordset(p_lines) x(unit uuid, pct numeric[])
       where x.unit is not null and not exists (select 1 from public.business_units b where b.id = x.unit and b.org_id = m.org_id and b.is_active)) then
    raise exception 'Check the verticals. Each active vertical can have one row of percentages.';
  end if;
  select case when x.unit is null then 'all verticals' else (select b.name from public.business_units b where b.id = x.unit) end into v_bad
    from jsonb_to_recordset(p_lines) x(unit uuid, pct numeric[])
   where not private.is_month_split(array(select round(v, 2) from unnest(x.pct) with ordinality t(v, i) order by i)) limit 1;
  if v_bad is not null then raise exception 'The percentages of % have to add up to 100.', v_bad; end if;

  -- The lock of the approval: what is approved has been phased by what stands here.
  perform pg_advisory_xact_lock(hashtextextended('aop_mis ' || m.org_id::text || p_fy, 0));
  if private.aop_locked(m.org_id, p_fy) then raise exception 'The % AOP is locked. Reopen it in Board Review first.', p_fy; end if;
  select coalesce(max(s.version), 0) into v_version from public.aop_month_splits s where s.org_id = m.org_id and s.fiscal_year = p_fy;
  if v_version <> coalesce(p_version, 0) then raise exception 'Someone else has changed these percentages. Reload the page to see the latest.'; end if;

  v_was := private.month_splits_said(m.org_id, p_fy);
  delete from public.aop_month_splits where org_id = m.org_id and fiscal_year = p_fy;
  insert into public.aop_month_splits (org_id, fiscal_year, business_unit_id, pct, version, updated_by, updated_name)
    select m.org_id, p_fy, x.unit, array(select trim_scale(round(v, 2)) from unnest(x.pct) with ordinality t(v, i) order by i), v_version + 1, auth.uid(), m.full_name
      from jsonb_to_recordset(p_lines) x(unit uuid, pct numeric[]);
  perform private.note_audit(m.org_id, 'aop.months_save', 'aop_month_splits',
    case when v_n = 0 then 'Set the ' || p_fy || ' new business back to the months of this year''s AOP' else 'Saved the ' || p_fy || ' new business percentages by month' end,
    jsonb_build_object('fiscal_year', p_fy, 'before', v_was, 'after', private.month_splits_said(m.org_id, p_fy)));
  return case when v_n = 0 then 0 else v_version + 1 end;
end $$;
revoke all on function public.fn_aop_months_save(text,integer,jsonb) from public, anon;
grant execute on function public.fn_aop_months_save(text,integer,jsonb) to authenticated;
