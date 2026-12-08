-- Envoi des e-mails AS en arriere-plan.
--
-- Le site et l'application deposent la campagne dans une file d'attente ; le serveur envoie
-- ensuite les messages par petits paquets, meme si la page ou l'application est fermee.
-- Quand c'est fini, une fenetre "E-mails envoyes" apparait sur le site et l'application.
--
-- A executer une fois dans le SQL Editor de Supabase, en entier. Le script est idempotent :
-- le relancer ne perd rien et ne cree pas de doublon.
--
-- Il ne touche a aucune table existante. Les tables d'historique (eps_email_campaigns,
-- eps_email_deliveries) restent la reference de ce qui est parti.
--
-- Apres ce script : redeployer la fonction eps-as-slot-email et desactiver "Verify JWT" sur
-- elle (la fonction verifie deja elle-meme la connexion de chaque professeur). Sans cela, le
-- relais automatique ci-dessous ne peut pas la reveiller.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

begin;

-- Une ligne par campagne envoyee en arriere-plan.
create table if not exists public.eps_email_jobs (
  campaign_id uuid primary key references public.eps_email_campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  institution_id uuid not null references public.institutions(id) on delete cascade,
  mode text not null,
  status text not null default 'queued' check (status in ('queued', 'running', 'paused', 'done')),
  total integer not null default 0 check (total >= 0),
  -- Pieces jointes conservees le temps de l'envoi seulement : effacees des que c'est fini.
  attachments jsonb,
  reply_to text,
  error_message text,
  attempts integer not null default 0,
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  acknowledged_at timestamptz
);

create index if not exists eps_email_jobs_pending
  on public.eps_email_jobs(status, created_at) where status in ('queued', 'running');
create index if not exists eps_email_jobs_user_open
  on public.eps_email_jobs(user_id, created_at desc) where acknowledged_at is null;

-- Un message a envoyer par ligne, deja personnalise. Videe a la fin de chaque campagne.
create table if not exists public.eps_email_outbox (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.eps_email_jobs(campaign_id) on delete cascade,
  position integer not null,
  student_id text,
  student_name text,
  division text,
  recipient_email text not null,
  recipient_type text,
  subject_text text not null,
  message_text text not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  error_message text,
  updated_at timestamptz not null default now(),
  unique (campaign_id, position)
);

create index if not exists eps_email_outbox_next
  on public.eps_email_outbox(campaign_id, status, position);

alter table public.eps_email_jobs enable row level security;
alter table public.eps_email_outbox enable row level security;

-- La file des messages n'est lue que par le serveur. Chaque professeur voit l'etat de ses
-- propres envois (jamais les pieces jointes) et peut seulement fermer la fenetre de fin.
revoke all on table public.eps_email_outbox from anon, authenticated;
revoke all on table public.eps_email_jobs from anon, authenticated;
grant select (campaign_id, user_id, mode, status, total, error_message, created_at, updated_at, finished_at, acknowledged_at)
  on public.eps_email_jobs to authenticated;
grant update (acknowledged_at) on public.eps_email_jobs to authenticated;

drop policy if exists eps_email_job_read on public.eps_email_jobs;
create policy eps_email_job_read on public.eps_email_jobs for select to authenticated
  using (user_id = auth.uid());
drop policy if exists eps_email_job_acknowledge on public.eps_email_jobs;
create policy eps_email_job_acknowledge on public.eps_email_jobs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Reveille la fonction d'envoi seulement s'il reste du travail et que personne ne s'en occupe.
-- La fonction s'enchaine elle-meme d'un paquet au suivant ; ce relais ne sert qu'a reprendre
-- si cet enchainement s'est interrompu (coupure, redemarrage de Supabase).
create or replace function public.eps_email_worker_kick()
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if exists (
    select 1 from public.eps_email_jobs
     where status in ('queued', 'running')
       and (lease_until is null or lease_until < now())
  ) then
    perform net.http_post(
      url := 'https://griahowpsuxbmdywiktj.supabase.co/functions/v1/eps-as-slot-email',
      body := jsonb_build_object('mode', 'worker'),
      headers := jsonb_build_object('Content-Type', 'application/json'),
      timeout_milliseconds := 10000
    );
  end if;
end;
$$;

revoke execute on function public.eps_email_worker_kick() from public, anon, authenticated;

-- La fonction d'envoi demande si tout est en place avant d'accepter un envoi en arriere-plan.
-- Tant que ce script n'a pas ete lance, le site et l'application gardent l'envoi d'avant.
create or replace function public.eps_email_background_ready()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from cron.job where jobname = 'eps-email-worker' and active);
$$;

revoke execute on function public.eps_email_background_ready() from public, anon, authenticated;
grant execute on function public.eps_email_background_ready() to service_role;

commit;

-- Le relais toutes les 30 secondes (remplace l'ancien s'il existe deja).
do $$
begin
  if exists (select 1 from cron.job where jobname = 'eps-email-worker') then
    perform cron.unschedule('eps-email-worker');
  end if;
  perform cron.schedule('eps-email-worker', '30 seconds', 'select public.eps_email_worker_kick()');
end;
$$;

-- Verification : doit renvoyer une ligne "eps-email-worker" active.
select jobname, schedule, active from cron.job where jobname = 'eps-email-worker';
