-- When a vertical's year to date is below its AOP by more than the limit, its
-- Business Head explains why, says what will be done, and commits an amount and
-- a month. The Managing Director reviews it, then the CFO. When that month is in
-- the ledger, the recovery is measured here.
--   (none) → md_review → cfo_review → accepted, or → returned at either step
-- A vertical without a Managing Director goes straight to the CFO.
-- Figures always come from the ledger and the AOP, never from the screen.

create table if not exists public.variance_rules (
  org_id     uuid primary key references public.organizations(id) on delete cascade,
  limit_pct  numeric not null default 5 check (limit_pct between 1 and 50),
  reply_days integer not null default 5 check (reply_days between 1 and 30), -- working days
  starts_on  date not null default (now() at time zone 'Asia/Kolkata')::date -- nothing is due before this
);
insert into public.variance_rules (org_id) select id from public.organizations on conflict do nothing;

create table if not exists public.variance_responses (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations(id) on delete cascade,
  business_unit_id uuid not null references public.business_units(id) on delete cascade,
  period_id        uuid not null references public.fiscal_periods(id) on delete cascade,
  month_label      text not null,
  month_end        date not null,
  -- Year to date as it stood when the explanation was submitted.
  measure          text not null check (measure in ('revenue','ebitda')),
  revenue numeric not null, revenue_aop numeric not null, ebitda numeric not null, ebitda_aop numeric not null,
  on_sample        boolean not null default false,
  cause            text not null check (cause in ('client_loss','renewal_delay','new_business_delay','rate_change','booking_timing','cost_overrun','other')),
  reason           text not null check (length(btrim(reason)) between 10 and 2000),
  action           text not null check (length(btrim(action)) between 10 and 2000),
  recover_amount   numeric not null check (recover_amount >= 0),
  recover_by       date, -- end of the month by which it is recovered
  status           text not null check (status in ('md_review','cfo_review','accepted','returned')),
  submitted_by uuid, submitted_name text, submitted_at timestamptz not null default now(),
  md_by uuid,  md_name text,  md_at timestamptz,
  cfo_by uuid, cfo_name text, cfo_at timestamptz,
  note text, note_name text,
  unique (business_unit_id, period_id),
  check ((recover_amount = 0) = (recover_by is null)),
  check (recover_by is null or recover_by > month_end)
);
create index if not exists variance_responses_org on public.variance_responses (org_id, month_end);

alter table public.variance_rules enable row level security;
alter table public.variance_responses enable row level security;
revoke all on public.variance_rules, public.variance_responses from anon, authenticated;
grant select on public.variance_rules, public.variance_responses to authenticated; -- changed only through the functions below
grant all on public.variance_rules, public.variance_responses to service_role;
drop policy if exists member_read on public.variance_rules;
create policy member_read on public.variance_rules for select to authenticated using (org_id in (select public.user_org_ids()));
drop policy if exists scoped_read on public.variance_responses;
create policy scoped_read on public.variance_responses for select to authenticated using (
  org_id in (select private.orgs_as('{owner,cfo,ceo,finance,viewer}'))
  or business_unit_id in (select private.own_bu_ids()) or business_unit_id in (select private.md_bu_ids()));

-- The date n working days (Monday to Friday) after p_from.
create or replace function private.add_workdays(p_from date, p_n integer) returns date
language sql stable set search_path = public, pg_temp as $$
  select d::date from generate_series(p_from + 1, p_from + p_n * 2 + 7, interval '1 day') d where extract(isodow from d) < 6 order by d offset p_n - 1 limit 1
$$;

-- What is short: revenue first, since a revenue shortfall usually explains the EBITDA one.
create or replace function private.variance_measure(p_rev numeric, p_rev_aop numeric, p_ebitda numeric, p_ebitda_aop numeric, p_limit numeric) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case when p_rev_aop <= 0 then null
              when p_rev_aop - p_rev > p_rev_aop * p_limit / 100 then 'revenue'
              when p_ebitda_aop - p_ebitda > abs(p_ebitda_aop) * p_limit / 100 then 'ebitda' end
