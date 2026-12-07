# Formulaire administratif de sortie ASLVH

## Parcours site et PWA

ASLVH → Dates AS → fiche d'une date → Formulaire pour l'administration.

Les informations de la date actuellement saisies (y compris non encore enregistrées) alimentent le formulaire. Les champs complémentaires sont le responsable, son téléphone, le contact sur place, les objectifs, les dépenses et « Bus nécessaire ». La case Bus active le déplacement si nécessaire. Les compléments sont conservés dans `details.administration` du commentaire de la date quand l'utilisateur clique sur « Enregistrer la fiche », avec les informations et identifiants de participants existants. Aucune nouvelle table ni migration SQL.

Le bouton « Créer le formulaire pour l'administration » ouvre une fenêtre au-dessus de la fiche, avec récapitulatif, téléchargement DOCX et PDF, puis envoi Gmail professionnel. Le document reprend le modèle fourni : logos, format A4, libellés, tableaux et validation de l'administration conservés. La liste nom/prénom/classe des participants est ajoutée en annexe. La zone « Sortie validée » et sa date restent vierges. Aucun horaire, personne, téléphone ou destination du document d'exemple n'est réutilisé comme valeur par défaut.

Le DOCX est une copie du modèle public nettoyé, dont seuls les dix emplacements prévus et l'annexe sont remplis dans le navigateur. Le PDF utilise le fond vierge du même modèle, puis ajoute le texte et les annexes. Les longs textes qui dépassent une case PDF sont conservés intégralement en annexe. Le DOCX laisse les cellules et les pages s'étendre naturellement. Les caractères non représentables par la police PDF standard provoquent une erreur explicite proposant le Word, sans remplacement silencieux des noms.

Les téléchargements restent disponibles sans réseau après préparation de la PWA. L'envoi nécessite Internet. Les documents remplis sont générés localement et ne sont pas publiés avec le site. Le dépôt contient uniquement des modèles nettoyés et des tests fictifs ; le fichier source fourni reste inchangé.

## Destinataires et envoi

- Automatiques : `prov-adjoint@citescolairehugorenoir.org`, `principal-adjoint@citescolairehugorenoir.org`.
- Si Bus nécessaire : `sec-intendance@citescolairehugorenoir.org`.
- Adresses supplémentaires possibles, validation et suppression des doublons avant génération du champ To.
- Objet et message modifiables ; pièce jointe PDF par défaut ou DOCX au choix, formulaire et élèves dans le même fichier.
- Connexion Google professionnelle existante (`gmail.compose`), adresse réelle issue du profil Gmail affichée, validation explicite du compte, du document et des destinataires.
- Compte Gmail contrôlé avant création du brouillon et avant envoi. Un changement de compte invalide la vérification ; aucun basculement silencieux d'expéditeur. Jeton uniquement en mémoire, conformément au module existant.
- Envoi volontaire par le bouton final ; aucun message envoyé pendant le développement. En cas de réponse perdue après lancement de l'envoi, l'interface ne relance pas automatiquement et demande de vérifier les messages envoyés dans Gmail. Les envois existants via Gmail gardent leurs signatures de fonction compatibles.
- Avant envoi, les informations obligatoires signalées « à compléter » et les participants doivent être renseignés. Les téléchargements de brouillon restent permis. Les signatures/validations ne sont jamais inventées.

## Vérifications

- `as-administration.test.cjs` : destinataires automatiques, bus, ajouts, doublons, adresses invalides et injection d'en-têtes ; dates et participants manquants ; garde d'expéditeur et vrai MIME avec pièce jointe, requêtes simulées.
- `as-administration.browser.cjs` : 1280/390/320 px, valeurs actuelles de la fiche, persistance des compléments avec la date, bus/déplacement/intendance, téléchargement des deux formats, envoi simulé avec PDF et DOCX, changement de compte, absence de double envoi et réponse réseau incertaine.
- Documents fictifs ouverts dans Word puis exportés et rendus pour inspection de chaque page. Exemple normal : DOCX deux pages, PDF deux pages. Groupe de 70 élèves et objectifs longs : quatre pages Word, cinq pages PDF, totalité des élèves et objectifs contrôlée, toutes les pages inspectées.
- `offline-reopen.browser.cjs` : vrai service worker, fermeture/réouverture sans réseau, puis génération effective des deux documents depuis les modèles en cache.
- Régressions : as-dates-sync, as-slot-email, gmail-drafts.

JSZip 3.10.1 et pdf-lib 1.17.1 sont fournis localement avec leurs licences, sans CDN requis pour les exports. Version PWA `eps-lvh-pwa-2026-12-07-as-administration-141`, 313 ressources publiques.

Cette livraison concerne le site et la PWA. L'APK Android native n'est pas reconstruite. L'envoi réel depuis le compte professionnel du professeur reste à vérifier lors de sa première utilisation ; les essais ont employé uniquement des données et réponses Gmail fictives.
