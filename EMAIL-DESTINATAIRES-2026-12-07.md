# Sélection des destinataires E-mails — 7 décembre 2026

Site et PWA, dans E-mails → Écrire un e-mail AS → raison → destinataires.

- Les choix Élèves, Parents et Élèves et parents ouvrent la même sélection explicite. Aucun élève n'est coché à l'ouverture.
- Catégories BF/BG/MF/MG/CF/CG/JF/JG ; seniors si présents dans les données ; catégorie ou sexe absent accessible sous « Non renseignée ».
- Plusieurs catégories et créneaux actifs peuvent être cochés. Les catégories se combinent par OU, les créneaux par OU, les deux groupes par ET. Aucun filtre coché signifie tous les licenciés du répertoire chargé.
- Les créneaux utilisent les inscriptions effectives, sans les inscriptions supprimées ni les créneaux inactifs/supprimés. Les vœux ne sont pas assimilés à des inscriptions.
- Recherche insensible aux accents sur nom, prénom ou classe, dans les filtres choisis.
- Cocher/décocher tous ne touche que les élèves affichés. La sélection hors filtre reste conservée, comptée et visible dans les boutons de retrait individuel. Tout décocher vide la sélection complète.
- Un élève n'est présent qu'une fois même avec plusieurs inscriptions. Changer d'audience conserve les élèves choisis mais recalcule les adresses destinataires.
- Le transport utilise `recipientFilter: manual`, les identifiants sélectionnés et l'audience réelle (élève, parent ou les deux). La fonction existante revalide les licenciés et leurs adresses côté serveur. Aucun déploiement SQL ou fonction nécessaire.
- Les raisons imposant des destinataires automatiques (certificat, paiement, hébergement) et les nouvelles inscriptions depuis une date gardent leurs règles existantes. Les filtres de présentation ne modifient jamais implicitement une campagne déjà sélectionnée.
- Les boutons d'envoi et la liste de reprise utilisent toute la sélection, y compris les élèves non affichés par le filtre courant. Modifier les élèves sélectionnés invalide les brouillons Gmail préparés, conformément au comportement existant.

## Vérifications

`tests/email-recipient-selection.browser.cjs` : 1280, 390 et 320 pixels ; combinaison de deux catégories/deux créneaux, élève multi-inscrit, inscription supprimée, créneau inactif, recherche accentuée, sélection hors filtre, case globale partielle, zéro résultat, conservation en changeant d'audience/raison, destinataires automatiques conservés, absence de débordement horizontal et cases tactiles visibles. Requêtes simulées pour les trois audiences : identifiants exacts et sans doublon. Aucun mail réel envoyé.

Régressions : email-hub.browser, as-slot-email, gmail-drafts, email-history, as-absence-email-confirmation, offline-reopen.browser. Le dernier teste le vrai service worker, la préparation des ressources publiques et la réouverture sans réseau. L'envoi d'e-mails nécessite toujours une connexion.

Version PWA : `eps-lvh-pwa-2026-12-07-email-recipients-135`. Actualiser le site/PWA après publication pour charger les nouveaux fichiers.

L'APK Android native n'est pas modifiée par cette livraison.
