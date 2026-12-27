-- The policy list is loaded from Excel by Finance, the CFO or the Owner. A policy
-- number already in the list is updated and a new one is added; policies not in the
-- file stay as they are. The first import replaces the sample policies. Everything
-- in a file is saved, or nothing is.

alter table public.policy_register add column if not exists is_sample boolean not null default false;
update public.policy_register set is_sample = true where business_type_demo and not is_sample; -- an imported policy never carries business_type_demo
create unique index if not exists policy_register_number on public.policy_register (org_id, lower(policy_no));

create table if not exists private.policy_samples_removed (removed_at timestamptz not null default now(), policy jsonb not null); -- so the sample can be restored
alter table private.policy_samples_removed enable row level security;
revoke all on private.policy_samples_removed from public, anon, authenticated;

-- The file against the list. A blank cell keeps what the list already has.
create or replace function private.policy_import_rows(p_org uuid, p_rows jsonb)
returns table (n integer, id uuid, policy_no text, client_id uuid, client text, bu uuid, product uuid, insurer text, starts date, expires date, premium numeric, brokerage numeric,
               btype text, status text, chance numeric, industry text, state text, branch uuid, old_status text, changed boolean)
language sql stable security definer set search_path = public, pg_temp set enable_nestloop = off as $$ -- thousands of rows: always match in bulk
  with f as materialized (
    select x.n, btrim(x.policy_no) policy_no, nullif(btrim(x.client), '') client, x.unit, x.product, nullif(btrim(x.insurer), '') insurer, x.starts, x.expires, x.premium, x.brokerage,
           x.type btype, x.status, x.chance, nullif(btrim(x.industry), '') industry, nullif(btrim(x.state), '') state, x.branch
      from jsonb_to_recordset(p_rows) x(n integer, policy_no text, client text, unit uuid, product uuid, insurer text, starts date, expires date, premium numeric, brokerage numeric,
           type text, status text, chance numeric, industry text, state text, branch uuid)
  ), r as (
    select f.n, e.id, coalesce(e.policy_no, f.policy_no) policy_no, e.client_id was, c.name was_name, c.business_unit_id was_bu,
           coalesce(f.client, c.name) client, coalesce(f.unit, e.business_unit_id) bu, coalesce(f.product, e.product_line_id) product, coalesce(f.insurer, e.insurer) insurer,
           coalesce(f.starts, e.inception_date) starts, coalesce(f.expires, e.expiry_date) expires, coalesce(f.premium, e.premium, 0) premium, coalesce(f.brokerage, e.brokerage_amt) brokerage,
           coalesce(f.btype, e.business_type) btype, coalesce(f.status, e.renewal_status, 'open') status, coalesce(f.chance, e.renewal_probability, 70) chance,
           f.industry, f.state, f.branch, e.renewal_status old_status,
           (e.business_unit_id, e.product_line_id, e.insurer, e.inception_date, e.expiry_date, coalesce(e.premium, 0), e.brokerage_amt, e.business_type, coalesce(e.renewal_status, 'open'), coalesce(e.renewal_probability, 70)) was_row,
           c.industry was_industry, c.state was_state, c.branch_id was_branch
      from f left join public.policy_register e on e.org_id = p_org and lower(e.policy_no) = lower(f.policy_no) and not e.is_sample
             left join public.clients c on c.id = e.client_id
  ), k as (
    select distinct on (k.business_unit_id, lower(k.name)) k.id, k.business_unit_id bu, lower(k.name) name from public.clients k where k.org_id = p_org order by k.business_unit_id, lower(k.name), k.created_at, k.id
  ), s as (
    select r.*, case when lower(r.client) = lower(r.was_name) and r.bu = r.was_bu then r.was else k.id end cid
      from r left join k on k.bu = r.bu and k.name = lower(r.client)
  )
  select s.n, s.id, s.policy_no, s.cid, s.client, s.bu, s.product, s.insurer, s.starts, s.expires, s.premium, s.brokerage, s.btype, s.status, s.chance, s.industry, s.state, s.branch, s.old_status,
         s.id is not null and (s.cid is distinct from s.was or (s.bu, s.product, s.insurer, s.starts, s.expires, s.premium, s.brokerage, s.btype, s.status, s.chance) is distinct from s.was_row
           or (s.industry is not null and s.industry is distinct from s.was_industry) or (s.state is not null and s.state is distinct from s.was_state) or (s.branch is not null and s.branch is distinct from s.was_branch))
    from s
