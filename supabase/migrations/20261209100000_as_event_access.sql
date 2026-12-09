-- Accès aux sorties AS : créateur, accompagnateurs sélectionnés et modérateur uniquement.
begin;

alter table public.institution_calendar_events
  add column if not exists institution_id uuid references public.institutions(id);

update public.institution_calendar_events e
   set institution_id = p.institution_id
  from public.profiles p
 where e.user_id = p.id and e.institution_id is null;

create index if not exists institution_calendar_events_as_access_idx
  on public.institution_calendar_events (institution_id, kind, user_id);

create or replace function public.eps_as_event_accessible(
  p_event_user uuid, p_event_institution uuid, p_kind text, p_comment text
) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare details jsonb := '{}'::jsonb;
begin
  if auth.uid() is null or not public.eps_account_active() then return false; end if;
  if p_kind is distinct from 'SORTIE' then
    return p_event_institution = public.eps_institution()
      or (p_event_institution is null and p_event_user = auth.uid());
  end if;
  if p_event_user = auth.uid() then return true; end if;
  if exists (select 1 from public.eps_installation_managers m
             where m.user_id = auth.uid()
               and m.institution_id = coalesce(p_event_institution, public.eps_institution())) then
    return true;
  end if;
  if left(coalesce(p_comment,''), char_length('EPS_AS_DETAILS:')) = 'EPS_AS_DETAILS:'
     and pg_input_is_valid(substring(p_comment from char_length('EPS_AS_DETAILS:') + 1), 'jsonb') then
    details := substring(p_comment from char_length('EPS_AS_DETAILS:') + 1)::jsonb;
  end if;
  return coalesce(details->'accompanyingTeacherIds' ? (auth.uid())::text, false);
end;
$$;
revoke all on function public.eps_as_event_accessible(uuid,uuid,text,text) from public;
grant execute on function public.eps_as_event_accessible(uuid,uuid,text,text) to authenticated;

drop policy if exists eps_read on public.institution_calendar_events;
drop policy if exists eps_insert on public.institution_calendar_events;
drop policy if exists eps_update on public.institution_calendar_events;
drop policy if exists eps_delete on public.institution_calendar_events;
drop policy if exists "select all calendar events" on public.institution_calendar_events;
drop policy if exists "insert own calendar events" on public.institution_calendar_events;
drop policy if exists "update own calendar events" on public.institution_calendar_events;
drop policy if exists "delete own calendar events" on public.institution_calendar_events;

create policy eps_read on public.institution_calendar_events for select to authenticated
using (public.eps_as_event_accessible(user_id, institution_id, kind, comment));

create policy eps_insert on public.institution_calendar_events for insert to authenticated
with check (public.eps_account_active() and user_id = auth.uid()
  and (institution_id = public.eps_institution()
       or (institution_id is null and public.eps_institution() is null)));

create policy eps_update on public.institution_calendar_events for update to authenticated
using (public.eps_as_event_accessible(user_id, institution_id, kind, comment))
with check (public.eps_as_event_accessible(user_id, institution_id, kind, comment));

create policy eps_delete on public.institution_calendar_events for delete to authenticated
using (public.eps_as_event_accessible(user_id, institution_id, kind, comment));

commit;
