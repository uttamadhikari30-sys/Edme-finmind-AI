-- Department costs: Admin, Marketing, HR, Legal and Finance enter non-payroll
-- cost, submit it, and the CFO approves (which freezes it).
--
-- Department logins live in dept_users, NOT in org_members. Every other table is
-- opened by org membership, so a department login sees none of them.
-- All writes go through the functions below; the tables are read-only to clients.

create table if not exists public.dept_users (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  department  text not null check (department in ('admin','marketing','hr','legal','finance')),
  full_name   text,
  email       text not null,
  is_active   boolean not null default true,
  created_by  uuid,
  created_at  timestamptz not null default now()
);

create table if not exists public.dept_cost_sheets (
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null check (department in ('admin','marketing','hr','legal','finance')),
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  status       text not null default 'draft' check (status in ('draft','submitted','returned','approved')),
  version      integer not null default 1,
  submitted_by_name text, submitted_at timestamptz,
  reviewed_by_name  text, reviewed_at  timestamptz,
  note         text,
  updated_at   timestamptz not null default now(),
  primary key (org_id, department, fiscal_year)
);

create table if not exists public.dept_cost_lines (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  department   text not null check (department in ('admin','marketing','hr','legal','finance')),
  fiscal_year  text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  sort         integer not null default 0,
  vendor_name  text not null check (length(btrim(vendor_name)) between 1 and 200),
  expense_head text not null check (length(btrim(expense_head)) between 1 and 200),
  amount_inr   numeric(16,2) not null check (amount_inr >= 0),
  allocation   text not null default 'common' check (allocation in ('common','vertical')),
  business_unit_id uuid references public.business_units(id),
  remarks      text check (length(remarks) <= 500),
  updated_by   uuid,
  updated_at   timestamptz not null default now(),
  check ((allocation = 'vertical') = (business_unit_id is not null))
);
create index if not exists dept_cost_lines_sheet on public.dept_cost_lines (org_id, fiscal_year, department, sort);
create index if not exists dept_cost_lines_bu on public.dept_cost_lines (business_unit_id);
create index if not exists dept_users_org on public.dept_users (org_id);

alter table public.dept_users       enable row level security;
alter table public.dept_cost_sheets enable row level security;
alter table public.dept_cost_lines  enable row level security;
revoke all on public.dept_users, public.dept_cost_sheets, public.dept_cost_lines from anon, authenticated;
grant select on public.dept_users, public.dept_cost_sheets, public.dept_cost_lines to authenticated;

-- Who is calling: 'cfo' (owner / CFO), 'finance', 'ceo' (read only) or 'dept'.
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
  (select d.org_id, 'dept', d.department, coalesce(d.full_name, d.email)
     from public.dept_users d
    where d.user_id = auth.uid() and d.is_active
      and not exists (select 1 from public.org_members m where m.user_id = auth.uid()))
$$;

drop policy if exists dept_users_read on public.dept_users;
create policy dept_users_read on public.dept_users for select to authenticated
  using (user_id = (select auth.uid())
      or org_id in (select a.org_id from public.fn_dept_actor() a where a.kind = 'cfo'));
drop policy if exists dept_sheets_read on public.dept_cost_sheets;
create policy dept_sheets_read on public.dept_cost_sheets for select to authenticated
  using (exists (select 1 from public.fn_dept_actor() a
                  where a.org_id = dept_cost_sheets.org_id
                    and (a.kind <> 'dept' or a.department = dept_cost_sheets.department)));
drop policy if exists dept_lines_read on public.dept_cost_lines;
create policy dept_lines_read on public.dept_cost_lines for select to authenticated
  using (exists (select 1 from public.fn_dept_actor() a
                  where a.org_id = dept_cost_lines.org_id
                    and (a.kind <> 'dept' or a.department = dept_cost_lines.department)));

-- First year of the running financial year (April start, India time).
create or replace function public.fn_dept_fy_start() returns integer
language sql stable set search_path = public, pg_temp as $$
  select extract(year from ((now() at time zone 'Asia/Kolkata') - interval '3 months'))::int
$$;

create or replace function public.fn_dept_audit(p_org uuid, p_person text, p_kind text, p_action text, p_summary text, p_meta jsonb)
returns void language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
  values (p_org, auth.uid(), auth.jwt() ->> 'email', p_person, p_kind, p_action, 'dept_cost_sheets', p_summary, p_meta)
$$;

