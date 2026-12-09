-- Envoi automatique des rappels AS à J-7.
-- Avant d'exécuter cette migration dans Supabase :
-- 1) déployer supabase/functions/eps-as-event-reminders ;
-- 2) enregistrer dans Vault un secret nommé EPS_EVENT_REMINDER_SECRET,
--    avec exactement la même valeur que la variable de fonction ;
-- 3) conserver l'extension pg_net activée (elle est disponible par défaut sur Supabase).
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'eps-as-event-reminders-daily';
exception when undefined_table then null;
end $$;

select cron.schedule(
  'eps-as-event-reminders-daily',
  '0 7 * * *',
  $$
    select net.http_post(
      url := 'https://griahowpsuxbmdywiktj.supabase.co/functions/v1/eps-as-event-reminders',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-eps-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'EPS_EVENT_REMINDER_SECRET' limit 1)
      ),
      body := '{}'::jsonb
    );
  $$
);
