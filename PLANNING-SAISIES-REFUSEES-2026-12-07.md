# Refus period_activities : champs internes du formulaire

L'éditeur d'un créneau reconstituait un objet de formulaire `{id, updated_at, activity, installation}` puis l'étalait dans la ligne envoyée au serveur. Les colonnes correctes `apsa_name` et `installation_name` étaient présentes, mais `activity` et `installation`, qui ne sont pas des colonnes SQL, partaient aussi. PostgREST refusait la ligne (HTTP 400, colonne activity absente). Après six tentatives, les opérations étaient conservées comme refus dans « Saisies à trancher ».

## Correction

- L'éditeur envoie uniquement le corps canonique, l'identifiant, le compte, le créneau et le numéro de période ; aucun étalement de l'objet du formulaire.
- `normalizeRecordShape` corrige uniquement `period_activities` : noms internes vers noms SQL si ceux-ci sont absents, suppression des alias. Une valeur canonique présente, y compris null, reste prioritaire. Les entrées originales ne sont pas modifiées.
- Normalisation avant stockage des nouvelles modifications et à l'envoi, pour protéger aussi les anciennes opérations encore en attente.
- « Réessayer » et « Réessayer toutes les saisies » normalisent les données et leur base, recalculent les champs modifiés et gardent la version de concurrence existante. Les anciennes fiches de refus restent dans l'archive de résolution existante.
- Aucun changement de schéma, aucun contournement des droits ou des conflits de version, aucune relance silencieuse des refus.

## Utilisation après publication

Actualiser le site/PWA, rouvrir les saisies refusées, puis cliquer sur « Réessayer toutes les saisies ». Cela réenvoie les données conservées avec les noms corrects. « J'ai compris » conserve le comportement d'abandon du refus ; ce n'est pas le geste de récupération à utiliser ici. Aucun accès à la copie réelle de l'utilisateur n'a été effectué : la réussite de son envoi devra être constatée après sa relance.

## Vérifications

- `planning-sync-shape.browser.cjs` : vrai éditeur, stockage IndexedDB réel et six refus fictifs reproduits ; relance canonique, identité/activité/installation/version et archive préservées ; requêtes serveur simulées acceptées ; ancienne file protégée ; autres entités inchangées.
- `offline-atomic.browser.cjs` : modification/suppression atomiques, panne d'écriture, nouvelle tentative, réouverture et isolation des comptes.
- `offline-reopen.browser.cjs` : vrai service worker et ressources de la correction disponibles après fermeture/réouverture hors réseau.
- `sync-feedback.test.cjs` (12 tests) et `sync-engine-retry.test.cjs` : états de sauvegarde et conservation des saisies lors des coupures réseau.

Version PWA : `eps-lvh-pwa-2026-12-07-planning-sync-138`, 301 ressources publiques. Livraison site/PWA ; aucune reconstruction de l'APK native.
