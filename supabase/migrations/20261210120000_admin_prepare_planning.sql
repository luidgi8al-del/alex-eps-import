-- Permet à l'administrateur de préparer le planning d'un professeur de son établissement.
-- Le professeur cible reste un compte actif du même établissement ; les autres comptes
-- conservent leurs règles d'écriture habituelles.

drop policy if exists "eps admin insert schedule slots" on public.class_schedule_slots;
create policy "eps admin insert schedule slots" on public.class_schedule_slots
  for insert to authenticated
  with check (
    eps_account_active()
    and eps_is_admin(eps_institution())
    and eps_institution(user_id) = eps_institution()
  );

drop policy if exists "eps admin update schedule slots" on public.class_schedule_slots;
create policy "eps admin update schedule slots" on public.class_schedule_slots
  for update to authenticated
  using (
    eps_account_active()
    and eps_is_admin(eps_institution())
    and eps_institution(user_id) = eps_institution()
  )
  with check (
    eps_account_active()
    and eps_is_admin(eps_institution())
    and eps_institution(user_id) = eps_institution()
  );

drop policy if exists "eps admin delete schedule slots" on public.class_schedule_slots;
create policy "eps admin delete schedule slots" on public.class_schedule_slots
  for delete to authenticated
  using (eps_account_active() and eps_is_admin(eps_institution()));

drop policy if exists "eps admin insert period activities" on public.period_activities;
create policy "eps admin insert period activities" on public.period_activities
  for insert to authenticated
  with check (
    eps_account_active()
    and eps_is_admin(eps_institution())
    and eps_institution(user_id) = eps_institution()
    and exists (select 1 from public.class_schedule_slots s
      where s.id = slot_id and eps_institution(s.user_id) = eps_institution())
  );

drop policy if exists "eps admin update period activities" on public.period_activities;
create policy "eps admin update period activities" on public.period_activities
  for update to authenticated
  using (eps_account_active() and eps_is_admin(eps_institution()))
  with check (
    eps_account_active()
    and eps_is_admin(eps_institution())
    and eps_institution(user_id) = eps_institution()
    and exists (select 1 from public.class_schedule_slots s
      where s.id = slot_id and eps_institution(s.user_id) = eps_institution())
  );

drop policy if exists "eps admin delete period activities" on public.period_activities;
create policy "eps admin delete period activities" on public.period_activities
  for delete to authenticated
  using (eps_account_active() and eps_is_admin(eps_institution()));
