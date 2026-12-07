-- Client-wise monthly estimate for the current FY's remaining months.
-- The 4-month tail (Dec..Mar) is now entered per month; estimate_4mo is kept
-- as their sum so every existing read (FY-estimate display etc.) is unchanged.
alter table public.aop_plan_lines
  add column if not exists est_dec numeric not null default 0,
  add column if not exists est_jan numeric not null default 0,
  add column if not exists est_feb numeric not null default 0,
  add column if not exists est_mar numeric not null default 0;

-- Backfill: split any existing 4-month lump evenly across the four months.
update public.aop_plan_lines
  set est_dec = round(estimate_4mo / 4),
      est_jan = round(estimate_4mo / 4),
      est_feb = round(estimate_4mo / 4),
      est_mar = estimate_4mo - 3 * round(estimate_4mo / 4)
  where estimate_4mo > 0 and est_dec = 0 and est_jan = 0 and est_feb = 0 and est_mar = 0;
