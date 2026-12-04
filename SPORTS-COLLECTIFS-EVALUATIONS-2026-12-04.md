# Évaluations Volley-ball et Basket-ball

Deux outils sont accessibles dans Outils → Sports collectifs, ainsi que dans les favoris du catalogue :

- Volley-ball : Service /5, Passe /5, Collectif /10.
- Basket-ball : Dribble /5, Passe /5, Shoot /5, Collectif /5.

Ils réutilisent le contexte de classe compact dans l'en-tête, les groupes communs (création, modification, répartition, bibliothèque) et le démarrage avec ou sans groupe. Les notes restent attachées aux identifiants partagés des élèves. Modifier les groupes ne modifie pas les notes.

Un appui prolongé sur l'en-tête d'un critère ouvre son nom et son barème. Entrée ou clic droit sur ordinateur permettent également de l'ouvrir. Le bouton Ajouter une colonne crée un critère supplémentaire avec un identifiant stable. Renommer un critère ou changer son barème conserve les notes ; réduire le barème sous une note déjà saisie est refusé. Les barèmes doivent être positifs et les notes comprises entre zéro et le maximum du critère.

Le total utilise le barème réel. Lorsque ce barème diffère de 20, la colonne suivante affiche la conversion total / barème × 20, arrondie à deux décimales. Une note zéro est conservée. Une grille incomplète reste À compléter ; un nouveau critère non renseigné ne vaut pas automatiquement zéro.

Les outils réutilisent les actions de sauvegarde, reprise, export PDF/Word/Excel, PRONOTE et suppression communes. Les exports comportent les critères personnalisés, le total natif et la conversion lorsqu'elle est nécessaire ; PRONOTE reçoit la note sur 20. Aucun envoi réel vers PRONOTE n'a été effectué pendant les tests.

Les travaux sont conservés dans eps_saved_tool_works, types volley-evaluation et basket-evaluation. Le contenu version 1 comprend le sport, les critères et leurs identifiants, les notes, les groupes et leurs affectations. Les grilles d'une classe apparaissent dans Classe → Évaluations / Tests et peuvent être rouvertes, modifiées et réenregistrées avec le même identifiant. Elles restent accessibles via Retrouver et Reprendre mon travail. Aucun nouveau SQL requis pour le site/PWA ; cette livraison ne reconstruit pas l'APK native.

Validation : calculs, conversion, notes nulles et incomplètes, refus des valeurs invalides, renommage/repondération sans perte et critère supplémentaire. Tests navigateur sur ordinateur, 390 et 320 pixels : catalogue, classe dans l'en-tête, groupes et modification de composition, appui prolongé, modification de barème, colonne ajoutée, export, sauvegarde et reprise depuis la classe, mise à jour du même travail, basket et refus d'enregistrement invalide. Test PWA réel avec serveur simulé : préparation, rechargement sans réseau, sauvegarde des deux sports, second rechargement, conservation des critères/notes/groupes, puis synchronisation différée avec identifiants inchangés. Les tests existants du format de travaux partagés restent passants.
