-- New-hiring cost split: Fixed + Variable = Total CTC.
-- amount stays headcount × (fixed + variable); ctc_annual is kept as that
-- total so every existing aggregation (which reads amount / ctc_annual) is
-- unaffected.
alter table public.aop_cost_lines
  add column if not exists ctc_fixed numeric not null default 0,
  add column if not exists ctc_variable numeric not null default 0;

-- Backfill: treat any existing annual CTC as fixed so nothing is lost.
update public.aop_cost_lines
  set ctc_fixed = ctc_annual
  where category = 'hiring' and ctc_fixed = 0 and ctc_variable = 0 and ctc_annual > 0;