$$;

-- p_save false: what the file would do. p_save true: do it.
create or replace function public.fn_policies_import(p_rows jsonb, p_save boolean default false, p_file text default null) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid; v_out jsonb; v_gaps jsonb; v_bad record;
begin
  select private.orgs_as('{owner,cfo,finance}') into v_org limit 1;
  if v_org is null then raise exception 'Finance, the CFO or the Owner imports the policy list.' using errcode = '42501'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The file does not contain any policies.'; end if;
  if jsonb_array_length(p_rows) > 10000 then raise exception 'A file can hold up to 10,000 policies. Split it into parts and import each one.'; end if;
  perform pg_advisory_xact_lock(hashtext('policy_import'), hashtext(v_org::text)); -- one import at a time

  select min(x.n) n, min(btrim(x.policy_no)) no, count(*) c into v_bad from jsonb_to_recordset(p_rows) x(n integer, policy_no text)
   group by lower(btrim(coalesce(x.policy_no, ''))) having count(*) > 1 or length(lower(btrim(coalesce(x.policy_no, '')))) not between 1 and 100 order by 1 limit 1;
  if found then
    if v_bad.c > 1 and coalesce(v_bad.no, '') <> '' then raise exception 'Policy % is in the file more than once.', v_bad.no; end if;
    raise exception 'Row %: enter a policy number of up to 100 characters.', v_bad.n;
  end if;
  select r.n into v_bad from private.policy_import_rows(v_org, p_rows) r
   where not coalesce(r.bu in (select b.id from public.business_units b where b.org_id = v_org), true) or not coalesce(r.product in (select l.id from public.product_lines l where l.org_id = v_org), true)
      or not coalesce(r.branch in (select h.id from public.branches h where h.org_id = v_org), true)
      or not coalesce(r.btype in ('new','renewal'), true) or r.status not in ('open','renewed','lost') or r.chance not between 0 and 100
      or r.premium not between 0 and 1e12 or not coalesce(r.brokerage between 0 and 1e12, true) or (r.premium > 0 and r.brokerage > r.premium)
      or r.starts > r.expires or length(r.client) > 200 or length(r.insurer) > 200 or length(r.industry) > 100 or length(r.state) > 100 order by r.n limit 1;
  if found then raise exception 'Row % has a value that cannot be saved. Please check it and upload the file again.', v_bad.n; end if;

  select jsonb_agg(jsonb_build_object('n', g.n, 'policy', g.policy_no, 'missing', g.missing) order by g.n) into v_gaps from (
    select r.n, r.policy_no, array_remove(array[case when r.client is null then 'client' end, case when r.bu is null then 'vertical' end, case when r.expires is null then 'expiry date' end, case when r.brokerage is null then 'brokerage' end], null) missing
      from private.policy_import_rows(v_org, p_rows) r where r.client is null or r.bu is null or r.expires is null or r.brokerage is null order by r.n limit 20) g;
  if v_gaps is not null then
    if p_save then raise exception 'Some new policies are incomplete. Please check the file again.'; end if;
    return jsonb_build_object('incomplete', v_gaps);
  end if;

  select jsonb_build_object('rows', count(*), 'added', count(*) filter (where r.id is null), 'changed', count(*) filter (where r.changed), 'same', count(*) filter (where r.id is not null and not r.changed),
      'renewed', count(*) filter (where r.id is not null and r.status = 'renewed' and r.old_status is distinct from 'renewed'), 'lost', count(*) filter (where r.id is not null and r.status = 'lost' and r.old_status is distinct from 'lost'),
      'brokerage', sum(r.brokerage), 'open', count(*) filter (where r.status = 'open'),
      'assumed', count(*) filter (where r.id is null and r.status = 'open' and nullif(x.v ->> 'chance', '') is null),
      'clients', count(distinct (r.bu, lower(r.client))) filter (where r.client_id is null),
      'sample', (select count(*) from public.policy_register where org_id = v_org and is_sample),
      'kept', (select count(*) from public.policy_register where org_id = v_org and not is_sample) - count(r.id))
    into v_out from private.policy_import_rows(v_org, p_rows) r join (select (v ->> 'n')::integer n, v from jsonb_array_elements(p_rows) v) x on x.n = r.n;
  if not p_save then return v_out; end if;

  insert into private.policy_samples_removed (policy) select to_jsonb(p) from public.policy_register p where p.org_id = v_org and p.is_sample;
  delete from public.policy_register where org_id = v_org and is_sample;
  insert into public.clients (org_id, business_unit_id, name, status, industry, state, branch_id)
    select v_org, r.bu, min(r.client), 'active', max(r.industry), max(r.state), max(r.branch::text)::uuid from private.policy_import_rows(v_org, p_rows) r where r.client_id is null group by r.bu, lower(r.client);
  update public.clients c set industry = coalesce(d.industry, c.industry), state = coalesce(d.state, c.state), branch_id = coalesce(d.branch, c.branch_id)
    from (select r.client_id, max(r.industry) industry, max(r.state) state, max(r.branch::text)::uuid branch from private.policy_import_rows(v_org, p_rows) r where coalesce(r.industry, r.state, r.branch::text) is not null group by 1) d
   where c.id = d.client_id and (coalesce(d.industry, c.industry), coalesce(d.state, c.state), coalesce(d.branch, c.branch_id)) is distinct from (c.industry, c.state, c.branch_id);
  insert into public.policy_register as p (org_id, policy_no, client_id, business_unit_id, product_line_id, insurer, inception_date, expiry_date, premium, brokerage_amt, brokerage_pct, business_type, business_type_demo, renewal_status, renewal_probability, is_sample)
    select v_org, r.policy_no, r.client_id, r.bu, r.product, r.insurer, r.starts, r.expires, r.premium, r.brokerage, case when r.premium > 0 then round(r.brokerage / r.premium * 100, 2) else 0 end, r.btype, false, r.status, r.chance, false
      from private.policy_import_rows(v_org, p_rows) r where r.id is null or r.changed
    on conflict (org_id, lower(policy_no)) do update set client_id = excluded.client_id, business_unit_id = excluded.business_unit_id, product_line_id = excluded.product_line_id, insurer = excluded.insurer,
      inception_date = excluded.inception_date, expiry_date = excluded.expiry_date, premium = excluded.premium, brokerage_amt = excluded.brokerage_amt, brokerage_pct = excluded.brokerage_pct,
      business_type = excluded.business_type, renewal_status = excluded.renewal_status, renewal_probability = excluded.renewal_probability;

  insert into public.audit_log (org_id, actor_user_id, actor_email, actor_name, actor_role, action, entity, summary, metadata)
    select v_org, auth.uid(), auth.jwt() ->> 'email', m.full_name, m.role::text, 'policies.import', 'policy_register',
           format('Imported the policy list: %s added, %s updated', v_out ->> 'added', v_out ->> 'changed'), v_out || jsonb_build_object('file', left(p_file, 200))
      from public.org_members m where m.org_id = v_org and m.user_id = auth.uid();
  return v_out || jsonb_build_object('saved', true);