$$;

-- Year to date for each vertical, at the end of each month of this year. It stops
-- at the last ended month that has both revenue and cost in the ledger, so a
-- month still being entered is never reported as a shortfall.
create or replace function private.variance_figures(p_org uuid)
returns table (bu uuid, period_id uuid, label text, month_end date, posted_on date, last_month boolean, revenue numeric, revenue_aop numeric, ebitda numeric, ebitda_aop numeric, on_sample boolean, has_revenue boolean)
language sql stable security definer set search_path = public, pg_temp as $$
  with per as (
    select p.id, p.period_label, p.end_date, row_number() over (order by p.start_date) seq from public.fiscal_periods p
     where p.org_id = p_org and p.start_date >= make_date(public.fn_dept_fy_start(), 4, 1) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)
       and p.end_date < (now() at time zone 'Asia/Kolkata')::date
  ), led as (
    select l.business_unit_id bu, j.period_id pid,
           coalesce(sum(l.credit_amount - l.debit_amount) filter (where c.account_type = 'revenue'), 0) rev,
           coalesce(sum(l.debit_amount - l.credit_amount) filter (where c.account_type = 'expense'), 0) cost,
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
         sum(coalesce(led.rev, 0) - coalesce(led.cost, 0)) over w, sum(coalesce(pl.rev, 0) - coalesce(pl.cost, 0)) over w,
         coalesce(bool_or(led.smp) over w, false), coalesce(led.has_rev, false) -- this month's revenue is in
    from public.business_units u cross join per cross join top
    left join mon on mon.pid = per.id left join led on led.bu = u.id and led.pid = per.id left join pl on pl.bu = u.id and pl.pid = per.id
   where u.org_id = p_org and u.is_active and per.seq <= top.seq
  window w as (partition by u.id order by per.seq)
$$;

-- Everything the screen, the bell and the dashboard need, for the verticals the caller may see.
create or replace function public.fn_variance_board() returns jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m public.org_members; r public.variance_rules; v_all boolean; v_out jsonb;
begin
  select * into m from public.org_members where user_id = auth.uid() limit 1;
  if not found then return null; end if;
  select * into r from public.variance_rules where org_id = m.org_id;
  v_all := m.role::text in ('owner','cfo','ceo','finance','viewer');

  with f as materialized (select * from private.variance_figures(m.org_id)),
  mine as (select private.own_bu_ids() id), team as (select private.md_bu_ids() id),
  seen as (
    select b.id, b.name, b.manager_user_id is not null has_head, d.name md_name, b.managing_director_id is not null has_md,
           b.id in (select id from mine) own, b.id in (select id from team) led
      from public.business_units b left join public.managing_directors d on d.id = b.managing_director_id
     where b.org_id = m.org_id and b.is_active and (v_all or b.id in (select id from mine) or b.id in (select id from team))
  ), res as (
    select x.*, s.name, s.led, coalesce(g.at_end, false) reached, now_f.last_end,
           case x.measure when 'revenue' then x.revenue_aop - x.revenue else x.ebitda_aop - x.ebitda end gap,
           case x.measure when 'revenue' then z.revenue_aop - z.revenue else z.ebitda_aop - z.ebitda end gap_then
      from public.variance_responses x join seen s on s.id = x.business_unit_id
      cross join (select max(month_end) last_end from f) now_f
      left join lateral (select x.recover_by <= now_f.last_end at_end) g on true
      left join f z on z.bu = x.business_unit_id and z.month_end = case when g.at_end then x.recover_by else now_f.last_end end
     where x.org_id = m.org_id and x.month_end >= make_date(public.fn_dept_fy_start(), 4, 1)
  ), units as (
    select s.*, f.revenue, f.revenue_aop, f.ebitda, f.ebitda_aop, f.on_sample, f.has_revenue, q.id response_id,
           private.variance_measure(f.revenue, f.revenue_aop, f.ebitda, f.ebitda_aop, coalesce(r.limit_pct, 5)) measure, q.status,
           -- An accepted commitment still in time, with the shortfall no larger, is not asked about again.
           exists (select 1 from res o where o.business_unit_id = s.id and o.status = 'accepted' and o.recover_by > f.month_end and o.month_end < f.month_end and o.gap_then <= o.gap) running
      from seen s join f on f.bu = s.id and f.last_month left join res q on q.business_unit_id = s.id and q.period_id = f.period_id
  )
  select jsonb_build_object(
    'limit', coalesce(r.limit_pct, 5), 'days', coalesce(r.reply_days, 5), 'all', v_all,
    'can_set', m.role::text in ('owner','cfo'), 'can_cfo', m.role::text in ('owner','cfo'), 'is_owner', m.role::text = 'owner',
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'month', (select jsonb_build_object('label', f.label, 'end', f.month_end, 'due', private.add_workdays(greatest(f.month_end, f.posted_on, r.starts_on), coalesce(r.reply_days, 5))) from f where f.last_month limit 1),
    'months', coalesce((select jsonb_agg(jsonb_build_object('label', p.period_label, 'end', p.end_date) order by p.end_date) from public.fiscal_periods p
        where p.org_id = m.org_id and p.end_date > (select max(month_end) from f) and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)), '[]'),
    'units', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'has_head', u.has_head, 'md', u.md_name, 'own', u.own, 'led', u.led,
        'revenue', u.revenue, 'revenue_aop', u.revenue_aop, 'ebitda', u.ebitda, 'ebitda_aop', u.ebitda_aop, 'on_sample', u.on_sample, 'measure', u.measure, 'response_id', u.response_id,
        'state', case when u.status is null and not u.has_revenue and u.revenue_aop > 0 then 'awaiting' when u.measure is null then 'ok' when u.status is not null then u.status when u.running then 'running' else 'explain' end) order by u.name) from units u), '[]'),
    'responses', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'unit', x.business_unit_id, 'name', x.name, 'month', x.month_label, 'month_end', x.month_end, 'measure', x.measure,
        'gap', x.gap, 'on_sample', x.on_sample, 'cause', x.cause, 'reason', x.reason, 'action', x.action, 'amount', x.recover_amount, 'by', x.recover_by,
        'recovered', case when x.month_end < x.last_end then x.gap - x.gap_then end, 'reached', x.reached, 'status', x.status,
        'submitted_name', x.submitted_name, 'submitted_at', x.submitted_at, 'md_name', x.md_name, 'md_at', x.md_at, 'cfo_name', x.cfo_name, 'cfo_at', x.cfo_at, 'note', x.note, 'note_name', x.note_name)
        order by x.month_end desc, x.name) from res x), '[]')) into v_out;
  return v_out;
