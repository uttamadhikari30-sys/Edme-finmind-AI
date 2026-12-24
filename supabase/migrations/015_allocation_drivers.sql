-- Allocation by cost driver.
--   Cost type      Direct (Front Office) | Allocated (Mid Office, Support)
--   Cost pool      one activity inside Mid Office or Support, e.g. Placement
--   Cost driver    what the pool is shared by, e.g. count of RFQs
-- A pool is an allocation_rules row with method = 'driver'. The volumes behind
-- each driver are kept per vertical and year in allocation_drivers. Pools start
-- switched off, so no P&L changes until Finance turns them on.

alter table public.allocation_rules
  add column if not exists cost_category text check (cost_category in ('mid','support')),
  add column if not exists pool_pct numeric(8,4) check (pool_pct between 0 and 100),
  add column if not exists driver text,
  add column if not exists driver2 text,
  add column if not exists mix_pct numeric(5,2) not null default 100 check (mix_pct between 0 and 100),
  add column if not exists band_weights numeric[] not null default '{1,2,4,8,15}' check (array_length(band_weights,1) = 5 and 0 <= all (band_weights));
alter table public.allocation_rules drop constraint if exists allocation_rules_driver_check;
alter table public.allocation_rules add constraint allocation_rules_driver_check
  check ((method = 'driver') = (driver is not null and cost_category is not null and pool_pct is not null));

create table if not exists public.allocation_drivers (
  org_id           uuid not null references public.organizations(id) on delete cascade,
  fiscal_year      text not null check (fiscal_year ~ '^FY 20[0-9]{2}-[0-9]{2}$'),
  business_unit_id uuid not null references public.business_units(id) on delete cascade,
  driver           text not null check (driver ~ '^[a-z0-9_]{2,40}$'),
  value            numeric(18,2) not null check (value >= 0),
  updated_by       uuid default auth.uid(),
  updated_at       timestamptz not null default now(),
  primary key (org_id, fiscal_year, business_unit_id, driver)
);
create index if not exists allocation_drivers_bu on public.allocation_drivers (business_unit_id);
alter table public.allocation_drivers enable row level security;
revoke all on public.allocation_drivers from anon;
grant select, insert, update, delete on public.allocation_drivers to authenticated;
drop policy if exists mgmt_read on public.allocation_drivers;
drop policy if exists role_insert on public.allocation_drivers;
drop policy if exists role_update on public.allocation_drivers;
drop policy if exists role_delete on public.allocation_drivers;
create policy mgmt_read on public.allocation_drivers for select to authenticated using (org_id in (select private.orgs_as('{owner,cfo,ceo,finance}')));
create policy role_insert on public.allocation_drivers for insert to authenticated
  with check (org_id in (select private.orgs_as('{owner,cfo,finance}')) and business_unit_id in (select b.id from public.business_units b where b.org_id = allocation_drivers.org_id));
create policy role_update on public.allocation_drivers for update to authenticated using (org_id in (select private.orgs_as('{owner,cfo,finance}')))
  with check (org_id in (select private.orgs_as('{owner,cfo,finance}')) and business_unit_id in (select b.id from public.business_units b where b.org_id = allocation_drivers.org_id));
create policy role_delete on public.allocation_drivers for delete to authenticated using (org_id in (select private.orgs_as('{owner,cfo,finance}')));

