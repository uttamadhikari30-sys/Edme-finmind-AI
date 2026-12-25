-- 020_owner_and_audit_protection.sql
-- 1. Only an Owner can make, change or remove an Owner, directly or by invite.
-- 2. A company always keeps at least one Owner.
-- 3. Every role change and removal is written to the audit log by the database.
-- 4. An audit entry always carries the real person who made it.
-- 5. Department logins cannot open a company workspace of their own.
-- 6. Changing or removing a member works again. The two rules below looked up
--    org_members from inside org_members, which PostgreSQL refuses ("infinite
--    recursion"), so every role change from the Users screen failed.
-- Changes rules only. No existing row is touched.

-- ---- 6. Owner and CFO manage members, without the recursion ---------------------
drop policy if exists members_admin_update on public.org_members;
create policy members_admin_update on public.org_members for update to authenticated
  using (org_id in (select private.orgs_as(array['owner','cfo'])))
  with check (org_id in (select private.orgs_as(array['owner','cfo'])));
drop policy if exists members_admin_delete on public.org_members;
create policy members_admin_delete on public.org_members for delete to authenticated
  using (org_id in (select private.orgs_as(array['owner','cfo'])) and user_id <> auth.uid());

-- ---- 1. Who may touch an Owner ------------------------------------------------
-- Runs as the caller on purpose: inside our own server functions current_user is the
-- function owner, so accepting an invite passes here and is checked in that function.
create or replace function public.fn_guard_owner() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
declare v_owner boolean;
begin
  if current_user not in ('authenticated', 'anon') then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_table_name = 'org_members' and tg_op = 'UPDATE' then
    if (new.org_id, new.user_id) is distinct from (old.org_id, old.user_id) then
      raise exception 'A membership cannot be moved to another person or company.' using errcode = '42501';
    end if;
  end if;
  if tg_table_name = 'org_invites' and tg_op <> 'DELETE' then
    new.created_by := case when tg_op = 'INSERT' then auth.uid() else old.created_by end;
  end if;

  if (tg_op <> 'INSERT' and old.role = 'owner') or (tg_op <> 'DELETE' and new.role = 'owner') then
    select exists (select 1 from public.org_members m
      where m.user_id = auth.uid() and m.role = 'owner'
        and m.org_id = case when tg_op = 'DELETE' then old.org_id else new.org_id end) into v_owner;
    if not v_owner then
      raise exception 'Only an Owner can add, change or remove an Owner.' using errcode = '42501';
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists guard_owner on public.org_members;
create trigger guard_owner before insert or update or delete on public.org_members
  for each row execute function public.fn_guard_owner();
drop trigger if exists guard_owner on public.org_invites;
create trigger guard_owner before insert or update or delete on public.org_invites
  for each row execute function public.fn_guard_owner();

-- ---- 2. The last Owner stays, whoever or whatever makes the change --------------
create or replace function public.fn_keep_an_owner() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if old.role <> 'owner' or (tg_op = 'UPDATE' and new.role = 'owner' and new.org_id = old.org_id) then
    return null;
  end if;
  -- One at a time per company, so two Owners cannot remove each other at once.
  perform 1 from public.organizations where id = old.org_id for update;
  if not found then return null; end if; -- the company itself is being deleted
  if not exists (select 1 from public.org_members where org_id = old.org_id and role = 'owner') then
    raise exception 'This is the only Owner. Make someone else an Owner first.' using errcode = '23514';
  end if;
  return null;
end $$;

drop trigger if exists keep_an_owner on public.org_members;
create trigger keep_an_owner after update or delete on public.org_members
  for each row execute function public.fn_keep_an_owner();

-- ---- 3. Role changes write their own audit entry --------------------------------
create or replace function public.fn_audit_member() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare
  r public.org_members := case when tg_op = 'DELETE' then old else new end;
  v_email text; v_person text; v_actor public.org_members;
begin
  if tg_op = 'UPDATE' and new.role = old.role then return null; end if;
  -- "Create login" runs on the server and records the admin's name itself.
  if tg_op = 'INSERT' and auth.uid() is null then return null; end if;

  select u.email into v_email from auth.users u where u.id = r.user_id;
  select * into v_actor from public.org_members where org_id = r.org_id and user_id = auth.uid();
  v_person := coalesce(nullif(r.full_name, ''), v_email, 'a member');

  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
  values (
    r.org_id, auth.uid(), auth.jwt() ->> 'email',
    case when auth.uid() is null then 'System' else v_actor.full_name end,
    -- The role they held when they did it, also when they changed their own.
    case when tg_op = 'UPDATE' and old.user_id = auth.uid() then old.role::text else v_actor.role::text end,
    case tg_op when 'INSERT' then 'user.join' when 'UPDATE' then 'user.role_change' else 'user.remove' end,
    'org_members',
    case tg_op
      when 'INSERT' then format('%s joined as %s', v_person, new.role)
      when 'UPDATE' then format('Changed %s from %s to %s', v_person, old.role, new.role)
      else format('Removed %s (%s)', v_person, old.role) end,
    jsonb_build_object('target_user_id', r.user_id, 'target_email', v_email,
      'old_role', case when tg_op <> 'INSERT' then old.role::text end,
      'new_role', case when tg_op <> 'DELETE' then new.role::text end)
  );
  return null;
end $$;

drop trigger if exists zz_audit_member on public.org_members; -- after keep_an_owner
create trigger zz_audit_member after insert or update or delete on public.org_members
  for each row execute function public.fn_audit_member();

-- ---- 4. Audit entries cannot be signed with another name -----------------------
create or replace function public.fn_stamp_audit() returns trigger
language plpgsql set search_path to 'public', 'pg_temp' as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.actor_user_id := auth.uid();
    new.actor_email := auth.jwt() ->> 'email';
    new.created_at := now();
    select m.full_name, m.role::text into new.actor_name, new.actor_role
      from public.org_members m where m.org_id = new.org_id and m.user_id = auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists stamp_audit on public.audit_log;
create trigger stamp_audit before insert on public.audit_log
  for each row execute function public.fn_stamp_audit();

drop policy if exists audit_log_insert on public.audit_log;
create policy audit_log_insert on public.audit_log for insert to authenticated
  with check (org_id in (select user_org_ids()) and actor_user_id = auth.uid());

-- TRUNCATE ignores row rules, so nobody who signs in should hold it.
revoke update, delete, truncate, trigger, references on public.audit_log from anon, authenticated;
revoke truncate, trigger, references on public.org_members, public.org_invites, public.organizations from anon, authenticated;
revoke insert, update, delete on public.audit_log, public.org_members, public.org_invites, public.organizations from anon;

-- ---- 5. Invites and workspaces ---------------------------------------------------
-- As before, except that accepting an invite never takes the Owner role away.
create or replace function public.fn_accept_invite(p_token text) returns json
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_invite record;
  v_user_email text;
  v_user_id uuid;
  v_old_manager uuid;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  v_user_email := lower(coalesce((auth.jwt() ->> 'email'), ''));

  select * into v_invite from public.org_invites where token = p_token for update;
  if not found then
    raise exception 'Invite not found';
  end if;
  if v_invite.accepted_at is not null then
    raise exception 'Invite already accepted';
  end if;
  if lower(v_invite.email) <> v_user_email then
    raise exception 'Invite is for a different email (%); you signed in as %', v_invite.email, v_user_email;
  end if;
  if exists (select 1 from public.org_members where org_id = v_invite.org_id and user_id = v_user_id and role = 'owner') then
    raise exception 'You are already an Owner of this company, so this invite is not needed.';
  end if;

  insert into public.org_members (org_id, user_id, role, full_name)
  values (v_invite.org_id, v_user_id, v_invite.role, v_invite.full_name)
  on conflict (org_id, user_id) do update set role = excluded.role;

  if v_invite.business_unit_id is not null then
    select manager_user_id into v_old_manager
      from public.business_units where id = v_invite.business_unit_id;

    update public.business_units
       set manager_user_id = v_user_id
     where id = v_invite.business_unit_id
       and org_id = v_invite.org_id;
  end if;

  update public.org_invites
     set accepted_at = now(), accepted_by = v_user_id
   where id = v_invite.id;

  return json_build_object(
    'ok', true,
    'org_id', v_invite.org_id,
    'role', v_invite.role,
    'business_unit_id', v_invite.business_unit_id,
    'replaced_manager', v_old_manager
  );
end;
$function$;

-- Guarded here rather than in fn_create_workspace, so that function stays as it is.
create or replace function public.fn_no_department_workspace() returns trigger
language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
begin
  if exists (select 1 from public.dept_users where user_id = auth.uid()) then
    raise exception 'This is a department login, so it cannot open a company workspace.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists no_department_workspace on public.organizations;
create trigger no_department_workspace before insert on public.organizations
  for each row execute function public.fn_no_department_workspace();

-- Workspaces are only made by fn_create_workspace, never by a direct insert.
drop policy if exists org_insert_any on public.organizations;

revoke execute on function public.fn_guard_owner(), public.fn_keep_an_owner(), public.fn_audit_member(),
  public.fn_stamp_audit(), public.fn_no_department_workspace() from public, anon, authenticated;
