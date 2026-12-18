-- NE PLUS EXECUTER (18/12/2026). Ce relais enverrait TOUTES les absences en file, meme jamais
-- demandees. Il est arrete par schema_absence_file_emails.sql ; l'envoi se fait appel par appel.
-- Traitement serveur des mails d'absence AS, même lorsque le site est fermé.
-- Prérequis : déployer eps-as-absence-email et enregistrer EPS_ABSENCE_WORKER_SECRET
-- dans Vault avec la même valeur que le secret de la fonction.
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'eps-as-absence-email-worker';
exception when undefined_table then null;
end $$;

select cron.schedule(
  'eps-as-absence-email-worker',
  '* * * * *',
  $$
    select net.http_post(
      url := 'https://griahowpsuxbmdywiktj.supabase.co/functions/v1/eps-as-absence-email',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-eps-absence-worker-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'EPS_ABSENCE_WORKER_SECRET' limit 1)
      ),
      body := '{"mode":"worker"}'::jsonb
    );
  $$
);

select jobname, schedule, active from cron.job where jobname = 'eps-as-absence-email-worker';
