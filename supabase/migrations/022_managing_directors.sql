-- A Business Head's AOP goes to their Managing Director first. Once approved
-- there it moves on to Finance, then the CEO / CFO, as before.
--   draft → md_review → submitted → finance_updated → approved
-- A vertical without a Managing Director goes straight to Finance, as today.
-- Also: which branch belongs to which director. Nothing is mapped here; the
-- Owner or CFO does that on the Reporting Structure screen.

create table if not exists public.managing_directors (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations(id) on delete cascade,
  name       text not null check (length(btrim(name)) between 1 and 120),
  user_id    uuid, -- their login; can be added later
  created_at timestamptz not null default now(),
  unique (org_id, user_id)
);
alter table public.managing_directors enable row level security;
revoke all on public.managing_directors from anon, authenticated;
grant select, insert, update, delete on public.managing_directors to authenticated;
create policy member_read on public.managing_directors for select to authenticated using (org_id in (select public.user_org_ids()));
create policy role_insert on public.managing_directors for insert to authenticated with check (org_id in (select private.orgs_as('{owner,cfo}')));
create policy role_update on public.managing_directors for update to authenticated
  using (org_id in (select private.orgs_as('{owner,cfo}'))) with check (org_id in (select private.orgs_as('{owner,cfo}')));
create policy role_delete on public.managing_directors for delete to authenticated using (org_id in (select private.orgs_as('{owner,cfo}')));

alter table public.business_units  add column if not exists managing_director_id uuid references public.managing_directors(id) on delete set null;
alter table public.branches        add column if not exists business_unit_id uuid references public.business_units(id) on delete set null;
alter table public.aop_submissions add column if not exists md_by uuid, add column if not exists md_at timestamptz;

-- Verticals that report to the caller.
create or replace function private.md_bu_ids() returns setof uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select b.id from public.managing_directors d
    join public.business_units b on b.managing_director_id = d.id and b.org_id = d.org_id
    join public.org_members m on m.org_id = d.org_id and m.user_id = d.user_id
   where d.user_id = auth.uid()
$$;
revoke all on function private.md_bu_ids() from public, anon;
grant execute on function private.md_bu_ids() to authenticated;

-- They read those verticals' plans, and nothing more.
create policy md_read on public.aop_plan_lines  for select to authenticated using (business_unit_id in (select private.md_bu_ids()));
create policy md_read on public.aop_cost_lines  for select to authenticated using (business_unit_id in (select private.md_bu_ids()));
create policy md_read on public.aop_submissions for select to authenticated using (business_unit_id in (select private.md_bu_ids()));
create policy md_read on public.clients         for select to authenticated using (business_unit_id in (select private.md_bu_ids()));

-- A plan with the Managing Director is closed for typing, like any submitted one.
create or replace function private.plan_open(p_org uuid, p_bu uuid, p_fy text) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from public.aop_submissions s where s.org_id = p_org and s.business_unit_id = p_bu
                        and s.fiscal_year = p_fy and s.status in ('md_review','submitted','finance_updated','approved'))
     and not exists (select 1 from public.aop_versions v where v.org_id = p_org and v.fiscal_year = p_fy
                        and v.status in ('frozen','approved'))
$$;

do $$
declare
  w text;
  own constant text := 'org_id in (select private.orgs_as(''{bh}'')) and business_unit_id in (select private.own_bu_ids())';
begin
  drop policy if exists role_insert on public.aop_submissions;
  drop policy if exists role_update on public.aop_submissions;
  -- As in 016, with md_review added to what a Business Head's submission may become.
  w := format('%s and status in (''md_review'',''submitted'') and submitted_by = (select auth.uid()) and overhead_cost = 0 and md_by is null and md_at is null and finance_by is null and finance_at is null and decided_by is null and decided_at is null', own);
  execute format($p$create policy role_insert on public.aop_submissions for insert to authenticated with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}')) or (%s))$p$, w);
  execute format($p$create policy role_update on public.aop_submissions for update to authenticated using (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status in ('submitted','finance_updated'))
      or (%s and status not in ('md_review','submitted','finance_updated','approved')))
    with check (
      org_id in (select private.orgs_as('{owner,cfo,ceo}'))
      or (org_id in (select private.orgs_as('{finance}')) and status = 'finance_updated') or (%s))$p$, own, w);
