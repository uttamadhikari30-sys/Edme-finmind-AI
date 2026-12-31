-- Groups of verticals for the P&L, such as Asset 1, Asset 2 and New Teams. Reporting Structure now saves them, the
-- business each vertical belongs to, and new branches, together with who reports to whom.
-- Also: a Managing Director who heads a vertical does not approve their own plan. It goes straight to Finance.
-- Nothing is mapped here; the Owner or CFO does that on the screen.

create table if not exists public.vertical_groupings (
  org_id     uuid primary key references public.organizations(id) on delete cascade,
  -- [{"id","name","groups":[{"id","name","units":["<vertical>"]}]}]; read by lib/groups.ts
  groupings  jsonb not null default '[]'::jsonb check (jsonb_typeof(groupings) = 'array' and length(groupings::text) <= 200000),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.vertical_groupings enable row level security;
revoke all on public.vertical_groupings from anon, authenticated;
grant select, insert, update on public.vertical_groupings to authenticated;
drop policy if exists member_read on public.vertical_groupings;
drop policy if exists role_insert on public.vertical_groupings;
drop policy if exists role_update on public.vertical_groupings;
create policy member_read on public.vertical_groupings for select to authenticated using (org_id in (select public.user_org_ids()));
create policy role_insert on public.vertical_groupings for insert to authenticated with check (org_id in (select private.orgs_as('{owner,cfo}')));
create policy role_update on public.vertical_groupings for update to authenticated
  using (org_id in (select private.orgs_as('{owner,cfo}'))) with check (org_id in (select private.orgs_as('{owner,cfo}')));

-- As in 022, except for the vertical that the Managing Director heads.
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
  select b.managing_director_id is not null and not coalesce(d.user_id = b.manager_user_id, false) into v_md
    from public.business_units b left join public.managing_directors d on d.id = b.managing_director_id where b.id = new.business_unit_id;
  if new.status in ('md_review','submitted') then
    new.status := case when v_md then 'md_review' else 'submitted' end;
  elsif v_md then
    raise exception 'The Managing Director has to approve this plan first.' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function private.follow_md_mapping() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_user uuid;
begin
  if new.managing_director_id is not distinct from old.managing_director_id then return null; end if;
  select user_id into v_user from public.managing_directors where id = new.managing_director_id;
  update public.business_units set reporting_manager_user_id = v_user where id = new.id and reporting_manager_user_id is distinct from v_user;
  if new.managing_director_id is null or coalesce(v_user = new.manager_user_id, false) then
    update public.aop_submissions set status = 'submitted', updated_at = now() where business_unit_id = new.id and status = 'md_review';
  else
    update public.aop_submissions set status = 'md_review', updated_at = now() where business_unit_id = new.id and status = 'submitted' and md_at is null;
  end if;
  return null;
end $$;

create or replace function private.follow_md_login() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.user_id is not null and not exists (select 1 from public.org_members m where m.org_id = new.org_id and m.user_id = new.user_id) then
    raise exception 'That login is not a member of this company.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    if new.org_id <> old.org_id then raise exception 'A Managing Director cannot be moved to another company.' using errcode = '23514'; end if;
    update public.business_units set reporting_manager_user_id = new.user_id where managing_director_id = new.id and reporting_manager_user_id is distinct from new.user_id;
    -- The login may show that this person heads one of the verticals: its plan does not wait for them.
    update public.aop_submissions s set status = 'submitted', updated_at = now() from public.business_units b
     where b.managing_director_id = new.id and b.manager_user_id = new.user_id and s.business_unit_id = b.id and s.status = 'md_review';
  end if;
  return null;
end $$;
revoke all on function private.route_to_md(), private.follow_md_mapping(), private.follow_md_login() from public, anon, authenticated;

-- Saves the whole Reporting Structure screen at once, or nothing. Runs as the caller, so the rules above still apply.
-- What is left out stays as it is.
--   p_mds          [{"id","name","user_id"}]   everyone on the screen; missing ones are removed
--   p_units        {"<vertical>": "<managing director or null>"}
--   p_branches     {"<branch>": "<vertical or null>"}
--   p_teams        {"<vertical>": "<reporting unit or null>"}
--   p_groupings    as in vertical_groupings
--   p_new_branches [{"name","code","unit"}]
drop function if exists public.fn_save_reporting(uuid, jsonb, jsonb, jsonb);
create or replace function public.fn_save_reporting(p_org uuid, p_mds jsonb, p_units jsonb, p_branches jsonb,
  p_teams jsonb default null, p_groupings jsonb default null, p_new_branches jsonb default null) returns void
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

  if p_teams is not null then
    if exists (select 1 from jsonb_each_text(p_teams) as x where x.value is not null and not exists (
        select 1 from public.reporting_units r where r.id = x.value::uuid and r.org_id = p_org)) then
      raise exception 'That business belongs to another company.' using errcode = '23514';
    end if;
    update public.business_units b set reporting_unit_id = x.value::uuid
      from jsonb_each_text(p_teams) as x where b.id = x.key::uuid and b.org_id = p_org and b.reporting_unit_id is distinct from x.value::uuid;
  end if;
  if p_groupings is not null then
    insert into public.vertical_groupings as g (org_id, groupings, updated_by) values (p_org, p_groupings, auth.uid())
      on conflict (org_id) do update set groupings = excluded.groupings, updated_at = now(), updated_by = excluded.updated_by
      where g.groupings is distinct from excluded.groupings;
  end if;
  if p_new_branches is not null then
    insert into public.branches (org_id, name, code, business_unit_id)
      select p_org, btrim(x.name), btrim(x.code), x.unit from jsonb_to_recordset(p_new_branches) as x(name text, code text, unit uuid);
  end if;
end $$;
revoke all on function public.fn_save_reporting(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.fn_save_reporting(uuid, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to authenticated;
