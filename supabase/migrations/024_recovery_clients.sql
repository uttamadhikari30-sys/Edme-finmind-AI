-- A recovery commitment can name the clients it will come from. Their open
-- renewals are recorded as they stood when the explanation was submitted; whether
-- each one renewed is read from the policy register, never typed in.

create table if not exists public.variance_renewals (
  id          uuid primary key default gen_random_uuid(),
  response_id uuid not null references public.variance_responses(id) on delete cascade,
  policy_id   uuid references public.policy_register(id) on delete set null, -- null: no longer in the register
  client_id   uuid not null,
  client_name text not null,
  expiry_date date not null,
  brokerage   numeric not null,
  unique (response_id, policy_id)
);
create index if not exists variance_renewals_policy on public.variance_renewals (policy_id);
alter table public.variance_renewals enable row level security;
revoke all on public.variance_renewals from anon, authenticated;
grant select on public.variance_renewals to authenticated; -- changed only through the functions below
grant all on public.variance_renewals to service_role;
drop policy if exists scoped_read on public.variance_renewals;
create policy scoped_read on public.variance_renewals for select to authenticated using (response_id in (select id from public.variance_responses)); -- whoever may read the explanation

-- What a vertical can still renew after p_after, up to and including p_by.
create or replace function private.variance_open_renewals(p_bu uuid, p_after date, p_by date)
returns table (policy_id uuid, client_id uuid, client_name text, expiry_date date, brokerage numeric)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.client_id, c.name, p.expiry_date, p.brokerage_amt from public.policy_register p join public.clients c on c.id = p.client_id
   where p.business_unit_id = p_bu and p.expiry_date > p_after and p.expiry_date <= p_by and p.brokerage_amt > 0
     and coalesce(p.renewal_status, 'open') not in ('renewed','lost')
$$;

-- The named clients of one explanation, and how their renewals stand today.
create or replace function private.variance_clients(p_response uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.client_id, 'name', x.name, 'policies', x.n, 'expiry', x.expiry, 'amount', x.amount, 'renewed', x.renewed, 'lost', x.lost, 'gone', x.gone) order by x.amount desc, x.name), '[]')
    from (select v.client_id, min(v.client_name) name, count(*) n, min(v.expiry_date) expiry, sum(v.brokerage) amount,
                 coalesce(sum(v.brokerage) filter (where p.renewal_status = 'renewed'), 0) renewed, coalesce(sum(v.brokerage) filter (where p.renewal_status = 'lost'), 0) lost,
                 coalesce(sum(v.brokerage) filter (where p.id is null), 0) gone
            from public.variance_renewals v left join public.policy_register p on p.id = v.policy_id where v.response_id = p_response group by v.client_id) x
$$;

-- As in 023, with the named clients of each explanation.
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
        'submitted_name', x.submitted_name, 'submitted_at', x.submitted_at, 'md_name', x.md_name, 'md_at', x.md_at, 'cfo_name', x.cfo_name, 'cfo_at', x.cfo_at, 'note', x.note, 'note_name', x.note_name, 'clients', private.variance_clients(x.id))
        order by x.month_end desc, x.name) from res x), '[]')) into v_out;
  return v_out;
end $$;

-- As in 023, with the clients the recovery will come from.
drop function if exists public.fn_variance_submit(uuid, text, text, text, numeric, date);
create or replace function public.fn_variance_submit(p_bu uuid, p_cause text, p_reason text, p_action text, p_amount numeric, p_by date, p_clients uuid[] default '{}') returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare b public.business_units; f record; o public.variance_responses; v_limit numeric; v_measure text; v_gap numeric; v_status text; v_name text; v_md uuid; v_id uuid; v_clients uuid[]; v_names text[];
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

  select coalesce(array_agg(distinct c), '{}') into v_clients from unnest(p_clients) c where c is not null;
  if cardinality(v_clients) > 0 and p_amount = 0 then raise exception 'Enter the amount to be recovered from the selected clients.'; end if;
  if cardinality(v_clients) > 100 then raise exception 'Select up to 100 clients.'; end if;
  if exists (select 1 from unnest(v_clients) c where not exists (select 1 from private.variance_open_renewals(b.id, f.month_end, p_by) r where r.client_id = c)) then
    raise exception 'A selected client has no open renewal in this vertical by that month. Please refresh the page and select again.'; end if;

  select user_id into v_md from public.managing_directors where id = b.managing_director_id;
  -- Nobody reviews their own explanation.
  v_status := case when b.managing_director_id is null or v_md = auth.uid() then 'cfo_review' else 'md_review' end;
  select full_name into v_name from public.org_members where org_id = b.org_id and user_id = auth.uid();
  delete from public.variance_responses where id = o.id;
  insert into public.variance_responses (org_id, business_unit_id, period_id, month_label, month_end, measure, revenue, revenue_aop, ebitda, ebitda_aop, on_sample,
      cause, reason, action, recover_amount, recover_by, status, submitted_by, submitted_name)
    values (b.org_id, b.id, f.period_id, f.label, f.month_end, v_measure, f.revenue, f.revenue_aop, f.ebitda, f.ebitda_aop, f.on_sample,
      p_cause, btrim(p_reason), btrim(p_action), p_amount, case when p_amount > 0 then p_by end, v_status, auth.uid(), v_name) returning id into v_id;
  insert into public.variance_renewals (response_id, policy_id, client_id, client_name, expiry_date, brokerage)
    select v_id, r.policy_id, r.client_id, r.client_name, r.expiry_date, r.brokerage from private.variance_open_renewals(b.id, f.month_end, p_by) r where r.client_id = any (v_clients);
  select array_agg(distinct client_name) into v_names from public.variance_renewals where response_id = v_id;
  perform private.variance_audit(b.org_id, 'variance.submit', format('Explained the %s shortfall of %s for %s', case v_measure when 'ebitda' then 'EBITDA' else v_measure end, b.name, f.label),
    jsonb_build_object('business_unit_id', b.id, 'month', f.label, 'shortfall', v_gap, 'cause', p_cause, 'reason', btrim(p_reason), 'action', btrim(p_action), 'recover_amount', p_amount, 'recover_by', p_by, 'clients', coalesce(to_jsonb(v_names), '[]')));
  return v_status;
end $$;

revoke all on function private.variance_open_renewals(uuid, date, date), private.variance_clients(uuid) from public, anon, authenticated;
revoke all on function public.fn_variance_board(), public.fn_variance_submit(uuid, text, text, text, numeric, date, uuid[]) from public, anon;
grant execute on function public.fn_variance_board(), public.fn_variance_submit(uuid, text, text, text, numeric, date, uuid[]) to authenticated;