end $$;

create or replace function private.variance_audit(p_org uuid, p_action text, p_summary text, p_meta jsonb) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
  select p_org, auth.uid(), auth.jwt() ->> 'email', m.full_name, m.role::text, p_action, 'variance_responses', p_summary, p_meta
    from public.org_members m where m.org_id = p_org and m.user_id = auth.uid()
$$;

-- The Business Head's explanation. The shortfall is worked out here, again, at that moment.
create or replace function public.fn_variance_submit(p_bu uuid, p_cause text, p_reason text, p_action text, p_amount numeric, p_by date) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.business_units; f record; o public.variance_responses; v_limit numeric; v_measure text; v_gap numeric; v_status text; v_name text; v_md uuid;
begin
  select * into b from public.business_units where id = p_bu and id in (select private.own_bu_ids()) for update; -- one at a time per vertical
  if not found then raise exception 'Only the Business Head of this vertical can explain its shortfall.' using errcode = '42501'; end if;
  select * into f from private.variance_figures(b.org_id) x where x.bu = b.id and x.last_month;
  if not found then raise exception 'No completed month is available in the ledger.'; end if;
  if not f.has_revenue then raise exception 'The revenue of this vertical for % has not been entered yet.', f.label; end if;
  select coalesce((select limit_pct from public.variance_rules where org_id = b.org_id), 5) into v_limit;
  v_measure := private.variance_measure(f.revenue, f.revenue_aop, f.ebitda, f.ebitda_aop, v_limit);
  if v_measure is null then raise exception 'This vertical is within the limit, so no explanation is required.'; end if;
  v_gap := case v_measure when 'revenue' then f.revenue_aop - f.revenue else f.ebitda_aop - f.ebitda end;

  select * into o from public.variance_responses where business_unit_id = b.id and period_id = f.period_id;
  if found and o.status <> 'returned' then raise exception 'This explanation has already been submitted.'; end if;
  if p_cause is null or p_cause not in ('client_loss','renewal_delay','new_business_delay','rate_change','booking_timing','cost_overrun','other') then raise exception 'Select the main cause.'; end if;
  if length(btrim(coalesce(p_reason, ''))) not between 10 and 2000 then raise exception 'Describe the reason in 10 to 2,000 characters.'; end if;
  if length(btrim(coalesce(p_action, ''))) not between 10 and 2000 then raise exception 'Describe the action in 10 to 2,000 characters.'; end if;
  if p_amount is null or p_amount < 0 or p_amount = 'NaN' then raise exception 'Enter the amount to be recovered, or zero.'; end if;
  if p_amount > ceil(v_gap) then raise exception 'The recovery cannot exceed the shortfall.'; end if;
  if p_amount > 0 and not exists (select 1 from public.fiscal_periods p where p.org_id = b.org_id and p.end_date = p_by and p.end_date > f.month_end
       and p.start_date < make_date(public.fn_dept_fy_start() + 1, 4, 1)) then raise exception 'Select a later month of this financial year for the recovery.'; end if;

  select user_id into v_md from public.managing_directors where id = b.managing_director_id;
  -- Nobody reviews their own explanation.
  v_status := case when b.managing_director_id is null or v_md = auth.uid() then 'cfo_review' else 'md_review' end;
  select full_name into v_name from public.org_members where org_id = b.org_id and user_id = auth.uid();
  delete from public.variance_responses where id = o.id;
  insert into public.variance_responses (org_id, business_unit_id, period_id, month_label, month_end, measure, revenue, revenue_aop, ebitda, ebitda_aop, on_sample,
      cause, reason, action, recover_amount, recover_by, status, submitted_by, submitted_name)
    values (b.org_id, b.id, f.period_id, f.label, f.month_end, v_measure, f.revenue, f.revenue_aop, f.ebitda, f.ebitda_aop, f.on_sample,
      p_cause, btrim(p_reason), btrim(p_action), p_amount, case when p_amount > 0 then p_by end, v_status, auth.uid(), v_name);
  perform private.variance_audit(b.org_id, 'variance.submit', format('Explained the %s shortfall of %s for %s', case v_measure when 'ebitda' then 'EBITDA' else v_measure end, b.name, f.label),
    jsonb_build_object('business_unit_id', b.id, 'month', f.label, 'shortfall', v_gap, 'cause', p_cause, 'reason', btrim(p_reason), 'action', btrim(p_action), 'recover_amount', p_amount, 'recover_by', p_by));
  return v_status;
