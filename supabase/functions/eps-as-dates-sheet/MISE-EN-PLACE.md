# Sorties AS ↔ Google Sheet de l'administration

Le Sheet montre à l'administration les dates AS de l'établissement, **en lecture seule**.
Il se réécrit tout seul toutes les 15 minutes à partir de la base ; rien de ce qui y est tapé ne
remonte. Une sortie se crée et se corrige toujours depuis l'application ou le site.

## Ce qui circule

Date, intitulé, activité, lieu, déplacement, lieu et heure de départ, heure de retour,
transport, accompagnateurs, professeur organisateur, besoins demandés à l'établissement,
**nombre** d'élèves et état de la fiche (« Complète » / « À compléter »).

**Aucun nom d'élève** : la liste des participants est envoyée à part.

## Mise en place, une seule fois

### 1. Le secret

Inventez un mot de passe long (30 caractères au hasard), **différent** de celui des dispenses.
Il n'ouvre que cette porte, et cette porte ne sait que lire les sorties AS.

### 2. Côté Supabase

1. Déployer la fonction (PowerShell, depuis le dossier AlexEpsOutilsWeb) :

   ```powershell
   npx supabase functions deploy eps-as-dates-sheet --project-ref griahowpsuxbmdywiktj --no-verify-jwt
   ```

   Vérifier que le projet annoncé est bien EPSLVH, puis répondre Yes. **Verify JWT doit
   rester désactivé** sur cette fonction : le Sheet ne se connecte pas comme un utilisateur.

2. **Edge Functions > Secrets**, ajouter :

   | Secret | Valeur |
   |---|---|
   | `EPS_AS_SHEET_SECRET` | le mot de passe inventé à l'étape 1 |

   `EPS_SHEET_USER_ID`, déjà posé pour les dispenses, sert à désigner l'établissement : rien à
   refaire. Les sorties de **tous les professeurs** de l'établissement apparaissent.

### 3. Côté Google Sheet

1. Créer un Sheet « Sorties AS » dans votre Drive.
2. **Extensions > Apps Script**, remplacer tout le contenu par `google-apps-script.gs`, Enregistrer.
3. **Paramètres du projet > Propriétés du script**, ajouter :

   | Propriété | Valeur |
   |---|---|
   | `URL_PASSERELLE` | `https://griahowpsuxbmdywiktj.supabase.co/functions/v1/eps-as-dates-sheet` |
   | `SECRET` | le même mot de passe qu'à l'étape 1 |

4. Dans l'éditeur, choisir la fonction `installerDeclencheurs` et cliquer **Exécuter**
   (Google demande alors d'autoriser le script : c'est votre propre script). Les onglets
   « À venir » et « Passées » apparaissent ; l'onglet vide « Feuille 1 » peut être supprimé.
5. En cas de doute, exécuter `verifier` : le journal dit ce qui va et ce qui manque.
6. **Partager** le Sheet avec l'administration en **Lecteur** (pas Éditeur) : un lecteur ne
   peut ni modifier le tableau ni ouvrir le script, donc ne voit jamais le secret.

## Au quotidien

- Le tableau se met à jour toutes les 15 minutes.
- Menu **Sorties AS > Actualiser maintenant** pour le faire tout de suite (réservé aux éditeurs).
- Une sortie supprimée dans l’application ou le site reste dans le tableau, rayée et grisée, avec « Supprimée le … » dans la colonne Fiche.

## Arrêter le partage

Retirer l'administration du partage du Sheet suffit. Pour couper aussi la passerelle, supprimer
le secret `EPS_AS_SHEET_SECRET` : la fonction refuse alors toute demande.
