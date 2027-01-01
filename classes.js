/*
 * Onglet CLASSE : sous-onglets, lecture de CSV, liste des classes et modification d'une classe.
 *
 * Sorti d'index.html. Script classique, comme les dix autres fichiers du site :
 * les fonctions restent accessibles depuis les autres fichiers sans rien exporter,
 * et ce fichier est charge avant le script principal qui s'en sert.
 */

// ---- Sous-onglets du module Classes : "Classes" (creees, modifiables) / "Nouvel import classe" ----
//
// Il n'y a plus de barre de boutons pour choisir entre les deux : le bandeau bleu du tableau de
// bord fait office d'entete, et son titre ouvre la liste des classes (voir toggleClasseAccordeon
// dans ecDessinerTableauDeBord). Le "+" en bas de cette liste mene a la creation.
const SUBTAB_NAMES = ["newimport", "classes"];
function showSubtab(name) {
  SUBTAB_NAMES.forEach(sub => {
    document.getElementById("subtab-" + sub).style.display = sub === name ? "block" : "none";
  });
  if (name === "classes") loadImports();
}

/**
 * Vrai si le compte administre l'etablissement.
 *
 * Sert a ne pas proposer des actions que la base refusera : mieux vaut un bouton absent qu'un
 * bouton qui echoue. La reponse est mise de cote, le contexte d'equipe etant deja relu a
 * l'ouverture des reglages.
 *
 * Ce n'est qu'un confort d'affichage : la vraie interdiction vit dans les regles de la base
 * (schema_droits_administrateur.sql), seules capables de resister a un contournement.
 */
let estAdminCache = null;

/** La cle est propre au compte : deux professeurs sur le meme ordinateur n'heritent pas l'un de l'autre. */
function cleAdmin() { return `eps_admin:${session?.user_id || "inconnu"}`; }

async function estAdministrateur(force = false) {
  // Une reponse "non" peut provenir d'une lecture interrompue du profil. Seul un "oui" est
  // conserve sans relecture ; l'ouverture suivante retente ainsi le serveur au lieu de masquer
  // durablement les actions d'administration.
  if (!force && estAdminCache === true) return true;
  if (force && typeof oublierContexteEquipe === "function") oublierContexteEquipe();
  const contexte = await loadTeamContext().catch(() => null);
  if (contexte && typeof contexte.is_admin === "boolean" && (contexte.institution_id || contexte.is_admin)) {
    estAdminCache = contexte.is_admin;
    try { localStorage.setItem(cleAdmin(), String(estAdminCache)); } catch { /* stockage indisponible */ }
    return estAdminCache;
  }
  // Sans reseau, on se souvient de la derniere reponse connue : c'est ce qui permet de refuser
  // tout de suite une saisie que le serveur refusera de toute facon, au lieu de la mettre en
  // attente pendant des heures pour rien.
  const memorise = (() => { try { return localStorage.getItem(cleAdmin()); } catch { return null; } })();
  estAdminCache = memorise === "true";
  return estAdminCache;
}

/**
 * Ce que ce compte a le droit d'ecrire, sans demander au serveur.
 *
 * Miroir de schema_droits_administrateur.sql. Ce n'est pas une securite - la vraie interdiction
 * vit dans la base - mais c'est ce qui evite de mettre en file une saisie condamnee : hors
 * connexion, elle attendrait le retour du reseau pour etre refusee, longtemps apres que le
 * professeur soit passe a autre chose.
 */
const ECRITURE_RESERVEE = {
  unss_students: { creer: true, supprimer: true },
  unss_groups: { supprimer: true },
  sport_installations: { creer: true, modifier: true, supprimer: true },
  equipment: { creer: true, modifier: true, supprimer: true }
};

function droitEcriture(entite, geste) {
  const reservee = ECRITURE_RESERVEE[entite];
  if (!reservee || !reservee[geste]) return true;
  // Le verdict doit tenir meme si personne n'a encore appele estAdministrateur() : sans cela il
  // dependrait de l'ordre d'ouverture des onglets, ce qui est le genre de regle qu'on ne voit
  // jamais venir.
  if (estAdminCache === null) {
    try { estAdminCache = localStorage.getItem(cleAdmin()) === "true"; } catch { estAdminCache = false; }
    estAdministrateur().catch(() => {});
  }
  if (estAdminCache === true) return true;
  return "Réservé à l'administrateur : cette action ne sera pas enregistrée.";
}

/**
 * Le repertoire s'affiche dans l'onglet principal Eleves et dans Licencies AS.
 * C'est la meme liste, filtree differemment - il ne doit donc en rester qu'un rendu a la fois,
 * sinon deux boutons de meme identifiant coexisteraient et le mauvais recevrait les clics.
 */
let unssCibleRendu = "unssList";
function viderAutreRendu(cible) {
  ["unssList", "studentsDirectoryList"]
    .filter(id => id !== cible)
    .forEach(id => { const el = document.getElementById(id); if (el) el.innerHTML = ""; });
}


/** Nouvel accès principal : même répertoire et mêmes identifiants, sans copie de données. */
async function ouvrirRepertoireEleves() {
  unssCibleRendu = "studentsDirectoryList";
  unssMode = "all";
  unssPage = 1;
  viderAutreRendu("studentsDirectoryList");
  unssAdmin = await estAdministrateur();
  await loadUnssStudents();
  renderUnssTab();
}
document.getElementById("backToClassesBtn").addEventListener("click", () => showSubtab("classes"));
document.getElementById("classeSelecteurFermer").addEventListener("click", () => toggleClasseAccordeon(false));
document.getElementById("classeSelecteurOverlay").addEventListener("click", e => {
  if (e.target.id === "classeSelecteurOverlay") toggleClasseAccordeon(false);
});
let classCreationMode = null;
function selectClassCreationMode(mode) {
  classCreationMode = mode;
  document.getElementById("classCreationForm").style.display = "block";
  document.getElementById("fileImportFields").style.display = mode === "file" ? "block" : "none";
  document.getElementById("manualClassMode").classList.toggle("secondary", mode !== "manual");
  document.getElementById("fileClassMode").classList.toggle("secondary", mode !== "file");
  document.getElementById("manualClassMode").setAttribute("aria-pressed", String(mode === "manual"));
  document.getElementById("fileClassMode").setAttribute("aria-pressed", String(mode === "file"));
  document.getElementById("sendBtn").textContent = mode === "file" ? "Créer la classe et importer" : "Créer la classe";
  if (mode === "manual") {
    parsedStudents = [];
    document.getElementById("csvFile").value = "";
    document.getElementById("previewWrap").style.display = "none";
  }
}
document.getElementById("manualClassMode").addEventListener("click", () => selectClassCreationMode("manual"));
document.getElementById("fileClassMode").addEventListener("click", () => selectClassCreationMode("file"));