-- Writes one department's lines, checking every vertical belongs to the company.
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
  insert into public.dept_cost_lines (org_id, department, fiscal_year, sort, vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks, updated_by)
  select p_org, p_department, p_fy, x.ord::int, btrim(x.l ->> 'vendor_name'), btrim(x.l ->> 'expense_head'), (x.l ->> 'amount_inr')::numeric,
         coalesce(x.l ->> 'allocation','common'),
         case when x.l ->> 'allocation' = 'vertical' then (x.l ->> 'business_unit_id')::uuid end,
         nullif(btrim(x.l ->> 'remarks'),''), auth.uid()
    from jsonb_array_elements(p_lines) with ordinality x(l, ord);
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.fn_dept_cost_save(p_department text, p_fy text, p_version integer, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; y integer := public.fn_dept_fy_start();
begin
  select * into a from public.fn_dept_actor() limit 1;
  if a.org_id is null or a.kind = 'ceo' or (a.kind = 'dept' and a.department <> p_department) then raise exception 'You do not have access to this department''s costs.'; end if;
  if p_fy not in ('FY ' || y || '-' || right((y+1)::text,2), 'FY ' || (y+1) || '-' || right((y+2)::text,2)) then raise exception 'Costs can be entered for the current year and next year''s AOP only.'; end if;
  insert into public.dept_cost_sheets (org_id, department, fiscal_year, version) values (a.org_id, p_department, p_fy, 0) on conflict do nothing;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.status = 'approved' then raise exception 'This cost is approved and frozen.'; end if;
  if s.status = 'submitted' then raise exception 'This cost is with the CFO for approval and cannot be changed.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  perform public.fn_dept_put_lines(a.org_id, p_department, p_fy, p_lines);
  update public.dept_cost_sheets set version = s.version + 1, updated_at = now() where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  return s.version + 1;
end $$;

create or replace function public.fn_dept_cost_submit(p_department text, p_fy text, p_version integer)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; n integer;
begin
  select * into a from public.fn_dept_actor() limit 1;
  if a.org_id is null or a.kind = 'ceo' or (a.kind = 'dept' and a.department <> p_department) then raise exception 'You do not have access to this department''s costs.'; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null or s.status not in ('draft','returned') then raise exception 'Only a draft or returned sheet can be submitted.'; end if;
  if s.version <> p_version then raise exception 'Someone else has changed this sheet. Reload the page to see the latest.'; end if;
  select count(*), coalesce(sum(amount_inr),0) into n, t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  if n = 0 then raise exception 'Add at least one cost line before submitting.'; end if;
  update public.dept_cost_sheets set status = 'submitted', submitted_by_name = a.person, submitted_at = now(), reviewed_by_name = null, reviewed_at = null, note = null, updated_at = now()
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.submit', initcap(p_department) || ' submitted ' || p_fy || ' cost', jsonb_build_object('department',p_department,'fiscal_year',p_fy,'lines',n,'amount_inr',t));
end $$;

-- approve: CFO / owner, freezes the sheet. return: CFO or Finance. reopen: CFO / owner.
-- The caller sends the version it was looking at, so nobody approves unseen numbers.
create or replace function public.fn_dept_cost_review(p_department text, p_fy text, p_version integer, p_action text, p_note text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; s public.dept_cost_sheets; t numeric; nxt text;
begin
  select * into a from public.fn_dept_actor() limit 1;
  if a.org_id is null or a.kind not in ('cfo','finance') then raise exception 'Only Finance and the CFO can review costs.'; end if;
  select * into s from public.dept_cost_sheets where org_id = a.org_id and department = p_department and fiscal_year = p_fy for update;
  if s.org_id is null then raise exception 'There is nothing to review.'; end if;
  if s.version <> p_version then raise exception 'This sheet has changed since you opened it. Reload the page first.'; end if;
  if p_action = 'approve' then
    if a.kind <> 'cfo' then raise exception 'Only the CFO can approve.'; end if;
    if s.status <> 'submitted' then raise exception 'Only a submitted sheet can be approved.'; end if;
    nxt := 'approved';
  elsif p_action = 'return' then
    if s.status <> 'submitted' then raise exception 'Only a submitted sheet can be sent back.'; end if;
    if nullif(btrim(p_note),'') is null then raise exception 'Say what needs to change.'; end if;
    nxt := 'returned';
  elsif p_action = 'reopen' then
    if a.kind <> 'cfo' then raise exception 'Only the CFO can unfreeze a cost.'; end if;
    if s.status <> 'approved' then raise exception 'Only an approved sheet can be unfrozen.'; end if;
    if nullif(btrim(p_note),'') is null then raise exception 'Say why this is being unfrozen.'; end if;
    nxt := 'returned';
  else raise exception 'Unknown action.'; end if;
  select coalesce(sum(amount_inr),0) into t from public.dept_cost_lines where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  update public.dept_cost_sheets set status = nxt, reviewed_by_name = a.person, reviewed_at = now(), note = left(nullif(btrim(p_note),''),500), updated_at = now()
   where org_id = a.org_id and department = p_department and fiscal_year = p_fy;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.' || p_action, initcap(p_department) || ' ' || p_fy || ' cost: ' || nxt, jsonb_build_object('department',p_department,'fiscal_year',p_fy,'amount_inr',t,'note',p_note));
end $$;

-- Last year's actual spend, uploaded by Finance. Replaces only the departments in the file.
create or replace function public.fn_dept_cost_load_history(p_fy text, p_lines jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; d text; n integer := 0;
begin
  select * into a from public.fn_dept_actor() limit 1;
  if a.org_id is null or a.kind not in ('cfo','finance') then raise exception 'Only Finance and the CFO can upload last year''s expenses.'; end if;
  if p_fy !~ '^FY 20[0-9]{2}-[0-9]{2}$' or substr(p_fy,4,4)::int >= public.fn_dept_fy_start() then raise exception 'Upload is for a completed year only.'; end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) = 0 then raise exception 'The file has no cost lines.'; end if;
  for d in select distinct l ->> 'department' from jsonb_array_elements(p_lines) l loop
    n := n + public.fn_dept_put_lines(a.org_id, d, p_fy, (select jsonb_agg(x.l order by x.ord) from jsonb_array_elements(p_lines) with ordinality x(l,ord) where x.l ->> 'department' = d));
  end loop;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_cost.upload_last_year', 'Uploaded ' || n || ' ' || p_fy || ' expense lines', jsonb_build_object('fiscal_year',p_fy,'lines',n));
  return n;
end $$;

-- Vertical names for the picker (a department login cannot read business_units).
create or replace function public.fn_dept_verticals()
returns table (id uuid, name text) language sql stable security definer set search_path = public, pg_temp as $$
  select b.id, b.name from public.business_units b join (select * from public.fn_dept_actor() limit 1) a on a.org_id = b.org_id where b.is_active order by b.name
$$;

-- Approved totals that feed the MIS and AOP P&L. A Business Head is told only
-- their own vertical's amount; the rest arrives as one unnamed total.
create or replace function public.fn_dept_cost_approved()
returns table (fiscal_year text, allocation text, business_unit_id uuid, amount numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select l.fiscal_year, l.allocation,
         case when m.role::text <> 'bh' or b.manager_user_id = auth.uid() then l.business_unit_id end,
         sum(l.amount_inr)
    from (select * from public.org_members where user_id = auth.uid() limit 1) m
    join public.dept_cost_sheets s on s.org_id = m.org_id and s.status = 'approved'
    join public.dept_cost_lines l on l.org_id = s.org_id and l.department = s.department and l.fiscal_year = s.fiscal_year
    left join public.business_units b on b.id = l.business_unit_id
   group by 1, 2, 3
$$;

-- Owner / CFO switches a department login on or off.
create or replace function public.fn_dept_user_active(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare a record; e text;
begin
  select * into a from public.fn_dept_actor() limit 1;
  if a.kind is distinct from 'cfo' then raise exception 'Only the Owner or CFO can change department logins.'; end if;
  update public.dept_users set is_active = p_active where user_id = p_user and org_id = a.org_id returning email into e;
  if e is null then raise exception 'Department login not found.'; end if;
  perform public.fn_dept_audit(a.org_id, a.person, a.kind, 'dept_user.' || case when p_active then 'enable' else 'disable' end, 'Department login ' || e || case when p_active then ' enabled' else ' disabled' end, '{}'::jsonb);
end $$;

revoke all on function public.fn_dept_actor(), public.fn_dept_fy_start(), public.fn_dept_audit(uuid,text,text,text,text,jsonb), public.fn_dept_put_lines(uuid,text,text,jsonb),
  public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer), public.fn_dept_cost_review(text,text,integer,text,text),
  public.fn_dept_cost_load_history(text,jsonb), public.fn_dept_verticals(), public.fn_dept_cost_approved(), public.fn_dept_user_active(uuid,boolean) from public, anon, authenticated;
grant execute on function public.fn_dept_actor(), public.fn_dept_fy_start(), public.fn_dept_cost_save(text,text,integer,jsonb), public.fn_dept_cost_submit(text,text,integer),
  public.fn_dept_cost_review(text,text,integer,text,text), public.fn_dept_cost_load_history(text,jsonb), public.fn_dept_verticals(), public.fn_dept_cost_approved(), public.fn_dept_user_active(uuid,boolean) to authenticated;

-- Closing two doors a department login could otherwise walk through.
-- 1. Any signed-in person could add themselves to the company with any role.
--    Joining works through fn_create_workspace, fn_accept_invite and the Users
--    screen, none of which need this policy.
drop policy if exists members_insert_self on public.org_members;
-- 2. Four empty tables left over from the first demo were open to the internet.
--    Nothing in the app uses them; with no policy they are closed.
do $$ declare t text; p text; begin
  foreach t in array array['users','financial_records','chat_messages','uploaded_files'] loop
    foreach p in array array['select','insert','update','delete'] loop
      execute format('drop policy if exists demo_all_%s on public.%I', p, t);
    end loop;
  end loop;
end $$;
