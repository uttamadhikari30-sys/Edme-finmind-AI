-- Cost Control percentages drive every P&L. Everyone in the company may read
-- them (the P&L screens need them); only Owner, CFO and Finance may change them.
-- Before this, any member could write to the table directly, past the screen.
drop policy if exists org_all on public.cost_config;

drop policy if exists cost_config_read on public.cost_config;
create policy cost_config_read on public.cost_config for select to authenticated
  using (org_id in (select public.user_org_ids()));

drop policy if exists cost_config_insert on public.cost_config;
create policy cost_config_insert on public.cost_config for insert to authenticated
  with check (org_id in (select m.org_id from public.org_members m
                          where m.user_id = (select auth.uid()) and m.role::text in ('owner','cfo','finance')));

drop policy if exists cost_config_update on public.cost_config;
create policy cost_config_update on public.cost_config for update to authenticated
  using (org_id in (select m.org_id from public.org_members m
                     where m.user_id = (select auth.uid()) and m.role::text in ('owner','cfo','finance')))
  with check (org_id in (select m.org_id from public.org_members m
                          where m.user_id = (select auth.uid()) and m.role::text in ('owner','cfo','finance')));

drop policy if exists cost_config_delete on public.cost_config;
create policy cost_config_delete on public.cost_config for delete to authenticated
  using (org_id in (select m.org_id from public.org_members m
                     where m.user_id = (select auth.uid()) and m.role::text in ('owner','cfo','finance')));

revoke all on public.cost_config from anon;