/**
 * Ouvre ou ferme la fenetre de choix de classe, par-dessus la page.
 *
 * Fermee des qu'une classe est ouverte : le bandeau bleu du tableau de bord fait deja office
 * d'entete. Un clic sur son titre (ecDessinerTableauDeBord) l'ouvre pour en choisir une autre ;
 * un clic sur une puce la referme aussitot apres avoir ouvert la classe choisie. Une fenetre
 * plutot qu'une liste qui pousserait le reste de la page vers le bas.
 */
function toggleClasseAccordeon(force) {
  const el = document.getElementById("classeSelecteurOverlay");
  if (!el) return;
  const ouvrir = typeof force === "boolean" ? force : !el.classList.contains("open");
  if (ouvrir) el.querySelectorAll('[data-class-choice]').forEach(b => {
    const active = b.dataset.classChoice === String(classeOuverteId);
    b.classList.toggle('active', active);
    b.setAttribute('aria-pressed', String(active));
  });
  el.classList.toggle("open", ouvrir);
}

/** Le bouton rond du bandeau : refletee la synchronisation en cours par sa rotation. */
async function synchroniserClasses() {
  const bouton = document.getElementById("ecSyncRond");
  bouton?.classList.add("tournant");
  bouton?.setAttribute("aria-busy", "true");
  try { await loadImports(); }
  finally { bouton?.classList.remove("tournant"); bouton?.removeAttribute("aria-busy"); }
}
Object.assign(globalThis, { toggleClasseAccordeon, synchroniserClasses });

// ---- CSV parsing (memes regles que l'app Android) ----
function normalizeHeader(v) {
  return v.trim().toLowerCase().replace(/é/g, "e").replace(/è/g, "e").replace(/ê/g, "e").replace(/à/g, "a").replace(/î/g, "i");
}
const HEADER_ALIASES = {
  nom: ["nom", "nom de famille", "lastname", "last name"],
  prenom: ["prenom", "firstname", "first name"],
  sexe: ["sexe", "sex", "genre"],
  niveau: ["niveau eps", "niveau", "niveaueps", "level"],
  emailEleve: ["email eleve", "emails eleve", "mail eleve", "email eleve(s)", "email"],
  emailsParents: ["emails parents", "email parents", "email parent", "emails parent", "mail parents", "mails parents"]
};
function detectDelimiter(sample) {
  // Une seule ligne peut contenir une virgule dans un nom ou une remarque. Comparer les cinq
  // premieres lignes rend la detection stable, et accepte aussi les exports TSV de Pronote.
  const lines = String(sample || "").split(/\r?\n/).filter(line => line.trim()).slice(0, 5);
  const candidates = [";", ",", "\t"];
  const score = delimiter => lines.reduce((total, line) => total + parseCsvLine(line, delimiter).length - 1, 0);
  return candidates.reduce((best, candidate) => score(candidate) > score(best) ? candidate : best, ";");
}
function parseCsvLine(line, delimiter) {
  const fields = [];
  let current = "", inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuotes && c === '"' && line[i + 1] === '"') { current += '"'; i++; }
    else if (c === '"') { inQuotes = !inQuotes; }
    else if (c === delimiter && !inQuotes) { fields.push(current.trim()); current = ""; }
    else { current += c; }
  }
  fields.push(current.trim());
  return fields;
}
// Coupe "NOM Prenom" (ou "Prenom NOM") en {last, first}. Repere le(s) mot(s) tout en
// MAJUSCULES comme le nom de famille (convention francaise courante, ex: exports Pronote).
// Si aucune casse ne se distingue, retombe sur la convention "Prenom Nom".
function splitFullName(raw) {
  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return { last: "", first: "" };
  if (words.length === 1) return { last: words[0], first: "" };
  const isUpper = w => w === w.toUpperCase() && w !== w.toLowerCase();
  const upperWords = words.filter(isUpper);
  const lowerWords = words.filter(w => !isUpper(w));
  if (upperWords.length > 0 && lowerWords.length > 0) {
    return { last: upperWords.join(" "), first: lowerWords.join(" ") };
  }
  return { first: words[0], last: words.slice(1).join(" ") };
}
const COMBINED_NAME_ALIASES = ["nom prenom", "nom et prenom", "nom complet", "eleve", "nom eleve", "prenom nom", "nom prenom eleve"];

