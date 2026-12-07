-- AOP builder enhancements: current-year run-rate basis + IRDAI consultation-paper %.
--   ytd_actual    : current FY books booked Apr..Nov (YTD) for this client line
--   estimate_4mo  : estimated books for the remaining 4 months (Dec..Mar)
--                   full-year current estimate = ytd_actual + estimate_4mo
--   irdai_pct     : signed adjustment to brokerage rate per the IRDAI consultation
--                   paper (e.g. -2 trims the effective brokerage %, +1 lifts it)
alter table public.aop_plan_lines
  add column if not exists ytd_actual   numeric not null default 0,
  add column if not exists estimate_4mo numeric not null default 0,
  add column if not exists irdai_pct    numeric not null default 0;
