/* ASLVH · import du répertoire des élèves.
 * Découpé de aslvh.js le 01/01/2027 sans changer le code : même portée globale,
 * chargé juste après aslvh.js (index.html). Les tests lisent l'ensemble via tests/aslvh-source.cjs. */

// ---- Import du repertoire : ce qu'on compte faire, avant de le faire ----
//
// Trois decisions restent au professeur, et aucune n'est prise a sa place : arbitrer une valeur
// qui differe, dire qui est qui quand deux homonymes se ressemblent, et valider l'ensemble.
// Tant qu'il n'a pas valide, rien n'est envoye.

let importEnCours = null;
let choixDivergences = {};   // "indexReconnu|champ" -> "nouvelle"
let choixAmbigus = {};       // "indexAmbigu" -> id d'un eleve existant, ou "nouveau"
let choixAffectations = {};  // index reconnu -> conserver, deplacer, retirer ou ajouter

function divisionVersClasse(division) {
  const brut = ImportEleves.texteNormalise(division).replace(/\s+/g, "");
  const morceaux = brut.match(/^(6|5|4|3|2|1|t)(?:e|eme|nde|ere|le)?[.\-_]?(\d{1,2})$/i);
  if (!morceaux) return null;
  const grades = { "6": "SIXIEME", "5": "CINQUIEME", "4": "QUATRIEME", "3": "TROISIEME",
    "2": "SECONDE", "1": "PREMIERE", t: "TERMINALE" };
  return { grade: grades[morceaux[1].toLowerCase()], numero: Number(morceaux[2]) };
}

function memeEleveDeClasse(repertoire, eleve) {
  return ImportEleves.texteNormalise(repertoire.last_name) === ImportEleves.texteNormalise(eleve.last_name)
    && ImportEleves.texteNormalise(repertoire.first_name) === ImportEleves.texteNormalise(eleve.first_name)
    && (ImportEleves.estVide(repertoire.birth_date_epoch_millis)
      || ImportEleves.estVide(eleve.birth_date_epoch_millis)
      || ImportEleves.memeValeur("birth_date_epoch_millis", repertoire.birth_date_epoch_millis,
        eleve.birth_date_epoch_millis));
}