end $$;

-- As in 024. A policy carried forward under the same number has renewed too.
create or replace function private.variance_clients(p_response uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.client_id, 'name', x.name, 'policies', x.n, 'expiry', x.expiry, 'amount', x.amount, 'renewed', x.renewed, 'lost', x.lost, 'gone', x.gone) order by x.amount desc, x.name), '[]')
    from (select v.client_id, min(v.client_name) name, count(*) n, min(v.expiry_date) expiry, sum(v.brokerage) amount,
                 coalesce(sum(v.brokerage) filter (where p.renewal_status = 'renewed' or (p.renewal_status is distinct from 'lost' and p.expiry_date > v.expiry_date + 180)), 0) renewed,
                 coalesce(sum(v.brokerage) filter (where p.renewal_status = 'lost'), 0) lost, coalesce(sum(v.brokerage) filter (where p.id is null), 0) gone
            from public.variance_renewals v left join public.policy_register p on p.id = v.policy_id where v.response_id = p_response group by v.client_id) x
$$;

revoke all on function private.policy_import_rows(uuid, jsonb), private.variance_clients(uuid) from public, anon, authenticated;
revoke all on function public.fn_policies_import(jsonb, boolean, text) from public, anon;
grant execute on function public.fn_policies_import(jsonb, boolean, text) to authenticated;
