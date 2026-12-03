# Évaluations de la classe : toutes les périodes

L'écran Évaluations / Tests affichait le cycle suivi et les tests de la période courante du tableau de bord. Un passage automatique de P1 à P2 masquait donc les anciens travaux sans les supprimer.

L'écran dispose maintenant d'un filtre indépendant, ouvert sur « Toutes les périodes » pour chaque classe. Les boutons P1…Pn suivent `planningPeriodCount` et respectent donc les classes configurées avec trois périodes. Les filtres de type et de statut restent combinables avec ce choix. Les fiches indiquent leur période et gardent leurs identifiants d'origine.

Les tests utilisent leur période enregistrée. Les grilles utilisent la période explicite du cycle lorsqu'elle existe, sinon le lien avec les activités programmées, puis les dates de période pour départager ou compléter ce lien. Une grille sans correspondance reste visible dans « Toutes les périodes » avec la mention « Période non renseignée ». Les résultats par équipes suivent également le filtre et conservent leur période à la réouverture.

Le tableau de bord et son suivi du cours courant ne sont pas modifiés par un changement de filtre. Une création depuis P1/P2/etc. utilise la période choisie ; depuis Toutes les périodes, elle utilise la période courante. Aucune migration SQL, déplacement, suppression ou réécriture des notes existantes.

Validation avec données fictives sur 1280, 390 et 320 pixels : visibilité des grilles, tests et équipes P1 depuis une période courante P2, filtres 3/4 périodes et par type, conservation de la période à l'ouverture d'un ancien test, travaux sans période, changement de classe et création dans la période choisie, sans écriture de données pendant la consultation. Les tests des statuts et dates restent passants.