-- Every pool's split across verticals. A driver with no volumes falls back to
-- this year's volumes (AOP only) and then to revenue share; `basis` says which:
--   ready | current (AOP using this year's volumes) | partial (one of two drivers) | revenue
-- A Business Head receives their own vertical's rows only.
create or replace function public.fn_allocation_shares()
returns table (rule_id uuid, purpose text, cost_category text, pool_pct numeric, is_active boolean, business_unit_id uuid, share numeric, revenue_share numeric, basis text)
language sql stable security definer set search_path = public, pg_temp as $$
  with me as (select m.org_id, m.role::text as role from public.org_members m where m.user_id = auth.uid() limit 1),
  y as (select public.fn_dept_fy_start() as s),
  yrs as (select v.purpose, v.pref, 'FY ' || (y.s + v.off) || '-' || right((y.s + v.off + 1)::text, 2) as fy
            from y, (values ('mis',1,0),('aop',1,1),('aop',2,0)) v(purpose, pref, off)),
  bu as (select b.id, b.is_active from public.business_units b join me on me.org_id = b.org_id),
  rev as (select l.business_unit_id as id, greatest(sum(l.credit_amount - l.debit_amount), 0) as amt
            from public.journal_entry_lines l
            join public.journal_entries j on j.id = l.journal_entry_id and j.status = 'posted'
            join me on me.org_id = j.org_id
            join public.chart_of_accounts c on c.id = l.account_id and c.account_type = 'revenue'
           where l.business_unit_id is not null group by 1),
  reg as (select p.business_unit_id as id, sum(p.premium) as premium, count(*)::numeric as policies, count(distinct p.client_id)::numeric as clients,
                 sum(p.brokerage_amt) as brok, coalesce(sum(p.brokerage_amt) filter (where pl.code in ('GMC','GPA','GTL','GTLI','EB')), 0) as eb
            from public.policy_register p join me on me.org_id = p.org_id
            left join public.product_lines pl on pl.id = p.product_line_id
           where p.inception_date > current_date - 365 group by 1),
  pool as (select r.* from public.allocation_rules r join me on me.org_id = r.org_id where r.method = 'driver'),
  slot as (select p.id as rid, 1 as n, p.driver as d, case when p.driver2 is null then 100 else p.mix_pct end as mix, p.purpose, p.band_weights from pool p
           union all
           select p.id, 2, p.driver2, 100 - p.mix_pct, p.purpose, p.band_weights from pool p where p.driver2 is not null),
  -- Volumes entered by Finance.
  typed as (select s.rid, s.n, yr.pref, v.business_unit_id as id,
                   sum(v.value * case when s.d = 'claims_count' then s.band_weights[right(v.driver, 1)::int] else 1 end) as val
              from slot s join yrs yr on yr.purpose = s.purpose
              join public.allocation_drivers v on v.org_id = (select org_id from me) and v.fiscal_year = yr.fy
               and (v.driver = s.d or (s.d = 'claims_count' and v.driver ~ '^claims_n[1-5]$') or (s.d = 'claims_value' and v.driver ~ '^claims_v[1-5]$'))
             group by 1, 2, 3, 4),
  -- Volumes the platform already holds.
  auto as (select s.rid, s.n, 1 as pref, bu.id,
                  case s.d when 'revenue' then rev.amt
                           when 'eb_revenue' then rev.amt * reg.eb / nullif(reg.brok, 0)
                           when 'non_eb_revenue' then rev.amt * (1 - coalesce(reg.eb / nullif(reg.brok, 0), 0))
                           when 'premium' then reg.premium when 'policies' then reg.policies when 'clients' then reg.clients
                           when 'equal' then case when bu.is_active then 1 else 0 end end as val
             from slot s cross join bu left join rev on rev.id = bu.id left join reg on reg.id = bu.id
            where s.d in ('revenue','eb_revenue','non_eb_revenue','premium','policies','clients','equal')),
  vol as (select * from typed union all select * from auto),
  tot as (select rid, n, pref, sum(val) as t from vol group by 1, 2, 3 having sum(val) > 0),
  pick as (select distinct on (rid, n) rid, n, pref, t from tot order by rid, n, pref),
  -- With two drivers, weight only the ones that have volumes.
  live as (select s.rid, sum(s.mix) filter (where k.t is not null) as mix, count(*) filter (where s.mix > 0) as wanted,
                  count(*) filter (where s.mix > 0 and k.t is not null) as found, max(k.pref) as pref
             from slot s left join pick k on k.rid = s.rid and k.n = s.n group by 1),
  drv as (select s.rid, v.id, sum(v.val / k.t * s.mix) as score
            from slot s join pick k on k.rid = s.rid and k.n = s.n join vol v on v.rid = s.rid and v.n = s.n and v.pref = k.pref group by 1, 2),
  base as (select bu.id, coalesce(rev.amt, 0) / nullif((select sum(amt) from rev), 0) as rs from bu left join rev on rev.id = bu.id)
  select p.id, p.purpose, p.cost_category, p.pool_pct, p.is_active, base.id,
         case when coalesce(live.mix, 0) > 0 then coalesce(drv.score, 0) / live.mix else base.rs end,
         base.rs,
         case when coalesce(live.mix, 0) = 0 then 'revenue' when live.found < live.wanted then 'partial' when live.pref = 2 then 'current' else 'ready' end
    from pool p join live on live.rid = p.id cross join base left join drv on drv.rid = p.id and drv.id = base.id, me
   where me.role <> 'bh' or base.id in (select private.own_bu_ids())
$$;
revoke all on function public.fn_allocation_shares() from public, anon;
grant execute on function public.fn_allocation_shares() to authenticated;

-- Replaces one category's pools in one step, so a rule book is never half saved.
-- Runs with the caller's own rights: only Owner, CFO and Finance get through.
create or replace function public.fn_allocation_pools_save(p_purpose text, p_category text, p_active boolean, p_pools jsonb)
returns void language plpgsql set search_path = public, pg_temp as $$
declare o uuid;
begin
  select m.org_id into o from public.org_members m where m.user_id = auth.uid() and m.role::text in ('owner','cfo','finance') limit 1;
  if o is null then raise exception 'Only the Owner, CFO and Finance can change allocation.'; end if;
  if p_purpose not in ('mis','aop') or p_category not in ('mid','support') then raise exception 'Unknown rule book.'; end if;
  if jsonb_typeof(p_pools) is distinct from 'array' or jsonb_array_length(p_pools) not between 1 and 30 then raise exception 'Add at least one cost pool.'; end if;
  if (select abs(sum((x ->> 'pool_pct')::numeric) - 100) from jsonb_array_elements(p_pools) x) > 0.01 then raise exception 'The cost pools must add up to 100%%.'; end if;
  delete from public.allocation_rules where org_id = o and method = 'driver' and purpose = p_purpose and cost_category = p_category;
  insert into public.allocation_rules (org_id, name, source_type, method, is_active, priority, purpose, cost_category, pool_pct, driver, driver2, mix_pct, band_weights)
  select o, left(btrim(x.l ->> 'name'), 80), 'expense', 'driver', p_active, x.ord::int, p_purpose, p_category, (x.l ->> 'pool_pct')::numeric,
         x.l ->> 'driver', nullif(x.l ->> 'driver2', ''), case when nullif(x.l ->> 'driver2', '') is null then 100 else (x.l ->> 'mix_pct')::numeric end,
         (select array_agg(w::numeric) from jsonb_array_elements_text(x.l -> 'band_weights') w)
    from jsonb_array_elements(p_pools) with ordinality x(l, ord);
end $$;
revoke all on function public.fn_allocation_pools_save(text,text,boolean,jsonb) from public, anon;
grant execute on function public.fn_allocation_pools_save(text,text,boolean,jsonb) to authenticated;

-- Department costs: "Common" now says which allocated category it belongs to.
-- 'common' stays Support; 'mid' is new.
alter table public.dept_cost_lines drop constraint if exists dept_cost_lines_allocation_check;
alter table public.dept_cost_lines add constraint dept_cost_lines_allocation_check check (allocation in ('common','mid','vertical'));

-- Starting pools, switched off. The percentages are placeholders for Finance to set.
insert into public.allocation_rules (org_id, name, source_type, method, is_active, priority, purpose, cost_category, pool_pct, driver, driver2, mix_pct)
select o.id, p.name, 'expense', 'driver', false, p.ord, b.purpose, p.cat, p.pct, p.d1, p.d2, p.mix
  from public.organizations o cross join (values ('mis'),('aop')) b(purpose) cross join (values
    ('mid',1,'Placement',25,'rfq',null,100), ('mid',2,'EB Servicing',25,'eb_lives',null,100),
    ('mid',3,'Non-EB Servicing',25,'non_eb_revenue',null,100), ('mid',4,'Claims',25,'claims_count','claims_value',50),
    ('support',1,'Management',25,'revenue',null,100), ('support',2,'Finance & Accounts',12.5,'revenue',null,100),
    ('support',3,'Legal & Compliance',12.5,'revenue',null,100), ('support',4,'Marketing',12.5,'revenue',null,100),
    ('support',5,'HR & Training',12.5,'headcount',null,100), ('support',6,'IT & Systems',12.5,'headcount',null,100),
    ('support',7,'Office & Admin',12.5,'headcount',null,100)) p(cat, ord, name, pct, d1, d2, mix)
 where not exists (select 1 from public.allocation_rules r where r.org_id = o.id and r.method = 'driver');
