# Confirmation de l'appel avant les e-mails d'absence

L'enregistrement d'un appel conserve les présences localement puis programme leur synchronisation. La demande d'envoi des e-mails pouvait atteindre le serveur avant la correction absent → présent. Le service d'envoi relit les présences, mais voyait alors encore l'ancienne absence.

Le bouton d'envoi attend désormais la synchronisation et vérifie directement sur le serveur que la séance existe et que toutes ses présences actives correspondent exactement à la copie locale capturée. Une seconde synchronisation suit la première pour couvrir une synchronisation déjà engagée avant la dernière correction. Le résultat de synchronisation seul ne vaut pas confirmation : une relecture serveur est obligatoire.

La vérification couvre aussi les messages en attente rattachés à une ancienne ligne d'appel, les doublons d'élève, le changement de compte et une modification locale pendant le contrôle. En cas d'écart, de lecture impossible ou d'absence de réseau, aucun appel au service d'envoi n'est effectué. Les présences enregistrées localement sont conservées et le bouton permet de réessayer. Les deux accès, juste après enregistrement et depuis l'historique, utilisent ce contrôle commun.

Aucune migration SQL ou modification du service d'envoi n'est nécessaire pour cette correction site/PWA. Le contrôle déjà présent côté serveur qui annule les messages des élèves présents est conservé. Aucun e-mail réel n'a été envoyé pendant les tests.

Validation : première saisie absente puis correction présente avec synchronisation retardée, blocage sur copie serveur ancienne, absence de réseau, erreur de lecture, ancienne ligne dans la file, doublon, changement de compte, nouvelle modification, réessai et double clic. Les tests existants de confirmation d'appel et d'affichage mobile restent passants.
