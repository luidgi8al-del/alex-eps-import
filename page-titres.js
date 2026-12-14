/**
 * Titre de page commun (audit des ecrans du 12/12/2026, voir CHARTE-ECRANS.md).
 *
 * Planning, Licencies AS et Creneaux AS n'avaient aucun titre : on ne savait ou l'on etait que
 * par la pastille surlignee. Le titre se place juste sous la barre de sous-onglets donnee, et
 * disparait (texte vide) pour les ecrans qui portent deja le leur (Appel AS, Programmation...).
 */
function afficherTitrePage(idBarre, texte) {
  const barre = document.getElementById(idBarre);
  if (!barre) return;
  let titre = barre.nextElementSibling;
  if (!titre || !titre.classList.contains("page-titre")) {
    titre = document.createElement("h2");
    titre.className = "page-titre";
    barre.after(titre);
  }
  titre.textContent = texte || "";
  titre.hidden = !texte;
}
globalThis.afficherTitrePage = afficherTitrePage;