/** Prepare les propositions, sans changer la moindre affectation. */
async function analyserChangementsDeDivision(rapport) {
  const changements = rapport.reconnus.map((reconnu, index) => ({ reconnu, index,
    divergence: reconnu.divergences.find(d => d.champ === "division") })).filter(x => x.divergence);
  if (!changements.length) return [];
  try {
    const [classesRes, elevesRes] = await Promise.all([
      apiFetchAll(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=id,name,grade,class_number`),
      apiFetchAll(`${SUPABASE_URL}/rest/v1/students?deleted=eq.false&select=*`)
    ]);
    if (!classesRes.ok || !elevesRes.ok) return [];
    const classes = classesRes.rows;
    return changements.map(({ reconnu, index, divergence }) => {
      const correspondance = divisionVersClasse(divergence.nouvelle);
      const destinations = correspondance ? classes.filter(c =>
        baseSchoolLevel(c.grade) === correspondance.grade && Number(c.class_number) === correspondance.numero) : [];
      const fiches = elevesRes.rows.filter(e => memeEleveDeClasse(reconnu.existant, e));
      const classeParId = new Map(classes.map(c => [c.id, c]));
      return { index, eleve: reconnu.existant, ancienne: divergence.ancienne, nouvelle: divergence.nouvelle,
        fiches, classesActuelles: [...new Set(fiches.map(e => classeParId.get(e.class_id)?.name).filter(Boolean))],
        destination: destinations.length === 1 ? destinations[0] : null,
        destinationAmbigue: destinations.length > 1 };
    }).filter(a => a.fiches.length || a.destination);
  } catch { return []; }
}

function valeurLisible(champ, valeur) {
  if (valeur === null || valeur === undefined || valeur === "") return "(vide)";
  // Heure locale, comme partout ailleurs dans le repertoire : forcer UTC affichait la veille.
  if (champ === "birth_date_epoch_millis") return formatFrDate(valeur) || String(valeur);
  return String(valeur);
}

function nomComplet(e) {
  return `${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim();
}

function renderRapportImport() {
  // Le repertoire s'affiche dans deux conteneurs selon l'onglet : "Liste eleve" sous Classe, et
  // "Licencies AS" sous ASLVH. Le recapitulatif doit prendre la place de celui qui est visible,
  // sinon il s'ecrit dans un element masque et le professeur ne voit rien se passer.
  const wrap = document.getElementById(unssCibleRendu) || document.getElementById("unssList");
  const r = importEnCours;
  if (!r) return;
  const chiffres = r.resume;

  let html = `<div class="card">
    <div class="top"><h2 style="margin:0">Import : ce qui va être fait</h2>
      <button class="secondary" id="importAnnuler" style="margin-top:0">Annuler</button></div>
    <ul class="tight" style="margin:10px 0 0; padding-left:18px">
      <li><strong>${chiffres.reconnus}</strong> élève(s) reconnu(s)</li>
      <li><strong>${chiffres.completes}</strong> fiche(s) completee(s)</li>
      <li><strong>${chiffres.divergences}</strong> divergence(s) à vérifier</li>
      <li><strong>${chiffres.nouveaux}</strong> nouvel(s) élève(s)</li>
      <li><strong>${chiffres.ambigus}</strong> cas ambigu(s) à trancher</li>
      <li><strong>0</strong> doublon créé</li>
    </ul>
    <div class="muted" style="margin-top:8px">${r.absentsDuFichier.length} élève(s) du répertoire
      ne figurent pas dans ce fichier : ils ne sont pas touches.</div>`;

  if (r.contexte.ignorees || r.contexte.entetesRepetees) {
    html += `<div class="muted" style="margin-top:6px">${r.contexte.ignorees} ligne(s) sans nom ni
      prénom et ${r.contexte.entetesRepetees} ligne(s) d'en-tête ignorées dans le fichier.</div>`;
  }
  html += `</div>`;

  // --- Les divergences : une valeur des deux cotes, mais pas la meme ---
  const avecDesaccord = r.reconnus
    .map((reconnu, index) => ({ reconnu, index }))
    .filter(x => x.reconnu.divergences.length > 0);
  if (avecDesaccord.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Divergences</h3>
      <div class="muted">Sans choix de votre part, l'ancienne valeur est conservée.</div>`;
    avecDesaccord.forEach(({ reconnu, index }) => {
      html += `<div class="card" style="margin-top:8px"><strong>${planningText(nomComplet(reconnu.existant))}</strong>`;
      reconnu.divergences.forEach(d => {
        const cle = `${index}|${d.champ}`;
        html += `<div style="margin-top:6px">
          <div class="muted" style="font-size:12px">${planningText(ImportEleves.LIBELLES[d.champ] || d.champ)}</div>
          <label style="margin-right:14px"><input type="radio" name="div-${cle}" value="ancienne"
            data-divergence="${cle}" ${choixDivergences[cle] === "nouvelle" ? "" : "checked"}>
            ${planningText(valeurLisible(d.champ, d.ancienne))} <span class="muted">(actuelle)</span></label>
          <label><input type="radio" name="div-${cle}" value="nouvelle"
            data-divergence="${cle}" ${choixDivergences[cle] === "nouvelle" ? "checked" : ""}>
            ${planningText(valeurLisible(d.champ, d.nouvelle))} <span class="muted">(fichier)</span></label>
        </div>`;
      });
      html += `</div>`;
    });
    html += `</div>`;
  }

  if (r.affectations?.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Affectation dans vos classes EPS</h3>
      <div class="muted">Ces actions ne seront appliquées que si vous retenez la nouvelle division du fichier.</div>`;
    r.affectations.forEach(a => {
      const choix = choixAffectations[a.index] || "conserver";
      const actuelle = a.classesActuelles.length ? a.classesActuelles.join(", ") : "aucune classe EPS";
      html += `<div class="card" style="margin-top:8px">
        <strong>${planningText(nomComplet(a.eleve))}</strong>
        <div class="muted">Division ${planningText(a.ancienne || "inconnue")} → ${planningText(a.nouvelle)} · Classe actuelle : ${planningText(actuelle)}</div>
        <label style="display:block;margin-top:7px"><input type="radio" name="aff-${a.index}" value="conserver" data-affectation="${a.index}" ${choix === "conserver" ? "checked" : ""}> Conserver l’affectation actuelle</label>`;
      if (a.fiches.length === 1 && a.destination && a.fiches[0].class_id !== a.destination.id) {
        html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="deplacer" data-affectation="${a.index}" ${choix === "deplacer" ? "checked" : ""}> Déplacer vers ${planningText(a.destination.name)}</label>`;
      } else if (!a.fiches.length && a.destination) {
        html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="ajouter" data-affectation="${a.index}" ${choix === "ajouter" ? "checked" : ""}> Ajouter à ${planningText(a.destination.name)}</label>`;
      }
      if (a.fiches.length) html += `<label style="display:block"><input type="radio" name="aff-${a.index}" value="retirer" data-affectation="${a.index}" ${choix === "retirer" ? "checked" : ""}> Retirer de ${planningText(actuelle)}</label>`;
      if (!a.destination && !a.destinationAmbigue) html += `<div class="muted" style="margin-top:6px">Aucune classe EPS ${planningText(a.nouvelle)} n’existe actuellement.</div>`;
      if (a.destinationAmbigue) html += `<div class="error" style="margin-top:6px">Plusieurs classes correspondent à ${planningText(a.nouvelle)} : affectation conservée.</div>`;
      html += `</div>`;
    });
    html += `</div>`;
  }

  // --- Les cas ambigus : on ne devine pas, on demande ---
  if (r.ambigus.length) {
    html += `<div class="card" style="margin-top:12px">
      <h3 style="margin:0 0 4px">Cas ambigus</h3>
      <div class="muted">Sans choix de votre part, ces lignes sont ignorées : mieux vaut les
        reprendre plus tard qu'écrire dans la mauvaise fiche.</div>`;
    r.ambigus.forEach((cas, index) => {
      html += `<div class="card" style="margin-top:8px">
        <strong>${planningText(nomComplet(cas.importe))}</strong>
        <div class="muted" style="font-size:12px">${planningText(cas.raison)}</div>
        <div style="margin-top:6px">
          <label style="display:block"><input type="radio" name="amb-${index}" value=""
            data-ambigu="${index}" ${choixAmbigus[index] ? "" : "checked"}> Ignorer cette ligne</label>
          ${cas.candidats.map(c => `<label style="display:block"><input type="radio" name="amb-${index}"
            value="${planningText(c.id)}" data-ambigu="${index}"
            ${choixAmbigus[index] === c.id ? "checked" : ""}> Compléter ${planningText(nomComplet(c))}
            <span class="muted">${planningText(valeurLisible("birth_date_epoch_millis", c.birth_date_epoch_millis))}
            · ${planningText(c.division || "sans division")}</span></label>`).join("")}
          <label style="display:block"><input type="radio" name="amb-${index}" value="nouveau"
            data-ambigu="${index}" ${choixAmbigus[index] === "nouveau" ? "checked" : ""}>
            Créer un nouvel élève</label>
        </div>
      </div>`;
    });
    html += `</div>`;
  }

  html += `<div class="card" style="margin-top:12px">
    <button id="importValider">Valider l'import</button>
    <button class="secondary" id="importAnnuler2">Annuler</button>
    <div class="error" id="importErreur"></div>
  </div>`;

  wrap.innerHTML = html;

  wrap.querySelectorAll("[data-divergence]").forEach(radio => radio.addEventListener("change", () => {
    choixDivergences[radio.dataset.divergence] = radio.value;
  }));
  wrap.querySelectorAll("[data-ambigu]").forEach(radio => radio.addEventListener("change", () => {
    choixAmbigus[radio.dataset.ambigu] = radio.value;
  }));
  wrap.querySelectorAll("[data-affectation]").forEach(radio => radio.addEventListener("change", () => {
    choixAffectations[radio.dataset.affectation] = radio.value;
  }));
  const annuler = () => { importEnCours = null; renderUnssTab(); };
  document.getElementById("importAnnuler").onclick = annuler;
  document.getElementById("importAnnuler2").onclick = annuler;
  document.getElementById("importValider").onclick = appliquerImport;
}

/**
 * Enregistre ce que le recapitulatif annonce.
 *
 * Les fiches reconnues gardent leur identifiant : c'est ce qui evite le doublon. Les envois
 * partent par paquets - un export d'etablissement depasse facilement le millier de lignes - et on
 * s'arrete au premier paquet refuse pour annoncer un total honnete.
 */
async function appliquerImport() {
  const r = importEnCours;
  if (!r) return;
  const bouton = document.getElementById("importValider");
  const erreur = document.getElementById("importErreur");
  bouton.disabled = true; bouton.textContent = "Enregistrement...";
  erreur.textContent = "";

  const { markLicensed, schoolYear } = r.contexte;
  const maintenant = new Date().toISOString();

  const preparer = (fiche, existant) => {
    const complete = { ...fiche };
    // La categorie se deduit de la date de naissance : elle se recalcule des que celle-ci arrive,
    // au lieu d'etre arbitree comme une donnee.
    complete.category = computeUnssCategory(complete.birth_date_epoch_millis, schoolYear);
    // Un import de licencies rend licencie ; il ne retire jamais une licence.
    complete.licensed = markLicensed || Boolean(existant && existant.licensed);
    complete.user_id = complete.user_id || session.user_id;
    complete.updated_at = maintenant;
    complete.deleted = false;
    return complete;
  };

  const aEnvoyer = [];
  // La page peut rester ouverte pendant qu'une synchronisation mobile actualise une fiche.
  // On garde l'etat qui a servi au rapprochement afin de ne reporter ensuite que les apports
  // du fichier sur la version la plus recente de chaque eleve.
  const basesParId = new Map();
  const ajouter = (fiche, existant) => {
    const complete = preparer(fiche, existant);
    if (existant?.id) basesParId.set(existant.id, existant);
    aEnvoyer.push(complete);
  };
  r.reconnus.forEach((reconnu, index) => {
    const choix = {};
    reconnu.divergences.forEach(d => {
      if (choixDivergences[`${index}|${d.champ}`] === "nouvelle") choix[d.champ] = "nouvelle";
    });
    const fiche = ImportEleves.ficheFusionnee(reconnu, choix);
    if (reconnu.aCompleter.length === 0 && Object.keys(choix).length === 0) return; // rien a ecrire
    ajouter(fiche, reconnu.existant);
  });

  r.ambigus.forEach((cas, index) => {
    const decision = choixAmbigus[index];
    if (!decision) return;                                    // ignore, comme annonce
    if (decision === "nouveau") {
      ajouter({ ...cas.importe, id: crypto.randomUUID() }, null);
      return;
    }
    const existant = cas.candidats.find(c => c.id === decision);
    if (!existant) return;
    const reconnu = { existant, importe: cas.importe,
      aCompleter: ImportEleves.CHAMPS
        .filter(([champ]) => !ImportEleves.estVide(cas.importe[champ]) && ImportEleves.estVide(existant[champ]))
        .map(([champ]) => ({ champ, valeur: cas.importe[champ] })),
      divergences: [] };
    ajouter(ImportEleves.ficheFusionnee(reconnu), existant);
  });

  r.nouveaux.forEach(nouveau => {
    ajouter({ ...nouveau, id: crypto.randomUUID() }, null);
  });

  /** Recharge le lot et reporte seulement les apports de cet import sur les fiches recentes. */
  async function lotSurVersionsRecentes(lot) {
    const ids = lot.filter(fiche => basesParId.has(fiche.id)).map(fiche => fiche.id);
    if (!ids.length) return lot;
    const lecture = await apiFetchAll(`${SUPABASE_URL}/rest/v1/unss_students?id=in.(${ids.map(encodeURIComponent).join(",")})&select=*`);
    if (!lecture.ok) throw new Error("Impossible d'actualiser les fiches avant l'import.");
    const recentes = new Map(lecture.rows.map(fiche => [fiche.id, fiche]));
    return lot.map(fiche => {
      const base = basesParId.get(fiche.id);
      const recente = recentes.get(fiche.id);
      if (!base || !recente) return fiche;
      const fusion = { ...recente };
      for (const [champ] of ImportEleves.CHAMPS) {
        if (!ImportEleves.memeValeur(champ, fiche[champ], base[champ])) fusion[champ] = fiche[champ];
      }
      if (fiche.licensed && !base.licensed) fusion.licensed = true;
      fusion.category = computeUnssCategory(fusion.birth_date_epoch_millis, schoolYear);
      fusion.updated_at = new Date().toISOString();
      fusion.deleted = false;
      return fusion;
    });
  }

  async function appliquerAffectationsDeClasse() {
    for (const affectation of r.affectations || []) {
      if (choixDivergences[`${affectation.index}|division`] !== "nouvelle") continue;
      const decision = choixAffectations[affectation.index] || "conserver";
      if (decision === "conserver") continue;
      if (decision === "deplacer" && affectation.fiches.length === 1 && affectation.destination) {
        const ficheRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(affectation.fiches[0].id)}&select=*`);
        const [ficheRecente] = ficheRes.ok ? await ficheRes.json() : [];
        if (!ficheRecente) throw new Error(`Impossible de retrouver ${nomComplet(affectation.eleve)} dans son ancienne classe.`);
        await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ficheRecente.id)}`, {
          method: "PATCH", body: JSON.stringify({ ...ficheRecente, class_id: affectation.destination.id,
            updated_at: new Date().toISOString() })
        });
      } else if (decision === "retirer" && affectation.fiches.length) {
        for (const ancienneFiche of affectation.fiches) {
          const ficheRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ancienneFiche.id)}&select=*`);
          const [ficheRecente] = ficheRes.ok ? await ficheRes.json() : [];
          if (ficheRecente) await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${encodeURIComponent(ficheRecente.id)}`, {
            method: "PATCH", body: JSON.stringify({ ...ficheRecente, deleted: true, updated_at: new Date().toISOString() })
          });
        }
      } else if (decision === "ajouter" && affectation.destination) {
        const reconnu = r.reconnus[affectation.index];
        const choix = {};
        reconnu.divergences.forEach(d => {
          if (choixDivergences[`${affectation.index}|${d.champ}`] === "nouvelle") choix[d.champ] = "nouvelle";
        });
        const source = ImportEleves.ficheFusionnee(reconnu, choix);
        const dejaRes = await apiFetchAll(`${SUPABASE_URL}/rest/v1/students?deleted=eq.false&class_id=eq.${encodeURIComponent(affectation.destination.id)}&select=*`);
        if (!dejaRes.rows.some(e => memeEleveDeClasse(source, e))) {
          await apiFetch(`${SUPABASE_URL}/rest/v1/students`, { method: "POST", body: JSON.stringify({
            id: crypto.randomUUID(), class_id: affectation.destination.id, user_id: session.user_id,
            last_name: source.last_name, first_name: source.first_name,
            birth_date_epoch_millis: source.birth_date_epoch_millis || null,
            sex: sexFromValue(source.sex) || "NON_PRECISE", eps_level: "3",
            student_email: source.student_email || null, parent1_email: source.parent_email || null,
            updated_at: new Date().toISOString(), deleted: false
          }) });
        }
      }
    }
  }

  let envoyes = 0;
  const TAILLE_LOT = 200;
  try {
    for (let i = 0; i < aEnvoyer.length; i += TAILLE_LOT) {
      const originaux = aEnvoyer.slice(i, i + TAILLE_LOT);
      const lot = await lotSurVersionsRecentes(originaux);
      const nouveaux = lot.filter(fiche => !basesParId.has(fiche.id));
      const existants = lot.filter(fiche => basesParId.has(fiche.id));

      // Un POST avec resolution=merge-duplicates passe d'abord par le declencheur INSERT, qui
      // remet la version a 1 avant l'UPDATE. Toute fiche deja en version 2 ou plus est alors
      // refusee. Les nouvelles fiches restent groupees, les existantes passent par PATCH.
      if (nouveaux.length) {
        const aCreer = nouveaux.map(({ version, ...fiche }) => fiche);
        await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students`, {
          method: "POST", body: JSON.stringify(aCreer)
        });
        envoyes += nouveaux.length;
      }

      // Douze mises a jour simultanees gardent l'import fluide sans envoyer plusieurs centaines
      // de requetes d'un seul coup a Supabase.
      for (let debut = 0; debut < existants.length; debut += 12) {
        const tranche = existants.slice(debut, debut + 12);
        await Promise.all(tranche.map(async fiche => {
          const original = originaux.find(x => x.id === fiche.id) || fiche;
          try {
            await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students?id=eq.${encodeURIComponent(fiche.id)}`, {
              method: "PATCH", body: JSON.stringify(fiche)
            });
          } catch (e) {
            if (!/HTTP 409|Version perimee/i.test(String(e.message || e))) throw e;
            const [actualisee] = await lotSurVersionsRecentes([original]);
            await apiFetch(`${SUPABASE_URL}/rest/v1/unss_students?id=eq.${encodeURIComponent(fiche.id)}`, {
              method: "PATCH", body: JSON.stringify(actualisee)
            });
          }
        }));
        envoyes += tranche.length;
      }
    }
    await appliquerAffectationsDeClasse();
    // L'import part en lots directs - mille fiches n'ont rien a faire dans une file d'attente
    // pensee pour la saisie a l'unite, et il se fait devant un ordinateur, pas sur un terrain.
    // Mais l'affichage, lui, lit la copie locale : sans synchronisation ici, la liste montrerait
    // l'etat d'avant l'import.
    try { await modeHorsConnexion?.synchroniser(); } catch { /* la lecture suivante reessaiera */ }
  } catch (e) {
    bouton.disabled = false; bouton.textContent = "Valider l'import";
    // Reimporter le meme fichier ne creera pas de doublon : les fiches deja envoyees seront
    // reconnues. C'est tout l'interet du rapprochement, et il faut le dire.
    erreur.textContent = `${e.message} Vous pouvez relancer le même fichier : les élèves déjà enregistrés seront reconnus, sans doublon.`;
    return;
  }

  importEnCours = null;
  await loadUnssStudents();
  renderUnssTab();
  EpsDialog.alert(`${r.resume.reconnus} élève(s) reconnu(s), ${r.resume.nouveaux} ajouté(s), aucun doublon.`);
}