end $$;

-- Whatever a screen or a direct call sends, a new submission stops at the
-- Managing Director, and nobody can carry it past them. Runs as the caller, so
-- fn_aop_md_decide below (which runs as its owner) is the only way through.
create or replace function private.route_to_md() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare
  v_was text := case when tg_op = 'UPDATE' then old.status end;
  v_in_review constant text[] := array['md_review','submitted','finance_updated','approved'];
  v_md boolean;
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'UPDATE' then new.md_by := old.md_by; new.md_at := old.md_at; else new.md_by := null; new.md_at := null; end if;
  if new.status <> all (v_in_review) then return new; end if;
  if v_was = 'md_review' then
    if new.status = 'md_review' then return new; end if;
    raise exception 'The Managing Director has to approve this plan first.' using errcode = '42501';
  end if;
  if v_was = any (v_in_review) then
    if new.status = 'md_review' then new.status := v_was; end if;
    return new;
  end if;

  new.md_by := null; new.md_at := null;
  select b.managing_director_id is not null into v_md from public.business_units b where b.id = new.business_unit_id;
  if new.status in ('md_review','submitted') then
    new.status := case when v_md then 'md_review' else 'submitted' end;
  elsif v_md then
    raise exception 'The Managing Director has to approve this plan first.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function private.route_to_md() from public, anon, authenticated;
drop trigger if exists route_to_md on public.aop_submissions;
create trigger route_to_md before insert or update on public.aop_submissions for each row execute function private.route_to_md();