end $$;

-- The Managing Director's review, then the CFO's. The Owner may act for either.
create or replace function public.fn_variance_decide(p_id uuid, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare x public.variance_responses; v_name text; v_unit text; v_status text; v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  select * into x from public.variance_responses where id = p_id and (org_id in (select private.orgs_as('{owner,cfo}')) or business_unit_id in (select private.md_bu_ids())) for update;
  if not found then raise exception 'This explanation is not with you.' using errcode = '42501'; end if;
  if x.status not in ('md_review','cfo_review') then raise exception 'This explanation is not pending review. Please refresh the page.'; end if;
  if x.submitted_by = auth.uid() then raise exception 'You cannot review your own explanation.' using errcode = '42501'; end if;
  if x.status = 'md_review' and not (x.business_unit_id in (select private.md_bu_ids()) or x.org_id in (select private.orgs_as('{owner}'))) then
    raise exception 'The Managing Director must review this explanation first.' using errcode = '42501'; end if;
  if x.status = 'cfo_review' and x.org_id not in (select private.orgs_as('{owner,cfo}')) then
    raise exception 'This explanation is with the CFO.' using errcode = '42501'; end if;
  if p_approve is null then raise exception 'Select accept or return.'; end if;
  if not p_approve and v_note is null then raise exception 'State what must be revised.'; end if;
  select full_name into v_name from public.org_members where org_id = x.org_id and user_id = auth.uid();
  select name into v_unit from public.business_units where id = x.business_unit_id;
  v_status := case when not p_approve then 'returned' when x.status = 'md_review' then 'cfo_review' else 'accepted' end;
  update public.variance_responses set status = v_status, note = v_note, note_name = case when v_note is not null then v_name end,
    md_by  = case when p_approve and x.status = 'md_review'  then auth.uid() else md_by end,  md_name  = case when p_approve and x.status = 'md_review'  then v_name else md_name end,  md_at  = case when p_approve and x.status = 'md_review'  then now() else md_at end,
    cfo_by = case when p_approve and x.status = 'cfo_review' then auth.uid() else cfo_by end, cfo_name = case when p_approve and x.status = 'cfo_review' then v_name else cfo_name end, cfo_at = case when p_approve and x.status = 'cfo_review' then now() else cfo_at end
   where id = x.id;
  perform private.variance_audit(x.org_id, case when p_approve then 'variance.approve' else 'variance.return' end,
    format('%s the explanation of %s for %s', case when not p_approve then 'Returned' when x.status = 'md_review' then 'Reviewed' else 'Accepted' end, v_unit, x.month_label),
    jsonb_build_object('response_id', x.id, 'from', x.status, 'to', v_status, 'note', v_note));
  return v_status;
end $$;

create or replace function public.fn_variance_rule_set(p_limit numeric, p_days integer) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  select private.orgs_as('{owner,cfo}') into v_org limit 1;
  if v_org is null then raise exception 'Only the CFO or Owner can change these settings.' using errcode = '42501'; end if;
  if p_limit is null or p_limit not between 1 and 50 then raise exception 'Enter a limit between 1 and 50 percent.'; end if;
  if p_days is null or p_days not between 1 and 30 then raise exception 'Enter between 1 and 30 working days.'; end if;
  insert into public.variance_rules as v (org_id, limit_pct, reply_days) values (v_org, p_limit, p_days)
    on conflict (org_id) do update set limit_pct = excluded.limit_pct, reply_days = excluded.reply_days;
  perform private.variance_audit(v_org, 'variance.settings', format('Set the variance limit to %s%% and the reply time to %s working days', p_limit, p_days), jsonb_build_object('limit_pct', p_limit, 'reply_days', p_days));
end $$;

revoke all on function private.add_workdays(date, integer), private.variance_measure(numeric, numeric, numeric, numeric, numeric), private.variance_figures(uuid), private.variance_audit(uuid, text, text, jsonb) from public, anon, authenticated;
revoke all on function public.fn_variance_board(), public.fn_variance_submit(uuid, text, text, text, numeric, date), public.fn_variance_decide(uuid, boolean, text), public.fn_variance_rule_set(numeric, integer) from public, anon;
grant execute on function public.fn_variance_board(), public.fn_variance_submit(uuid, text, text, text, numeric, date), public.fn_variance_decide(uuid, boolean, text), public.fn_variance_rule_set(numeric, integer) to authenticated;
