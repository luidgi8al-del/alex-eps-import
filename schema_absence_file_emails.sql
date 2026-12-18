-- E-mails d'absence AS : envoi en arriere-plan par la file des e-mails AS (18/12/2026).
--
-- A executer une fois dans le SQL Editor de Supabase, en entier. Idempotent : le relancer ne
-- perd rien. Aucune donnee n'est effacee ni modifiee : on ajoute deux colonnes vides et on
-- arrete un relais.
--
-- 1. La file des e-mails AS (eps_email_outbox) apprend a porter un e-mail d'absence :
--    - message_html : le message tel qu'il est envoye aujourd'hui (nom, seance et date en gras) ;
--    - absence_queue_id : la ligne d'absence correspondante, marquee « envoyee » une fois partie.
-- 2. Le relais automatique propre aux absences est arrete. Il etait refuse a chaque minute
--    (Verify JWT) et, debloque, aurait envoye toutes les absences en attente depuis septembre,
--    meme celles dont l'envoi n'a jamais ete demande. L'envoi se fait desormais appel par appel.
--
-- Ordre : ce script D'ABORD, puis redeployer eps-as-slot-email et eps-as-absence-email.

begin;

alter table public.eps_email_outbox add column if not exists message_html text;
alter table public.eps_email_outbox add column if not exists absence_queue_id uuid
  references public.unss_absence_email_queue(id) on delete set null;
create index if not exists eps_email_outbox_absence
  on public.eps_email_outbox(absence_queue_id) where absence_queue_id is not null;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'eps-as-absence-email-worker';
exception when undefined_table then null;
end $$;

commit;

-- Verification : deux lignes « oui », et le relais d'absence absent (0).
select 'colonne message_html' as controle,
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
         and table_name = 'eps_email_outbox' and column_name = 'message_html') then 'oui' else 'NON' end as resultat
union all
select 'colonne absence_queue_id',
       case when exists (select 1 from information_schema.columns where table_schema = 'public'
         and table_name = 'eps_email_outbox' and column_name = 'absence_queue_id') then 'oui' else 'NON' end
union all
select 'relais absence encore programme',
       (select count(*)::text from cron.job where jobname = 'eps-as-absence-email-worker');
