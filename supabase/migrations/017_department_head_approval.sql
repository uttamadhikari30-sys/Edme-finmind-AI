-- Department costs now pass the department's head before they reach Finance:
--   department submits -> head approves -> Finance sees the detail -> CFO approves (frozen)
--
--   CHRO                 Admin, Marketing, HR
--   Compliance Officer   Legal & Compliance
--   CTO                  IT                     (new department)
--   Strategy Head        Research & Strategy    (new department)
--   Finance has no head step; its cost goes straight to the CFO.
--
-- Each department enters its own cost. Finance staff enter Finance's.
-- Finance, CFO and CEO see a department's lines only once its head has approved.

do $$ declare t text; begin
  foreach t in array array['dept_users','dept_cost_sheets','dept_cost_lines'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_department_check');
    execute format('alter table public.%I add constraint %I check (department in (''admin'',''marketing'',''hr'',''legal'',''it'',''strategy'',''finance''))', t, t || '_department_check');
  end loop;
end $$;

-- Which head approves which department. Kept in step with APPROVERS in lib/dept-costs/model.ts.
create or replace function private.dept_approver(p_department text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case p_department when 'admin' then 'chro' when 'marketing' then 'chro' when 'hr' then 'chro'
                           when 'legal' then 'compliance' when 'it' then 'cto' when 'strategy' then 'strategy_head' end
$$;
create or replace function private.dept_label(p_department text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case p_department when 'hr' then 'HR' when 'legal' then 'Legal & Compliance' when 'it' then 'IT' when 'strategy' then 'Research & Strategy' else initcap(p_department) end
$$;
revoke all on function private.dept_approver(text), private.dept_label(text) from public, anon;

-- A login either enters cost for one department or approves as a head, never both.
alter table public.dept_users alter column department drop not null;
alter table public.dept_users add column if not exists approver text check (approver in ('chro','compliance','cto','strategy_head'));
alter table public.dept_users drop constraint if exists dept_users_one_job;
alter table public.dept_users add constraint dept_users_one_job check (num_nonnulls(department, approver) = 1);

alter table public.dept_cost_sheets add column if not exists hod_by_name text, add column if not exists hod_at timestamptz;
alter table public.dept_cost_sheets drop constraint if exists dept_cost_sheets_status_check;
alter table public.dept_cost_sheets add constraint dept_cost_sheets_status_check check (status in ('draft','submitted','hod_approved','returned','approved'));

-- Who is calling: 'cfo' (owner / CFO), 'finance', 'ceo' (read only), 'dept' or
-- 'hod'. A head gets one row for each department they approve.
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
     join unnest(array['admin','marketing','hr','legal','it','strategy','finance']) x(dep)
       on x.dep = d.department or private.dept_approver(x.dep) = d.approver
    where d.user_id = auth.uid() and d.is_active
      and not exists (select 1 from public.org_members m where m.user_id = auth.uid()))
$$;

drop policy if exists dept_sheets_read on public.dept_cost_sheets;
create policy dept_sheets_read on public.dept_cost_sheets for select to authenticated using (
  org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
  or (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod')));
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated using (
  (org_id, department) in (select a.org_id, a.department from public.fn_dept_actor() a where a.kind in ('dept','hod'))
  or (department = 'finance' and org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'finance'))
  or (org_id in (select a.org_id from public.fn_dept_actor() a where a.kind in ('cfo','finance','ceo'))
      and (org_id, department, fiscal_year) not in (select s.org_id, s.department, s.fiscal_year from public.dept_cost_sheets s
                                                     where s.status in ('draft','submitted','returned')
                                                       and s.fiscal_year >= 'FY ' || public.fn_dept_fy_start())));

create or replace function public.fn_dept_cost_save(p_department text, p_fy text, p_version integer, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; y integer := public.fn_dept_fy_start();
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or (x.kind = 'finance' and p_department = 'finance') limit 1;
  if a.org_id is null then raise exception 'Only the department can enter its own cost.'; end if;
  if p_fy not in ('FY ' || y || '-' || right((y+1)::text,2), 'FY ' || (y+1) || '-' || right((y+2)::text,2)) then raise exception 'Costs can be entered for the current year and next year''s AOP only.'; end if;
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, p_department, p_fy, 0) on conflict do nothing;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.status = 'approved' then raise exception 'This cost is approved and frozen.'; end if;
  if s.status in ('submitted','hod_approved') then raise exception 'This cost is waiting for approval and cannot be changed.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  perform public.fn_dept_put_lines(a.org_id, p_department, p_fy, p_lines);
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  return s.version + 1;
end $$;

create or replace function public.fn_dept_cost_submit(p_department text, p_fy text, p_version integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; n integer;
begin
  select * into a from public.fn_dept_actor() x where (x.kind = 'dept' and x.department = p_department) or (x.kind = 'finance' and p_department = 'finance') limit 1;
  if a.org_id is null then raise exception 'Only the department can submit its own cost.'; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null or s.status not in ('draft','returned') then raise exception 'Only a draft or returned sheet can be submitted.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  select count(*), coalesce(sum(amount_inr),0) into n, t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if n = 0 then raise exception 'Add at least one cost line before submitting.'; end if;
  update public.dept_cost_sheets set status = case when private.dept_approver(p_department) is null then 'hod_approved' else 'submitted' end,
         submitted_by_name = a.person, submitted_at = now(), hod_by_name = null, hod_at = null, reviewed_by_name = null, reviewed_at = null, note = null, updated_at = now()
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.submit', private.dept_label(p_department) || ' submitted ' || p_fy || ' cost', jsonb_build_object('department',p_department,'fiscal_year',p_fy,'lines',n,'amount_inr',t));
end $$;

-- hod_approve: the department's head, which passes the sheet to Finance.
-- approve:     CFO / owner, after the head; freezes the sheet.
-- return:      the head while it is with them; Finance or the CFO after that.
-- reopen:      CFO / owner. A returned or reopened sheet goes through the head again.
-- The caller sends the version it was looking at, so nobody approves unseen numbers.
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
    update public.dept_cost_sheets set status = nxt, reviewed_by_name = a.person, reviewed_at = now(), note = left(nullif(btrim(p_note),''),500), updated_at = now()
     where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  end if;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.' || p_action, private.dept_label(p_department) || ' ' || p_fy || ' cost: ' || replace(nxt,'hod_approved','approved by head'), jsonb_build_object('department',p_department,'fiscal_year',p_fy,'amount_inr',t,'note',p_note));
end $$;
