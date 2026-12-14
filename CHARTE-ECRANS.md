# Charte des écrans du site EPS

Écrite après l'audit du 12/12/2026. Elle s'applique à **tout nouvel écran** et à **tout écran
qu'on retouche**. Le modèle de référence est le tableau de bord de classe (`classe-ecrans.js`,
`styles/classe-ecrans.css`).

## 1. Revenir en arrière

- Un écran ouvert depuis un autre écran a **un seul** bouton retour : la flèche `←` en haut à
  gauche. Dans la classe, on utilise `ecBandeau(titre, { sous })`, qui la fournit.
- Jamais « Retour » + « Fermer » sur le même écran : les deux font la même chose et l'un des
  deux finit par mener ailleurs (page blanche du 12/12/2026).
- Le retour ramène **toujours** à l'écran d'où l'on vient, jamais à une page vide.

## 2. Fermer une fenêtre

- Une fenêtre posée par-dessus la page se ferme par le `×` rond en haut à droite
  (`.ui-modal-close`).
- Un formulaire en cours a, en bas, « Annuler » à gauche et l'action (« Enregistrer »,
  « Envoyer »…) à droite.
- Pas de bouton « Fermer » en texte en plus du `×`.

## 3. Titre

- Chaque écran a un titre qui dit où l'on est : « 2nde1 · Suivi de classe », « Créneaux AS ».
- Pas de grand bandeau coloré propre à un seul onglet.

## 4. Sous-onglets

- Un seul style : les pastilles `.subtabbtn`.
- Pas plus de deux niveaux de pastilles empilés.

## 5. Boutons dangereux

- « Supprimer », « Retirer », « Vider » : jamais collés à « Ouvrir » ou à l'action principale.
  Ils vont dans le pied de la carte ou dans un menu « Actions ».
- Toujours une confirmation qui nomme ce qui va disparaître.
- Un bouton qui ne peut rien faire (sélection vide) est masqué plutôt qu'affiché grisé en rouge.

## 6. Téléphone d'abord

- Vérifier chaque écran à 390 px de large : pas de texte d'un mot par ligne, pas de double barre
  de défilement, pas de zone qui défile à l'intérieur d'une zone qui défile, sauf choix
  explicite et commenté.
- Un écran qui charge affiche « Chargement… » au lieu de rester vide.

## 7. Style

- Pas de `style="..."` en dur sur les boutons : une classe CSS.
- Pas de nouvelle variante de bouton : `bouton principal` (sans classe), `.secondary`, `.danger`.
- Les corrections ponctuelles d'agencement vont dans `styles/audit-ecrans.css`, commentées.
