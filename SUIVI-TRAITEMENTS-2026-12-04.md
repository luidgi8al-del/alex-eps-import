# Suivi de classe : séries consécutives et traitements

Le motif Règles reste exclu des alertes d'oubli et de comportement. À l'enregistrement, les dates calendaires effectivement renseignées pour cette élève sont examinées autour de la date demandée. Une série de plus de dix jours consécutifs est refusée avec un avertissement, sans écriture. Le contrôle fonctionne aussi pour une saisie à une date antérieure qui relierait deux séries. Aucun jour entre deux séances n'est supposé renseigné.

Pour les autres motifs, deux séances consécutives dans les dates du suivi, avec le même motif pour le même élève, produisent une alerte à traiter. Une séance intermédiaire sans ce motif interrompt la série ; deux lignes du même jour ne comptent pas comme deux séances. Une alerte déjà déclenchée reste à traiter même si les séances suivantes sont sans incident.

Le bouton Traiter propose une action menée facultative et Marquer comme traité. Le traitement ne supprime et ne réécrit aucune observation : il crée une trace datée qui référence les observations du même élève et du même motif. Seules ces observations sont exclues du nouveau compteur. Deux nouvelles séances consécutives peuvent donc déclencher une nouvelle alerte. Les autres élèves et motifs ne sont pas remis à zéro. Annuler ou échouer à enregistrer un traitement ne fait pas disparaître l'alerte.

Le tableau conserve les motifs et indique Traité sur les anciennes cases concernées. Une rubrique Historique des traitements conserve la date et l'action menée. Le dossier élève utilise le même état À traiter / Traité.

Les traitements utilisent la table privée class_notes, déjà synchronisée, avec le préfixe existant __EPS_SUIVI_CLASSE__ et un contenu version 2, type traitement, motifs vide. Le décodeur distingue ces traces des observations ; le bloc-notes ne les affiche pas comme des notes libres. Les observations restent en version 1. Aucune migration SQL ni modification des données historiques n'est nécessaire pour le site/PWA. La synchronisation et le stockage hors connexion réutilisent le parcours existant des notes de classe.

Validation : règles unitaires (séances consécutives, interruption, doublon du même jour, indépendance élève/motif, historique, dix/onze jours et liaison à une date antérieure) ; parcours navigateur sur 1280, 390 et 320 pixels (annulation, échec/réessai, conservation, rechargement, remise à zéro, nouvelle alerte, refus du onzième jour). Le contrôle historique du suivi et la saisie des motifs sur ordinateur/mobile restent passants. Aucun dossier réel n'a été modifié pendant les tests.