// ---- Detection par contenu (en complement des en-tetes), sur les colonnes non identifiees ----
function sexFromValue(v) {
  const t = normalizeHeader(v);
  if (["f", "fille", "femme", "feminin"].includes(t)) return "FILLE";
  if (["g", "m", "garcon", "homme", "masculin"].includes(t)) return "GARCON";
  return null;
}
function looksLikeSexColumn(values) {
  const nonBlank = values.filter(v => v.trim());
  return nonBlank.length > 0 && nonBlank.every(v => sexFromValue(v) !== null);
}
function looksLikeNiveauColumn(values) {
  const nonBlank = values.filter(v => v.trim());
  return nonBlank.length > 0 && nonBlank.every(v => /^[1-5]$/.test(v.trim()));
}
function emailDomain(v) {
  const at = v.indexOf("@");
  return at >= 0 ? v.slice(at + 1).trim().toLowerCase() : null;
}
// Une colonne "ressemble" a un nom complet si chaque valeur contient au moins deux mots
// composes uniquement de lettres (accents, apostrophes, traits d'union tolérés).
function looksLikeNameColumn(values) {
  const nonBlank = values.filter(v => v.trim());
  if (nonBlank.length === 0) return false;
  return nonBlank.every(v => {
    const words = v.trim().split(/\s+/).filter(Boolean);
    return words.length >= 2 && /^[A-Za-zÀ-ÿ'’\-\s]+$/.test(v.trim());
  });
}

function parseCsv(text) {
  text = String(text || "").replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
  if (lines.length === 0) return { students: [], niveauDetected: false };
  const delimiter = detectDelimiter(lines.slice(0, 5).join("\n"));
  const headerFields = parseCsvLine(lines[0], delimiter).map(normalizeHeader);
  const colIndex = key => headerFields.findIndex(h => HEADER_ALIASES[key].includes(h));
  const idx = { nom: colIndex("nom"), prenom: colIndex("prenom"), sexe: colIndex("sexe"), niveau: colIndex("niveau"), emailEleve: colIndex("emailEleve"), emailsParents: colIndex("emailsParents") };
  let combinedIndex = headerFields.findIndex(h => COMBINED_NAME_ALIASES.includes(h));
  // La premiere ligne est un en-tete des qu'au moins une colonne a ete reconnue par son
  // intitule — meme si, comme Nom/Prenom, elle reste elle-meme a identifier par son contenu.
  const hasAnyRecognizedHeader = Object.values(idx).some(v => v >= 0) || combinedIndex >= 0;
  const dataLines = hasAnyRecognizedHeader ? lines.slice(1) : lines;
  const dataRows = dataLines.map(l => parseCsvLine(l, delimiter));
  const columnCount = Math.max(headerFields.length, ...dataRows.map(r => r.length), 0);
  const columnValues = c => dataRows.map(r => r[c] || "");

  // Passe de detection par contenu pour les colonnes pas encore identifiees par leur en-tete.
  const claimed = new Set([idx.nom, idx.prenom, idx.sexe, idx.niveau, idx.emailEleve, idx.emailsParents, combinedIndex].filter(i => i >= 0));
  if (idx.sexe < 0) {
    for (let c = 0; c < columnCount; c++) {
      if (!claimed.has(c) && looksLikeSexColumn(columnValues(c))) { idx.sexe = c; claimed.add(c); break; }
    }
  }
  if (idx.niveau < 0) {
    for (let c = 0; c < columnCount; c++) {
      if (!claimed.has(c) && looksLikeNiveauColumn(columnValues(c))) { idx.niveau = c; claimed.add(c); break; }
    }
  }
  if (idx.nom < 0 && idx.prenom < 0 && combinedIndex < 0) {
    for (let c = 0; c < columnCount; c++) {
      if (!claimed.has(c) && looksLikeNameColumn(columnValues(c))) { combinedIndex = c; claimed.add(c); break; }
    }
  }
  const useCombined = (idx.nom < 0 || idx.prenom < 0) && combinedIndex >= 0;
  const hasHeader = (idx.nom >= 0 && idx.prenom >= 0) || useCombined;
  if (idx.emailEleve < 0 || idx.emailsParents < 0) {
    const domainField = document.getElementById("studentEmailDomain");
    const domainOverride = domainField ? normalizeHeader(domainField.value).replace(/\s/g, "") : "";
    const emailCols = [];
    for (let c = 0; c < columnCount; c++) {
      if (claimed.has(c)) continue;
      const vals = columnValues(c).filter(v => v.trim());
      if (vals.length > 0 && vals.every(v => v.includes("@"))) emailCols.push(c);
    }
    // La colonne "email eleve" est reconnue soit par le domaine indique, soit (a defaut)
    // comme la colonne dont toutes les adresses partagent le meme domaine (mail d'etablissement),
    // les mails parents etant eux repartis sur des domaines varies.
    let studentCol = null;
    for (const c of emailCols) {
      const vals = columnValues(c).filter(v => v.trim());
      if (domainOverride && vals.every(v => emailDomain(v) === domainOverride)) { studentCol = c; break; }
    }
    if (studentCol === null && !domainOverride) {
      let bestCount = Infinity;
      for (const c of emailCols) {
        const vals = columnValues(c).filter(v => v.trim());
        const domains = new Set(vals.map(emailDomain));
        if (domains.size === 1 && domains.size < bestCount) { bestCount = domains.size; studentCol = c; }
      }
    }
    if (idx.emailEleve < 0 && studentCol !== null) { idx.emailEleve = studentCol; claimed.add(studentCol); }
    if (idx.emailsParents < 0) {
      const remaining = emailCols.find(c => c !== studentCol && !claimed.has(c));
      if (remaining !== undefined) { idx.emailsParents = remaining; claimed.add(remaining); }
    }
  }

  const students = [];
  for (const f of dataRows) {
    const get = i => (i >= 0 ? (f[i] || "") : "");
    let lastName, firstName;
    if (useCombined) {
      const split = splitFullName(get(combinedIndex));
      lastName = split.last; firstName = split.first;
    } else if (hasHeader) {
      lastName = get(idx.nom); firstName = get(idx.prenom);
    } else {
      lastName = f[1] || ""; firstName = f[0] || "";
    }
    if (!lastName || !firstName) continue;
    students.push({
      last_name: lastName, first_name: firstName,
      sex: sexFromValue(get(idx.sexe)) || "NON_PRECISE",
      eps_level: idx.niveau >= 0 ? (get(idx.niveau) || "MOYEN") : "MOYEN",
      student_email: get(idx.emailEleve) || null,
      parent_emails: get(idx.emailsParents) || null,
      ...studentExtraColumns(headerFields, f)
    });
  }
  return { students, niveauDetected: idx.niveau >= 0 };
}

// Memes 5 niveaux que ceux geres partout ailleurs dans l'application (fiche eleve, etc).
const LEVEL_OPTIONS = [
  { value: "1", label: "1 - Débutant" },
  { value: "2", label: "2 - Fragile" },
  { value: "3", label: "3 - Moyen" },
  { value: "4", label: "4 - Bon" },
  { value: "5", label: "5 - Très bon" }
];

let niveauEditable = false;

function levelSelectHtml(index, currentValue) {
  const options = LEVEL_OPTIONS.map(opt =>
    `<option value="${opt.value}"${opt.value === currentValue ? " selected" : ""}>${opt.label}</option>`
  ).join("");
  return `<select class="levelSelect" data-index="${index}">${options}</select>`;
}

function renderPreviewTable() {
  const body = document.getElementById("previewBody");
  body.innerHTML = "";
  parsedStudents.forEach((s, i) => {
    const tr = document.createElement("tr");
    const niveauCell = niveauEditable ? levelSelectHtml(i, s.eps_level) : s.eps_level;
    tr.innerHTML = `<td>${s.last_name}</td><td>${s.first_name}</td><td>${s.sex}</td><td>${niveauCell}</td><td>${s.student_email || ""}</td><td>${s.parent_emails || ""}</td>`;
    body.appendChild(tr);
  });
  document.getElementById("previewCount").textContent = `${parsedStudents.length} élève(s) detecte(s).`;
}

document.getElementById("previewBody").addEventListener("change", (e) => {
  const select = e.target.closest(".levelSelect");
  if (!select) return;
  const index = parseInt(select.dataset.index, 10);
  parsedStudents[index].eps_level = select.value;
});

document.getElementById("csvFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  document.getElementById("parseError").textContent = "";
  document.getElementById("previewWrap").style.display = "none";
  document.getElementById("sendOk").textContent = "";
  document.getElementById("sendError").textContent = "";
  if (!file) return;
  const text = await file.text();
  const { students, niveauDetected } = parseCsv(text);
  if (students.length === 0) {
    document.getElementById("parseError").textContent = "Aucun élève reconnu dans ce fichier. Vérifiez les colonnes.";
    return;
  }
  parsedStudents = students;
  niveauEditable = !niveauDetected;
  if (niveauEditable) parsedStudents.forEach(s => { s.eps_level = "3"; });
  document.getElementById("niveauHint").style.display = niveauEditable ? "block" : "none";
  renderPreviewTable();
  document.getElementById("previewWrap").style.display = "block";
});

// Coupe la cellule "Emails parents" (une ou deux adresses) en 2 colonnes distinctes, comme
// cote app (StudentCsv.kt / splitParentEmails) : les tables classes/students sont un vrai
// miroir du modele de donnees de l'application, pas juste un CSV brut.
function splitParentEmailsField(value) {
  const parts = (value || "").split(/[;, ]/).map(v => v.trim()).filter(Boolean);
  return [parts[0] || null, parts[1] || null];
}

