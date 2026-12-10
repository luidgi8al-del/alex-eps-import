# Envoi automatique des absences AS

1. Executer `schema_as_absence_emails.sql` dans le SQL Editor Supabase.
2. Dans Resend, verifier le domaine professionnel `citescolairehugorenoir.org` avec les enregistrements DNS demandes. Une adresse d'un domaine non verifie ne peut pas etre utilisee comme expediteur.
3. Dans Supabase > Edge Functions > Secrets, ajouter :
   - `RESEND_API_KEY` : cle API Resend ;
   - `EPS_EMAIL_FROM` : `EPS LVH <louita@citescolairehugorenoir.org>` ;
   - `EPS_EMAIL_REPLY_TO` : `louita@citescolairehugorenoir.org` ;
   - `EPS_TIME_ZONE` : `Africa/Casablanca`.
4. Deployer `supabase/functions/eps-as-absence-email/index.ts` sous le nom `eps-as-absence-email`. La fonction accepte le mode worker protégé par `EPS_ABSENCE_WORKER_SECRET`.
5. Dans Vault, créer `EPS_ABSENCE_WORKER_SECRET` avec une longue valeur aléatoire, puis exécuter `supabase/migrations/20261210100000_as_absence_email_worker.sql` dans le SQL Editor. Le cron appelle la fonction chaque minute.
6. Faire un appel d'essai avec une adresse parent contrôlée. Le bouton de validation met les messages en file ; l'envoi continue même si le site ou le téléphone est fermé.

La cle Resend et la cle service Supabase ne doivent jamais etre placees dans le site, l'application Android ou GitHub.
