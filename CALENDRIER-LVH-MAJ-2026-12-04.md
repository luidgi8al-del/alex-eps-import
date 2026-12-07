# Complément du calendrier établissement du 4 décembre 2026

Source : `MAJ04122026CalendrierANNEE_LVH_2026-2027.pdf`, une page A3, document créé le 4 décembre 2026. Page entière rendue et inspectée ; texte extrait pour recouper les intitulés.

## Périmètre

Le site et la PWA complètent le calendrier à l'affichage avec 99 événements de référence du document. Ce nombre désigne le référentiel complet, pas le nombre ajouté à un compte réel : chaque chargement élimine ce qui est déjà enregistré et reconnu. Aucune modification/suppression/écriture de dates existantes, aucune migration SQL et aucun accès aux données réelles du compte ont été effectués. Les nouvelles dates de référence ne sont pas des lignes Supabase ; elles sont distribuées avec la version du site/PWA et consultables en lecture seule.

- Conseils, rencontres, orientation, examens blancs, stages, spectacles et événements sont repris avec leurs dates ou plages du document.
- Les vacances et jours fériés déjà codés restent en place ; le second jour mentionné pour Moharrem, le 7 juin, est ajouté avec « à confirmer ».
- Les CCF EPS du PDF ne sont pas importés et ne remplacent jamais les dates BAC existantes, qu'elles soient saisies ou calculées depuis les périodes Terminale.
- Les sorties AS enregistrées restent telles quelles. Le Cross LVH et le stage escalade du PDF complètent la catégorie AS lorsqu'ils ne sont pas déjà reconnus.
- Le stage 2GT est présenté comme une fenêtre possible du 7 juin au 3 juillet, pour une à deux semaines à préciser, et non comme un stage certain couvrant tout cet intervalle.
- Les identifiants stables de l'ancien import empêchent de créer une seconde ligne lorsque l'utilisateur a modifié une date ou son intitulé. Une même plage déjà couverte par plusieurs dates séparées de même intitulé n'est pas dupliquée. Les lignes originales restent prioritaires et ne sont jamais réécrites.
- La détection des doublons compare les identifiants connus ou les intitulés normalisés et la couverture des dates. Un événement saisi sous un autre intitulé non reconnu peut nécessiter une vérification humaine ; aucun rapprochement approximatif ne déplace de date.

## Interface

Dans « Rappel des dates importantes », les catégories EPS, AS et Examen sont conservées, et une catégorie Établissement rassemble les autres dates et événements institutionnels. Les ajouts sont aussi visibles dans la grille annuelle et les catégories habituelles du calendrier. Un clic sur une référence du PDF permet de la consulter ou d'ajouter un autre événement le même jour. Les événements existants restent modifiables comme auparavant.

## Vérification

- `calendar-lvh-update.test.cjs` : dates, identifiants, validité des plages, absence d'import CCF, ajouts sans mutation, priorité des lignes existantes, dédoublonnage et idempotence.
- `calendar-lvh-update.browser.cjs` : ordinateur 1280 px, téléphones 390/320 px, ajout à la grille et aux rappels, conservation AS/BAC/CCF, source en lecture seule, aucune écriture serveur.
- `calendar-tabs.browser.cjs`, `calendar-multiple-events.browser.cjs` : navigation et coexistence des événements conservées.
- `offline-reopen.browser.cjs` : vraie préparation PWA, ressources du complément disponibles après réouverture sans réseau.

Version PWA : `eps-lvh-pwa-2026-12-07-calendar-lvh-140` ; 303 ressources publiques. L'APK Android native n'est pas reconstruite dans cette livraison.