-- The Managing Director's decision. The Owner may decide for them, for example
-- before they have a login; the record shows who did.
create or replace function public.fn_aop_md_decide(p_bu uuid, p_fy text, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare s public.aop_submissions; v_status text := case when p_approve then 'submitted' else 'changes_requested' end;
begin
  select * into s from public.aop_submissions where business_unit_id = p_bu and fiscal_year = p_fy
     and (p_bu in (select private.md_bu_ids()) or org_id in (select private.orgs_as('{owner}'))) for update;
  if not found then raise exception 'This plan is not with you.' using errcode = '42501'; end if;
  if s.status <> 'md_review' then raise exception 'This plan is not waiting for the Managing Director.' using errcode = '23514'; end if;
  if p_approve is null then raise exception 'Choose approve or send back.' using errcode = '22023'; end if;
  if not p_approve and coalesce(btrim(p_note), '') = '' then raise exception 'Write what has to change.' using errcode = '22023'; end if;
  update public.aop_submissions set status = v_status, updated_at = now(),
    md_by = case when p_approve then auth.uid() end, md_at = case when p_approve then now() end,
    decided_by = case when not p_approve then auth.uid() end, decided_at = case when not p_approve then now() end,
    decision_note = case when not p_approve then left(btrim(p_note), 1000) end
   where id = s.id;
  return v_status;
end $$;
revoke all on function public.fn_aop_md_decide(uuid, text, boolean, text) from public, anon;
grant execute on function public.fn_aop_md_decide(uuid, text, boolean, text) to authenticated;

-- ---- The mapping --------------------------------------------------------------
-- Finance may edit verticals, but who approves whose plan is for the Owner and CFO.
create or replace function private.guard_md_mapping() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.managing_director_id is not distinct from (case when tg_op = 'UPDATE' then old.managing_director_id end) then return new; end if;
  if current_user in ('authenticated', 'anon') and new.org_id not in (select private.orgs_as('{owner,cfo}')) then
    raise exception 'Only the Owner or CFO can change who a vertical reports to.' using errcode = '42501';
  end if;
  if new.managing_director_id is not null and not exists (select 1 from public.managing_directors d where d.id = new.managing_director_id and d.org_id = new.org_id) then
    raise exception 'That Managing Director belongs to another company.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists guard_md_mapping on public.business_units;
create trigger guard_md_mapping before insert or update on public.business_units for each row execute function private.guard_md_mapping();

create or replace function private.guard_branch_director() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.business_unit_id is not null and not exists (select 1 from public.business_units b where b.id = new.business_unit_id and b.org_id = new.org_id) then
    raise exception 'That director belongs to another company.' using errcode = '23514';
  end if;
  return new;
end $$;
drop trigger if exists guard_branch_director on public.branches;
create trigger guard_branch_director before insert or update on public.branches for each row execute function private.guard_branch_director();

-- Plans already on their way follow the change, and reminders copy the Managing
-- Director (reporting_manager_user_id is what the reminder job reads).
create or replace function private.follow_md_mapping() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  if new.managing_director_id is not distinct from old.managing_director_id then return null; end if;
  select user_id into v_user from public.managing_directors where id = new.managing_director_id;
  update public.business_units set reporting_manager_user_id = v_user where id = new.id and reporting_manager_user_id is distinct from v_user;
  if new.managing_director_id is null then
    update public.aop_submissions set status = 'submitted', updated_at = now() where business_unit_id = new.id and status = 'md_review';
  else
    update public.aop_submissions set status = 'md_review', updated_at = now() where business_unit_id = new.id and status = 'submitted' and md_at is null;
  end if;
  return null;
end $$;
drop trigger if exists follow_md_mapping on public.business_units;
create trigger follow_md_mapping after update of managing_director_id on public.business_units for each row execute function private.follow_md_mapping();

create or replace function private.follow_md_login() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.user_id is not null and not exists (select 1 from public.org_members m where m.org_id = new.org_id and m.user_id = new.user_id) then
    raise exception 'That login is not a member of this company.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.org_id <> old.org_id then raise exception 'A Managing Director cannot be moved to another company.' using errcode = '23514'; end if;
    update public.business_units set reporting_manager_user_id = new.user_id where managing_director_id = new.id and reporting_manager_user_id is distinct from new.user_id;
  end if;
  return null;
end $$;
drop trigger if exists follow_md_login on public.managing_directors;
create trigger follow_md_login after insert or update on public.managing_directors for each row execute function private.follow_md_login();
revoke all on function private.guard_md_mapping(), private.guard_branch_director(), private.follow_md_mapping(), private.follow_md_login() from public, anon, authenticated;

-- Saves the whole Reporting Structure screen at once, or nothing. Runs as the
-- caller, so the rules above still apply.
--   p_mds      [{"id","name","user_id"}]   everyone on the screen; missing ones are removed
--   p_units    {"<vertical>": "<managing director or null>"}
--   p_branches {"<branch>": "<vertical or null>"}
create or replace function public.fn_save_reporting(p_org uuid, p_mds jsonb, p_units jsonb, p_branches jsonb) returns void
language plpgsql set search_path = public, pg_temp as $$
begin
  if p_org not in (select private.orgs_as('{owner,cfo}')) then
    raise exception 'Only the Owner or CFO can change the reporting structure.' using errcode = '42501';
  end if;
  update public.managing_directors d set user_id = null -- first, so a login can move from one person to another
   where d.org_id = p_org and d.user_id is not null and not exists (
     select 1 from jsonb_to_recordset(p_mds) as x(id uuid, user_id uuid) where x.id = d.id and x.user_id = d.user_id);
  insert into public.managing_directors as d (id, org_id, name, user_id)
    select x.id, p_org, btrim(x.name), x.user_id from jsonb_to_recordset(p_mds) as x(id uuid, name text, user_id uuid)
    on conflict (id) do update set name = excluded.name, user_id = excluded.user_id where d.org_id = p_org;
  update public.business_units b set managing_director_id = x.value::uuid
    from jsonb_each_text(p_units) as x where b.id = x.key::uuid and b.org_id = p_org and b.managing_director_id is distinct from x.value::uuid;
  delete from public.managing_directors d where d.org_id = p_org and d.id not in (select (x ->> 'id')::uuid from jsonb_array_elements(p_mds) x);
  update public.branches b set business_unit_id = x.value::uuid
    from jsonb_each_text(p_branches) as x where b.id = x.key::uuid and b.org_id = p_org and b.business_unit_id is distinct from x.value::uuid;
end $$;
revoke all on function public.fn_save_reporting(uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.fn_save_reporting(uuid, jsonb, jsonb, jsonb) to authenticated;
