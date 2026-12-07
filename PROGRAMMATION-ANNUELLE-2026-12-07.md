# Programmation annuelle reliée au Planning

La programmation annuelle du site et de la PWA est désormais une vue de lecture des `class_schedule_slots` et `period_activities` déjà utilisés par le Planning. Le formulaire indépendant d'ajout de périodes et sa copie vers une autre classe sont supprimés de cette vue ; aucune donnée enregistrée n'est supprimée ni migrée.

## Fonctionnement

- Toutes les classes personnelles sont affichées initialement, avec un filtre de classe facultatif.
- P1 à P3, P4 ou P5 selon les réglages du niveau. Aucun P4 n'est inventé pour une Terminale à trois périodes.
- Chaque période affiche les activités réelles de chacun des créneaux de la classe, avec jour, heure et installation si renseignée. Une activité absente est indiquée comme restant à renseigner dans le Planning ; aucun nombre de séances n'est inventé.
- Le bouton « Modifier dans le Planning » renvoie au planning personnel, toutes périodes. La vue annuelle recharge ses sources à l'ouverture et lors du rafraîchissement normal après synchronisation.
- « Programmation EPS » lit les mêmes sources partagées que le Planning global EPS. Les groupes sont séparés par compte et classe, même si deux enseignants utilisent le même libellé. Pour les collègues dont les réglages de périodes ne sont pas accessibles, seules les périodes effectivement renseignées sont affichées.
- Les créneaux supprimés et ceux liés aux classes personnelles supprimées sont exclus. Les activités supprimées sont exclues. Les activités hors du découpage actuel ne sont pas effacées : un avertissement les signale.
- Les anciennes lignes `annual_plan_blocks` restent consultables en lecture seule dans « Anciennes saisies manuelles ». Un échec de lecture de ces archives n'empêche pas d'afficher le Planning. Aucune écriture dans cette table n'est faite par la nouvelle vue.
- Une erreur de chargement affiche un message et Réessayer, sans présenter l'ancien planning comme une lecture réussie. Les réponses tardives sont ignorées après changement de vue, de compte ou de rubrique.
- Lecture dans la copie locale existante lorsque le mode hors connexion est actif. Les conditions habituelles de préparation et de synchronisation de cette copie continuent de s'appliquer.

## Validation

`tests/annual-planning.browser.cjs` passe à 1280, 390 et 320 pixels : activités issues du Planning, trois/quatre périodes, plusieurs créneaux, exclusion des suppressions et orphelins, filtre par classe, mise à jour après modification, navigation vers le Planning, séparation des enseignants, archives conservées, lecture locale sans réseau, erreur et reprise, aucune écriture. Données de test uniquement.

`tests/offline-reopen.browser.cjs` passe avec le vrai service worker : préparation de toutes les ressources, fermeture/réouverture et rechargement sans réseau, persistance locale, retour réseau.

Nouveaux fichiers : `annual-planning.js`, `styles/annual-planning.css`. Version PWA `eps-lvh-pwa-2026-12-07-annual-planning-137` ; manifeste régénéré avec 300 ressources publiques. Aucun SQL à appliquer. L'APK native n'est pas modifiée dans cette livraison.
