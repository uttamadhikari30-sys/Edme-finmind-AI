-- MIS / AOP data cuts: reporting layers, New/Renewal tag, RM + CTC + reward inputs.
-- Additive only. Every seeded value is flagged as demo so it can be replaced.

-- 1. Reporting layers: Corporate (ABG, New Team A-E) / Reinsurance (Fac, Treaty) / Retail
create table if not exists public.reporting_units (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null,
  layer text not null check (layer in ('corporate','reinsurance','retail')),
  code text not null,
  name text not null,
  sort_order int not null default 0,
  unique (org_id, code)
);
alter table public.reporting_units enable row level security;
drop policy if exists ru_select on public.reporting_units;
create policy ru_select on public.reporting_units for select
  using (org_id in (select user_org_ids()));
drop policy if exists ru_write on public.reporting_units;
create policy ru_write on public.reporting_units for all
  using (org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role in ('owner','cfo','finance')))
  with check (org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role in ('owner','cfo','finance')));

alter table public.business_units
  add column if not exists reporting_unit_id uuid references public.reporting_units(id) on delete set null;

-- 2. RM count, average CTC and reward per sales head. CTC is sensitive: no BH / viewer access.
create table if not exists public.productivity_inputs (
  org_id uuid not null,
  basis text not null check (basis in ('mis','aop')),
  business_unit_id uuid not null references public.business_units(id) on delete cascade,
  rm_count numeric check (rm_count >= 0),
  avg_ctc numeric check (avg_ctc >= 0),       -- ₹ per RM per year
  reward_amt numeric check (reward_amt >= 0), -- ₹, included in the head's revenue
  is_demo boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (org_id, basis, business_unit_id)
);
alter table public.productivity_inputs enable row level security;
drop policy if exists pi_select on public.productivity_inputs;
create policy pi_select on public.productivity_inputs for select
  using (org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role in ('owner','cfo','ceo','finance')));
drop policy if exists pi_write on public.productivity_inputs;
create policy pi_write on public.productivity_inputs for all
  using (org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role in ('owner','cfo','finance')))
  with check (org_id in (select m.org_id from public.org_members m where m.user_id = auth.uid() and m.role in ('owner','cfo','finance')));

-- 3. New vs Renewal belongs on the policy; renewal_status describes the NEXT renewal.
alter table public.policy_register add column if not exists business_type text check (business_type in ('new','renewal'));
alter table public.policy_register add column if not exists business_type_demo boolean not null default false;

-- 4. Structure for Edme. Only ABG and Retail map by name; sales heads are assigned on screen.
insert into public.reporting_units (org_id, layer, code, name, sort_order)
select o.org_id, v.layer, v.code, v.name, v.so
from (select distinct org_id from public.business_units where code = 'EIBLCC001') o
cross join (values
  ('corporate','ABG','ABG',10), ('corporate','TEAM_A','New Team A',20), ('corporate','TEAM_B','New Team B',30),
  ('corporate','TEAM_C','New Team C',40), ('corporate','TEAM_D','New Team D',50), ('corporate','TEAM_E','New Team E',60),
  ('reinsurance','FAC','Fac',70), ('reinsurance','TREATY','Treaty',80), ('retail','RETAIL','Retail',90)
) as v(layer, code, name, so)
on conflict (org_id, code) do nothing;

update public.business_units b set reporting_unit_id = u.id
from public.reporting_units u
where u.org_id = b.org_id and b.reporting_unit_id is null
  and ((b.name = 'ABG' and u.code = 'ABG') or (b.name = 'Retail' and u.code = 'RETAIL'));

-- 5. Demo New/Renewal tag, near each head's planned new-business share.
with share as (
  select org_id, business_unit_id,
    sum(planned_premium * brokerage_pct) filter (where basis = 'new') / nullif(sum(planned_premium * brokerage_pct), 0) as s
  from public.aop_plan_lines where included group by 1, 2
)
update public.policy_register p
set business_type = case when (abs(hashtext('bt' || p.policy_no)::bigint) % 1000) / 1000.0 < coalesce(s.s, 0.25) * 0.9 then 'new' else 'renewal' end,
    business_type_demo = true
from (select b.id, b.org_id, sh.s from public.business_units b left join share sh on sh.business_unit_id = b.id and sh.org_id = b.org_id) s
where s.id = p.business_unit_id and s.org_id = p.org_id and p.business_type is null;

-- 6. Demo RM count, CTC and reward, sized from each head's posted revenue.
with rev as (
  select b.org_id, b.id, b.code, sum(l.credit_amount - l.debit_amount) as r
  from public.business_units b
  join public.journal_entry_lines l on l.business_unit_id = b.id
  join public.journal_entries e on e.id = l.journal_entry_id and e.status = 'posted'
  join public.chart_of_accounts a on a.id = l.account_id and a.account_type = 'revenue'
  where exists (select 1 from public.reporting_units u where u.org_id = b.org_id)
  group by 1, 2, 3
), j as (
  select *, (abs(hashtext('rm' || code)::bigint) % 100) / 100.0 as j1,
            (abs(hashtext('ct' || code)::bigint) % 100) / 100.0 as j2,
            (abs(hashtext('rw' || code)::bigint) % 100) / 100.0 as j3
  from rev where r > 0
)
insert into public.productivity_inputs (org_id, basis, business_unit_id, rm_count, avg_ctc, reward_amt, is_demo)
select org_id, 'mis', id, greatest(2, round(r / (22000000 + 8000000 * j1))), round((14 + 9 * j2)) * 100000, round(r * (0.06 + 0.04 * j3)), true from j
union all
select org_id, 'aop', id, ceil(greatest(2, round(r / (22000000 + 8000000 * j1))) * 1.08), round((14 + 9 * j2) * 1.08, 1) * 100000, round(r * 1.15 * (0.065 + 0.04 * j3)), true from j
on conflict (org_id, basis, business_unit_id) do nothing;