document.getElementById("sendBtn").addEventListener("click", async () => {
  const sendError = document.getElementById("sendError");
  const sendOk = document.getElementById("sendOk");
  sendError.textContent = ""; sendOk.textContent = "";
  const grade = document.getElementById("grade").value;
  const classNumber = parseInt(document.getElementById("classNumber").value, 10);
  const schoolYear = document.getElementById("schoolYear").value.trim();
  if (!schoolYear) { sendError.textContent = "Année scolaire requise."; return; }
  try {
    const className = creationClassName(grade, classNumber);
    const classId = crypto.randomUUID();
    const now = new Date().toISOString();
    const nouvelleClasse = {
      id: classId, user_id: session.user_id, grade, class_number: classNumber,
      school_year: schoolYear, name: className,
      // Vide quand la classe est pour soi : le declencheur cote base refuse une attribution
      // faite par un non-administrateur ou vers un professeur d'un autre etablissement.
      assigned_teacher_id: (document.getElementById("assignedTeacher") || {}).value || null,
      updated_at: now, deleted: false
    };
    if (modeHorsConnexion) {
      await modeHorsConnexion.enregistrer("classes", classId, nouvelleClasse);
    } else {
      const classRes = await apiFetch(`${SUPABASE_URL}/rest/v1/classes`, {
        method: "POST", body: JSON.stringify(nouvelleClasse)
      });
      if (!classRes.ok) {
        const details = await classRes.text();
        throw new Error(`Échec de création de la classe${details ? ` : ${details}` : "."}`);
      }
    }

    if (parsedStudents.length > 0) {
      const studentsPayload = parsedStudents.map(s => {
        const [parent1, parent2] = splitParentEmailsField(s.parent_emails);
        return {
          id: crypto.randomUUID(), class_id: classId, user_id: session.user_id,
          last_name: s.last_name, first_name: s.first_name, sex: s.sex, eps_level: s.eps_level,
          student_email: s.student_email || null, parent1_email: s.parent1_email || parent1, parent2_email: s.parent2_email || parent2,
          birth_date_epoch_millis:s.birth_date_epoch_millis, parent_phone:s.parent_phone, extended_data_updated_at:now,
          updated_at: now, deleted: false
        };
      });
      if (modeHorsConnexion) {
        // Un eleve a la fois : la file d'attente raisonne par fiche, ce qui permet d'en renvoyer
        // une seule si une autre est refusee, au lieu de perdre tout l'import.
        for (const eleve of studentsPayload) {
          await modeHorsConnexion.enregistrer("students", eleve.id, eleve);
        }
      } else {
        const studentsRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students`, {
          method: "POST", body: JSON.stringify(studentsPayload)
        });
        if (!studentsRes.ok) throw new Error("Échec de l'envoi des élèves.");
      }
    }

    sendOk.textContent = "Enregistré. Synchronisez l'application (bouton Synchroniser) pour la récupérer.";
    document.getElementById("csvFile").value = "";
    document.getElementById("previewWrap").style.display = "none";
    showSubtab("classes");
    // La classe existe deja : proposer tout de suite de la remplir depuis le repertoire
    // general evite un aller-retour par l'onglet Eleves et une nouvelle recherche de classe.
    await proposerAjoutElevesApresCreation(nouvelleClasse);
  } catch (e) {
    sendError.textContent = e.message;
  }
});

// ---- Liste des classes creees/envoyees ----
const GRADE_LABELS = { SIXIEME: "6e", CINQUIEME: "5e", QUATRIEME: "4e", TROISIEME: "3e", SECONDE: "2nde", PREMIERE: "1ere", TERMINALE: "Tle" };
Object.assign(GRADE_LABELS, EXTRA_SCHOOL_LEVELS);

/**
 * Niveaux dont une classe se distingue par son creneau et son enseignant, pas par un numero :
 * plusieurs professeurs ont une Terminale, "Tle1" ne dirait pas laquelle. La Premiere suit la
 * meme logique, avec ses deux horaires.
 */
function creneauxNommes(grade) {
  // L'EPPCS a son propre emploi du temps : ses deux jours ne sont pas ceux du tronc commun.
  if (grade === "TERMINALE_EPPCS") {
    return { libelle: "Terminale EPPCS", choix: ["Mardi", "Mercredi"], intitule: "Jour de la Terminale EPPCS" };
  }
  const base = baseSchoolLevel(grade);
  if (base === "TERMINALE") return { libelle: "Terminale", choix: ["Lundi", "Jeudi"], intitule: "Jour de la Terminale" };
  if (base === "PREMIERE") return { libelle: "Première", choix: ["14h", "16h"], intitule: "Créneau de la Première" };
  return null;
}

function creationClassName(grade, number) {
  const regle = creneauxNommes(grade);
  if (!regle) return `${GRADE_LABELS[grade] || grade}${EXTRA_SCHOOL_LEVELS[grade] ? " " : ""}${number}`;
  const teacher = (loadPrefs().teacherName || "").trim();
  if (!teacher) throw new Error(`Renseignez votre nom dans Réglage → Profil enseignant avant de créer une ${regle.libelle}.`);
  if (![1, 2].includes(number)) throw new Error(`Choisissez ${regle.choix[0]} ou ${regle.choix[1]} pour la ${regle.libelle}.`);
  return `${EXTRA_SCHOOL_LEVELS[grade] || regle.libelle} ${regle.choix[number - 1]} — ${teacher}`;
}
function updateClassDayChoice(gradeId, numberId, selected) {
  const regle = creneauxNommes(document.getElementById(gradeId).value);
  const select = document.getElementById(numberId);
  const previous = selected ?? select.value;
  select.replaceChildren();
  const teacher = (loadPrefs().teacherName || "").trim();
  const labels = regle ? regle.choix : ["1","2","3","4","5","6","7","8","9"];
  labels.forEach((label, index) => select.add(new Option(regle && teacher ? `${label} — ${teacher}` : label, String(index + 1))));
  document.querySelector(`label[for="${numberId}"]`).textContent = regle ? regle.intitule : "Numéro de classe";
  // Une classe numerotee qui passe a un niveau a creneaux doit se voir attribuer son creneau.
  select.value = regle && selected != null ? "" : (labels[Number(previous)-1] ? String(previous) : "1");
}
document.getElementById("grade").addEventListener("change", () => updateClassDayChoice("grade", "classNumber"));
document.getElementById("editGrade").addEventListener("change", () => updateClassDayChoice("editGrade", "editClassNumber"));

/**
 * Attribution d'une classe a un collegue : c'est ainsi qu'un administrateur prepare le compte
 * d'un professeur avant meme sa premiere connexion. Le modele reprend celui des groupes AS
 * (assigned_teacher_id) : personne ne se connecte a la place de personne.
 */
let collegues = [];

async function chargerColleguesAttribuables() {
  const contexte = await loadTeamContext().catch(() => null);
  const ligne = document.getElementById("assignedTeacherRow");
  if (!contexte || !contexte.is_admin) { collegues = []; if (ligne) ligne.style.display = "none"; return; }
  collegues = (contexte.members || []).filter(m => m.id !== session.user_id);
  if (!ligne) return;
  if (collegues.length === 0) { ligne.style.display = "none"; return; }
  const select = document.getElementById("assignedTeacher");
  select.innerHTML = '<option value="">Pour moi</option>'
    + collegues.map(m => `<option value="${m.id}">${planningText(m.name || m.email)}</option>`).join("");
  ligne.style.display = "block";
}

function nomCollegue(id) {
  const trouve = collegues.find(m => m.id === id);
  return trouve ? (trouve.name || trouve.email) : "un collègue";
}

/** Classe attribuée à un autre professeur : préparée pour lui, elle n'est pas « à moi ». */
function classePrepareePourCollegue(classe) {
  const attribue = classe?.assigned_teacher_id;
  return Boolean(attribue) && String(attribue) !== String(session?.user_id || "");
}

async function loadImports(options = {}) {
  const owner = session?.user_id;
  const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
  const listEl = document.getElementById("importsList");
  listEl.innerHTML = '<div class="muted">Chargement...</div>';
  try {
    await chargerColleguesAttribuables();
    if (!isCurrent()) return false;
    let rows;
    if (options.rows) {
      rows = options.rows;
    } else if (modeHorsConnexion) {
      // La copie locale fait foi a l'affichage, meme connecte : une classe creee dans un gymnase
      // sans reseau doit rester visible jusqu'a son envoi.
      const lecture = await modeHorsConnexion.lire("classes", {
        trier: (a, b) => String(a.name || "").localeCompare(String(b.name || ""))
      });
      rows = lecture.rows;
    } else {
      const res = await apiFetch(`${SUPABASE_URL}/rest/v1/classes?deleted=eq.false&select=*&order=name.asc`);
      rows = await res.json();
      if (!res.ok) throw new Error("Impossible de charger les classes.");
    }
    if (!isCurrent()) return false;
    classesConnues = rows;
    // « Mes classes » : une classe que j'ai préparée pour un collègue (attribuée à quelqu'un
    // d'autre) n'est pas la mienne. Elle reste accessible, repliée en fin de liste, pour que
    // l'administrateur puisse encore la gérer ; le planning global l'affiche toujours.
    const preparees = rows.filter(r => classePrepareePourCollegue(r));
    const toutes = rows;
    rows = rows.filter(r => !classePrepareePourCollegue(r));
    if (toutes.length === 0) {
      classeOuverteId = null;
      document.getElementById("classDashboardPanel").style.display = "none";
      document.getElementById("classSchedulePanel").style.display = "none";
      listEl.innerHTML = '<div class="muted">Aucune classe pour le moment.</div>';
      listEl.appendChild(boutonNouvelleClasse());
      toggleClasseAccordeon(true);
      return;
    }
    if (!toutes.some(r => r.id === classeOuverteId)) classeOuverteId = null;
    const barre = document.createElement("div");
    barre.className = "classeBarre";
    const choisir = (r, label, puce) => {
      classeOuverteId = r.id;
      barre.querySelectorAll(".classePuce").forEach(b => b.classList.remove("active"));
      puce?.classList.add("active");
      openClassDashboard(r, label);
      // La classe est ouverte : la liste n'a plus a rester affichee au-dessus.
      toggleClasseAccordeon(false);
    };
    const ajouterPuce = (r, hote) => {
      const label = planningText(planningClassLabel(r));
      const puce = document.createElement("button");
      puce.type = "button";
      puce.className = "classePuce" + (r.id === classeOuverteId ? " active" : "");
      puce.dataset.classChoice = r.id;
      puce.setAttribute('aria-pressed', String(r.id === classeOuverteId));
      // L'annee scolaire est la meme pour toutes les classes : affichee sur chaque puce, elle
      // doublait leur largeur et rejetait les dernieres classes hors de l'ecran. Elle reste
      // lisible en survol, et le tableau de bord de la classe la rappelle.
      const morceaux=String(planningClassLabel(r)).split(' — ');
      const titre=document.createElement('strong');titre.textContent=morceaux.shift();
      const detail=document.createElement('small');detail.textContent=morceaux.join(' — ');detail.dataset.classCount=r.id;
      puce.setAttribute('aria-label',String(planningClassLabel(r)));puce.append(titre,detail);
      const annee = planningText(r.school_year || "");
      if (annee) puce.title = `${label} — ${annee}`;
      puce.addEventListener("click", () => {
        // La classe est deja ouverte : un second clic ferme la liste et ramene a son tableau de
        // bord, quel que soit l'ecran ou l'on se trouvait (Documents, Cours...) - c'est ce qui
        // permet aussi de revenir au tableau de bord depuis n'importe quel ecran de la classe,
        // en repassant par le titre du bandeau.
        toggleClasseAccordeon(false);
        if (r.id === classeOuverteId) { if (typeof ecAller === "function") ecAller("bord"); return; }
        choisir(r, label, puce);
      });
      hote.appendChild(puce);
    };
    rows.forEach(r => ajouterPuce(r, barre));
    barre.appendChild(boutonNouvelleClasse());
    if (preparees.length) {
      const groupe = document.createElement("details");
      groupe.className = "classePreparees";
      groupe.open = preparees.some(r => r.id === classeOuverteId);
      const resume = document.createElement("summary");
      resume.textContent = `Préparées pour vos collègues (${preparees.length})`;
      const grille = document.createElement("div");
      grille.className = "classeBarre";
      preparees.forEach(r => ajouterPuce(r, grille));
      groupe.append(resume, grille);
      barre.appendChild(groupe);
    }
    listEl.innerHTML = "";
    listEl.appendChild(barre);
    // Les effectifs sont relus sans retarder l'ouverture de la classe ; aucun nombre n'est inventé.
    (async()=>{try{
      const eleves=await (options.readRows||lireTable)('students','students?deleted=eq.false&select=id,class_id',{ou:e=>!e.deleted});
      if(!isCurrent()||!barre.isConnected)return;
      const comptes=new Map();eleves.filter(e=>!e.deleted).forEach(e=>comptes.set(String(e.class_id),(comptes.get(String(e.class_id))||0)+1));
      barre.querySelectorAll('[data-class-count]').forEach(el=>{const suffixe=el.textContent,n=comptes.get(String(el.dataset.classCount))||0;el.textContent=`${n} élève${n>1?'s':''}${suffixe?' · '+suffixe:''}`;});
    }catch{}})();
    // La recherche choisit ensuite l'identifiant exact, sans ouvrir d'abord la première classe.
    if (options.skipAutoOpen) return toutes;
    // Toujours une classe ouverte : sans cela, le bandeau bleu qui sert d'entete et de bouton
    // pour choisir une autre classe n'aurait rien a afficher a la premiere visite.
    if (!classeOuverteId && !rows.length) { toggleClasseAccordeon(true); return toutes; }
    if (!classeOuverteId) {
      const premiere = rows[0];
      choisir(premiere, planningText(planningClassLabel(premiere)),
        barre.querySelector(".classePuce"));
    } else {
      toggleClasseAccordeon(false);
      if (globalThis.vueClasseAccueilDemandee && typeof ecAller === "function") {
        const vueDemandee = globalThis.vueClasseAccueilDemandee;
        globalThis.vueClasseAccueilDemandee = null;
        ecAller(vueDemandee);
      }
    }
  } catch (e) {
    if (!isCurrent()) return false;
    listEl.innerHTML = `<div class="error">${e.message}</div>`;
    if (options.skipAutoOpen) throw e;
  }
}

/** Les résultats de recherche doivent rester ouvrables pendant la première préparation locale. */
globalThis.EPSGlobalSearchRead = Object.freeze({
  async table(table, path, options = {}) {
    const owner = session?.user_id;
    const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
    if (!owner || !isCurrent()) return [];
    const filter = rows => {
      let result = rows.filter(row => options.avecSupprimes || !row.deleted);
      if (options.ou) result = result.filter(options.ou);
      if (options.trier) result.sort(options.trier);
      return result;
    };
    const rows = await lireTable(table, path, options);
    if (!isCurrent()) return [];
    const present = options.requiredId
      ? rows.some(row => String(row.id) === String(options.requiredId)) : rows.length > 0;
    const preparing = typeof automaticOfflineState !== 'undefined' && automaticOfflineState === 'preparing';
    if (present || !preparing || typeof navigator === 'undefined' || navigator.onLine === false) return filter(rows);
    // Une suppression en attente n'est jamais une absence due à la préparation du cache.
    if (typeof modeHorsConnexion !== 'undefined' && modeHorsConnexion?.adapter?.tables?.includes(table)) {
      // Sans identifiant précis, une liste vidée localement reste vide jusqu'à la fin
      // de la préparation. On ne reconstruit pas une seconde logique de fusion ici.
      const existing = (await modeHorsConnexion.lire(table, { avecSupprimes: true,
        ou: options.requiredId ? row => String(row.id) === String(options.requiredId) : undefined })).rows;
      if (!isCurrent()) return [];
      if (existing.some(row => row.deleted)) return filter(rows);
    }
    let response;
    try {
      response = typeof apiFetchAll === 'function'
        ? await apiFetchAll(`${SUPABASE_URL}/rest/v1/${path}`)
        : await apiFetch(`${SUPABASE_URL}/rest/v1/${path}`);
    } catch {
      if (!isCurrent()) return [];
      throw new Error('La préparation de cet appareil est encore en cours. Réessayez dans quelques instants ; aucune donnée n’a été supprimée.');
    }
    if (!isCurrent()) return [];
    if (!response.ok) throw new Error('Cette fiche n’a pas pu être vérifiée pendant la préparation. Réessayez sans ressaisir vos données.');
    const remote = response.rows || await response.json();
    if (!isCurrent()) return [];
    if (!Array.isArray(remote)) throw new Error('La réponse ne permet pas d’ouvrir cette fiche. Réessayez.');
    // Consultation uniquement : la synchronisation habituelle reste seule propriétaire du cache.
    return filter(remote);
  }
});

/** Navigation de recherche : relire l'objet autorisé, jamais réutiliser une fiche d'un autre compte. */
globalThis.EPSGlobalSearchEntities = Object.freeze({
  async open(kind, id, options = {}) {
    const owner = session?.user_id;
    if (!owner) throw new Error("Reconnectez-vous pour ouvrir ce résultat.");
    if (localStorage.getItem(`eps:installation-manager-role:${owner}`) !== "false") {
      throw new Error("Votre compte doit être vérifié avant d’ouvrir ce résultat.");
    }
    if (!['class', 'student', 'equipment', 'epi', 'licensed'].includes(kind) || !/^[a-zA-Z0-9_.:-]{1,160}$/.test(String(id || ''))) {
      throw new Error("Ce résultat ne peut plus être ouvert. Relancez la recherche.");
    }
    const isCurrent = () => session?.user_id === owner && (!options.isCurrent || options.isCurrent());
    if (!isCurrent()) return false;
    const readRows = (table, path, readOptions = {}) => EPSGlobalSearchRead.table(table, path, { ...readOptions, isCurrent });
    if (kind === 'licensed') {
      if (showTab('unss', { skipModuleStart: true }) === false) return false;
      await initUnssTab();
      if (!isCurrent()) return false;
      const licencie = unssStudents.find(row => String(row.id) === String(id) && row.licensed && !row.deleted);
      if (!licencie) throw new Error("Ce licencié n’est plus dans la liste AS. Relancez la recherche.");
      rechercheEleveFiltre = `${licencie.last_name || ''} ${licencie.first_name || ''}`.trim();
      unssPage = 1;
      renderUnssTab();
      return true;
    }
    if (kind === 'equipment' || kind === 'epi') {
      if (showTab('equipement', { skipModuleStart: true }) === false) return false;
      return openEquipmentSearchResult(kind, String(id), { isCurrent, readRows });
    }
    let classId = String(id);
    if (kind === 'student') {
      const rows = await readRows('students', `students?id=eq.${encodeURIComponent(id)}&deleted=eq.false&select=*`,
        { requiredId: id, ou: row => String(row.id) === String(id) && !row.deleted });
      if (!isCurrent()) return false;
      const student = rows.find(row => String(row.id) === String(id) && !row.deleted);
      if (!student?.class_id) throw new Error("Cet élève n’est plus disponible dans vos classes. Relancez la recherche.");
      classId = String(student.class_id);
    }
    if (showTab('classes', { skipModuleStart: true }) === false) return false;
    SUBTAB_NAMES.forEach(name => {
      document.getElementById('subtab-' + name).style.display = name === 'classes' ? 'block' : 'none';
    });
    const classRows = await readRows('classes', 'classes?deleted=eq.false&select=*&order=name.asc',
      { requiredId: classId, trier: (a, b) => String(a.name || '').localeCompare(String(b.name || '')) });
    if (!isCurrent()) return false;
    const classes = await loadImports({ skipAutoOpen: true, isCurrent, rows: classRows });
    if (!isCurrent()) return false;
    const cls = (classes || []).find(row => String(row.id) === classId && !row.deleted);
    if (!cls) throw new Error("Cette classe n’est plus accessible. Relancez la recherche.");
    classeOuverteId = cls.id;
    toggleClasseAccordeon(false);
    const opened = await openClassDashboard(cls, planningText(planningClassLabel(cls)), { readOnly: true, isCurrent, readRows });
    if (!isCurrent() || opened === false) return false;
    if (kind === 'student') {
      if (!dashboardStudents.some(row => String(row.id) === String(id) && !row.deleted)) {
        throw new Error("Cet élève ne figure plus dans cette classe. Relancez la recherche.");
      }
      ongletDossierEleve = 'synthese';
      ouvrirDetailClasse();
      return ouvrirDossierEleve(String(id), { isCurrent, readRows });
    }
    return true;
  }
});

/** Le "+" en bas de la liste des classes : ouvre l'ecran de creation. */
function boutonNouvelleClasse() {
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "classePuce classePuceAjout";
  bouton.textContent = "+ Nouvelle classe";
  bouton.addEventListener("click", () => showSubtab("newimport"));
  return bouton;
}

// Suppression douce (tombstone), pas un DELETE SQL : sinon la suppression ne se propagerait
// jamais vers l'application au prochain Synchroniser, qui verrait juste une ligne disparue
// (indiscernable d'une ligne jamais recuperee) au lieu d'une suppression explicite a repercuter.
async function deleteImport(id) {
  const now = new Date().toISOString();
  if (modeHorsConnexion) {
    // Le serveur sait supprimer tous les eleves d'une classe en une requete ; la file d'attente
    // raisonne par fiche. On lit donc la classe localement pour poser une suppression par eleve :
    // c'est plus verbeux, mais chaque suppression peut etre suivie, refusee ou rejouee seule.
    const eleves = await modeHorsConnexion.lire("students", { ou: e => e.class_id === id });
    for (const eleve of eleves.rows) await modeHorsConnexion.supprimer("students", eleve.id);
    await modeHorsConnexion.supprimer("classes", id);
  } else {
    await apiFetch(`${SUPABASE_URL}/rest/v1/classes?id=eq.${id}`, {
      method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: now })
    });
    await apiFetch(`${SUPABASE_URL}/rest/v1/students?class_id=eq.${id}`, {
      method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: now })
    });
  }
  loadImports();
}

// ---- Modifier une classe deja envoyee : metadonnees + liste de ses eleves ----
/** Classe dépliée dans la liste : une seule a la fois, d'ou un identifiant et non un ensemble. */
let classeOuverteId = null;
let editImportId = null;
let editStudents = [];
let editStudentsToDelete = [];

/** Complete les coordonnees absentes d'une ancienne copie de classe depuis le repertoire. */
function enrichirElevesClasseDepuisRepertoire(eleves, repertoire) {
  const normaliser = valeur => typeof ImportEleves !== "undefined"
    ? ImportEleves.texteNormalise(valeur)
    : String(valeur || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  const memeDate = (a, b) => {
    if (a == null || b == null) return true;
    const jour = valeur => new Date(Number(valeur)).toISOString().slice(0, 10);
    return jour(a) === jour(b);
  };
  return eleves.map(eleve => {
    const source = repertoire.find(fiche =>
      normaliser(eleve.last_name) === normaliser(fiche.last_name) &&
      normaliser(eleve.first_name) === normaliser(fiche.first_name) &&
      memeDate(eleve.birth_date_epoch_millis, fiche.birth_date_epoch_millis));
    if (!source) return eleve;
    const [parent1, parent2] = splitParentEmailsField(source.parent_email);
    return {
      ...eleve,
      student_email: eleve.student_email || source.student_email || null,
      parent1_email: eleve.parent1_email || parent1,
      parent2_email: eleve.parent2_email || parent2
    };
  });
}

function editStudentRowHtml(index, s) {
  // Une valeur que la liste ne connait pas ne doit pas se faire passer pour la premiere option :
  // c'est ainsi que des garcons verses depuis le repertoire AS, ou le sexe s'ecrit "M", se sont
  // tous affiches en "FILLE". On la ramene a une valeur connue, ou a "non precise" a defaut.
  const sexe = ["FILLE", "GARCON", "NON_PRECISE"].includes(s.sex)
    ? s.sex : (sexFromValue(s.sex) || "NON_PRECISE");
  const sexOptions = ["FILLE", "GARCON", "NON_PRECISE"].map(v =>
    `<option value="${v}"${v === sexe ? " selected" : ""}>${v}</option>`
  ).join("");
  const levelOptions = LEVEL_OPTIONS.map(opt =>
    `<option value="${opt.value}"${opt.value === s.eps_level ? " selected" : ""}>${opt.label}</option>`
  ).join("");
  return `
    <tr class="editRow" data-index="${index}">
      <td><input type="text" data-field="last_name" value="${planningText(s.last_name || "")}"></td>
      <td><input type="text" data-field="first_name" value="${planningText(s.first_name || "")}"></td>
      <td><select data-field="sex">${sexOptions}</select></td>
      <td><select class="levelSelect" data-field="eps_level">${levelOptions}</select></td>
      <td><input type="text" data-field="student_email" value="${planningText(s.student_email || "")}"></td>
      <td><input type="text" data-field="parent1_email" placeholder="Parent 1" value="${planningText(s.parent1_email || "")}"><input type="text" data-field="parent2_email" placeholder="Parent 2" value="${planningText(s.parent2_email || "")}"></td>
      <td><input type="date" data-field="birth_date" value="${s.birth_date_epoch_millis != null ? new Date(Number(s.birth_date_epoch_millis)).toISOString().slice(0,10) : ""}"></td>
      <td><input type="tel" data-field="parent_phone" value="${planningText(s.parent_phone || "")}"></td>
      <td><button class="danger" data-action="removeRow" style="margin-top:0">Suppr.</button></td>
    </tr>`;
}

function renderEditStudents() {
  const body = document.getElementById("editStudentsBody");
  body.innerHTML = editStudents.map((s, i) => editStudentRowHtml(i, s)).join("");
  body.querySelectorAll('[data-action="removeRow"]').forEach(btn => {
    btn.addEventListener("click", (e) => {
      const index = parseInt(e.target.closest(".editRow").dataset.index, 10);
      const removed = editStudents[index];
      if (removed.id) editStudentsToDelete.push(removed.id);
      editStudents.splice(index, 1);
      renderEditStudents();
    });
  });
}

/**
 * "Modifier la classe" s'ouvre par-dessus la page, comme Reglages.
 *
 * Le panneau vivait dans le flux de l'onglet : on le decouvrait plus bas, apres avoir deroule, et
 * on perdait de vue la classe qu'on venait d'ouvrir. Le deplacer dans un voile evite de refaire
 * son balisage - le noeud garde ses identifiants et ses ecouteurs en changeant de parent.
 */
function fenetreEdition() {
  let voile = document.getElementById("editImportOverlay");
  if (voile) return voile;
  const panneau = document.getElementById("editImportPanel");
  if (!panneau) return null;

  voile = document.createElement("div");
  voile.className = "searchOverlay";
  voile.id = "editImportOverlay";
  const feuille = document.createElement("div");
  feuille.className = "searchSheet";
  voile.appendChild(feuille);
  panneau.parentNode.insertBefore(voile, panneau);
  feuille.appendChild(panneau);
  panneau.style.display = "block";
  panneau.style.boxShadow = "none";
  panneau.style.margin = "0";

  // Cliquer a cote ferme, comme partout ailleurs sur le site. Le clic sur la feuille elle-meme
  // ne doit rien fermer, sinon toute saisie deviendrait un piege.
  voile.addEventListener("click", e => { if (e.target === voile) fermerFenetreEdition(); });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && voile.classList.contains("open")) fermerFenetreEdition();
  });
  return voile;
}

function fermerFenetreEdition() {
  document.getElementById("editImportOverlay")?.classList.remove("open");
}

async function openEditImport(row) {
  editImportId = row.id;
  editStudentsToDelete = [];
  document.getElementById("editGrade").value = row.grade;
  updateClassDayChoice("editGrade", "editClassNumber", row.class_number);
  // Une classe deja nommee selon la convention garde son creneau ; les anciennes classes
  // numerotees restent sans choix, pour obliger a le preciser.
  const regleEdition = creneauxNommes(row.grade);
  if (regleEdition && new RegExp(`^${regleEdition.libelle}(?: EPPCS)? (${regleEdition.choix.join("|")}) — `).test(row.name || "")) {
    document.getElementById("editClassNumber").value = row.class_number;
  }
  document.getElementById("editSchoolYear").value = row.school_year;
  document.getElementById("editError").textContent = "";
  fenetreEdition()?.classList.add("open");
  document.getElementById("editStudentsBody").innerHTML = '<tr><td colspan="7" class="muted">Chargement...</td></tr>';
  if (modeHorsConnexion) {
    const lecture = await modeHorsConnexion.lire("students", {
      ou: e => e.class_id === row.id,
      trier: (a, b) => String(a.last_name || "").localeCompare(String(b.last_name || ""))
    });
    // Une copie : l'ecran modifie les fiches en place, et la copie locale ne doit pas bouger
    // avant l'enregistrement.
    editStudents = lecture.rows.map(e => ({ ...e }));
  } else {
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/students?class_id=eq.${row.id}&deleted=eq.false&select=*&order=last_name.asc`);
    editStudents = res.ok ? await res.json() : [];
  }
  // Les mails sont parfois importes apres la creation de la classe. On complete uniquement les
  // champs vides ; une valeur propre a la classe n'est jamais ecrasee.
  try {
    let repertoire = [];
    if (modeHorsConnexion) {
      repertoire = (await modeHorsConnexion.lire("unss_students", { ou: e => !e.deleted })).rows;
    } else {
      const lecture = await apiFetchAll(`${SUPABASE_URL}/rest/v1/unss_students?deleted=eq.false&select=last_name,first_name,birth_date_epoch_millis,student_email,parent_email`);
      if (lecture.ok) repertoire = lecture.rows;
    }
    editStudents = enrichirElevesClasseDepuisRepertoire(editStudents, repertoire);
  } catch { /* l'edition reste disponible si le repertoire est momentanement indisponible */ }
  renderEditStudents();
}

document.getElementById("closeEditBtn").addEventListener("click", () => {
  fermerFenetreEdition();
});

document.getElementById("addStudentBtn").addEventListener("click", () => {
  // Une ligne vide, sans identifiant : c'est ce qui la distingue d'un eleve deja enregistre
  // au moment de l'enregistrement.
  document.querySelectorAll("#editStudentsBody .editRow").forEach(tr => {
    const student = editStudents[parseInt(tr.dataset.index, 10)];
    tr.querySelectorAll("[data-field]").forEach(f => { student[f.dataset.field] = f.value.trim() || null; });
  });
  editStudents.push({ last_name: "", first_name: "", sex: "NON_PRECISE" });
  renderEditStudents();
  const lignes = document.querySelectorAll("#editStudentsBody .editRow");
  const derniere = lignes[lignes.length - 1];
  if (derniere) { derniere.scrollIntoView({ block: "center" }); derniere.querySelector("[data-field]")?.focus(); }
});

document.getElementById("saveEditBtn").addEventListener("click", async () => {
  const errorEl = document.getElementById("editError");
  errorEl.textContent = "";
  document.querySelectorAll("#editStudentsBody .editRow").forEach(tr => {
    const index = parseInt(tr.dataset.index, 10);
    const student = editStudents[index];
    tr.querySelectorAll("[data-field]").forEach(field => {
      student[field.dataset.field] = field.value.trim() || null;
    });
  });
  const now = new Date().toISOString();
  try {
    const grade = document.getElementById("editGrade").value;
    const classNumber = parseInt(document.getElementById("editClassNumber").value, 10);
    const modifications = {
      grade, class_number: classNumber,
      school_year: document.getElementById("editSchoolYear").value.trim(),
      name: creationClassName(grade, classNumber), updated_at: now
    };
    if (modeHorsConnexion) {
      // La fusion se fait champ par champ : on renvoie la fiche complete, sinon les colonnes
      // absentes seraient prises pour des effacements volontaires.
      const actuelle = (await modeHorsConnexion.lire("classes", { ou: c => c.id === editImportId })).rows[0] || {};
      await modeHorsConnexion.enregistrer("classes", editImportId, { ...actuelle, ...modifications });
    } else {
      const importRes = await apiFetch(`${SUPABASE_URL}/rest/v1/classes?id=eq.${editImportId}`, {
        method: "PATCH", body: JSON.stringify(modifications)
      });
      if (!importRes.ok) throw new Error("Échec de mise à jour de la classe.");
    }

    for (const id of editStudentsToDelete) {
      if (modeHorsConnexion) { await modeHorsConnexion.supprimer("students", id); continue; }
      await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${id}`, {
        method: "PATCH", body: JSON.stringify({ deleted: true, updated_at: now })
      });
    }
    const champs = s => ({
      last_name: s.last_name, first_name: s.first_name, sex: s.sex,
      eps_level: s.eps_level, student_email: s.student_email,
      parent1_email: s.parent1_email, parent2_email: s.parent2_email,
      birth_date_epoch_millis: s.birth_date ? Date.parse(s.birth_date + "T00:00:00Z") : null,
      parent_phone: s.parent_phone, extended_data_updated_at: now, updated_at: now
    });

    // Un eleve ajoute n'a pas encore d'identifiant : le mettre a jour comme les autres
    // n'aurait rien ecrit du tout. Il faut le creer.
    const nouveaux = editStudents.filter(s => !s.id && (s.last_name || s.first_name))
      .map(s => ({ id: crypto.randomUUID(), class_id: editImportId, user_id: session.user_id,
                   ...champs(s), deleted: false }));
    if (nouveaux.length) {
      if (modeHorsConnexion) {
        for (const eleve of nouveaux) await modeHorsConnexion.enregistrer("students", eleve.id, eleve);
      } else {
        const creationRes = await apiFetch(`${SUPABASE_URL}/rest/v1/students`, {
          method: "POST", body: JSON.stringify(nouveaux)
        });
        if (!creationRes.ok) throw new Error("Échec de l'ajout des nouveaux élèves.");
      }
    }
    for (const s of editStudents.filter(s => s.id)) {
      if (modeHorsConnexion) {
        await modeHorsConnexion.enregistrer("students", s.id, { ...s, ...champs(s) });
        continue;
      }
      await apiFetch(`${SUPABASE_URL}/rest/v1/students?id=eq.${s.id}`, {
        method: "PATCH", body: JSON.stringify(champs(s))
      });
    }
    fermerFenetreEdition();
    loadImports();
  } catch (e) {
    errorEl.textContent = e.message;
  }
});
