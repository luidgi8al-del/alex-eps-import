# Consignes pour les agents (Codex, Claude…)

Avant de créer ou de modifier un écran du site, lire et appliquer **CHARTE-ECRANS.md**.

L'essentiel :

- un seul retour `←` par écran, jamais « Retour » + « Fermer » ;
- les fenêtres se ferment par le `×` rond ;
- chaque écran a un titre ;
- « Supprimer » est loin de l'action principale et demande toujours confirmation ;
- vérifier l'écran sur téléphone (390 px) ;
- pas de nouvelle variante de bouton, pas de style en dur sur les boutons.

Règles de travail :

- `git fetch` avant tout commit : deux agents travaillent sur ce dépôt ;
- suppressions en base : toujours logiques (`deleted = true`, `updated_at = now()`), jamais physiques ;
- ne rien écraser : relire le fichier juste avant de le modifier.
