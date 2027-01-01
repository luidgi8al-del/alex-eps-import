/* ASLVH · créneaux AS (offre, vœux, inscriptions, e-mails de créneau).
 * Découpé de aslvh.js le 01/01/2027 sans changer le code : même portée globale,
 * chargé juste après aslvh.js (index.html). Les tests lisent l'ensemble via tests/aslvh-source.cjs. */

// ---- UNSS > Creneaux AS : l'offre d'activites parmi laquelle se formulent les voeux ----

function renderUnssSlotsTab() {
  const wrap = document.getElementById("unssList");
  let html = `<div style="display:flex; justify-content:flex-end; gap:8px; margin-bottom:10px">
    <button id="unssSlotsDownloadBtn" class="secondary" style="margin-top:0" ${unssSlots.length ? "" : "disabled"}>Téléchargement</button>
    <button id="unssSlotAddBtn" style="margin-top:0">Ajouter un créneau</button></div>`;

  if (unssSlots.length === 0) {
    html += `<div class="muted">Aucun créneau AS. Créez-en un : c'est parmi ces créneaux que
      les élèves formulent leurs trois voeux au moment de leur licence.</div>`;
  } else {
    html += unssSlots.map(slot => {
      const detail = [capitaliseJour(slot.day_of_week),
        [slot.start_time, slot.end_time].filter(Boolean).join(" - "),
        slot.location].filter(Boolean).join(" · ");
      const demandes = compterVoeux(slot.id);
      const places = slot.max_places ? ` / ${slot.max_places} places` : "";
      // La carte reste une entree simple vers la fiche de l'activite. Les actions detaillees
      // (eleves, bilan, export, e-mail) vivent dans cette fiche, pas en double sous chaque carte.
      const inscrits = creneauPorteTout ? elevesDuCreneau(slot.id).length : 0;
      return `<div class="as-slot-entry"><button class="as-slot-tile" data-slot="${slot.id}">
        <span class="as-sport-icon">${iconeActiviteAS(slot.activity_name)}</span>
        <span><strong>${unssText(slot.activity_name || "Créneau sans nom")}</strong>
        <small>⌖ ${unssText(slot.location || "Lieu non renseigné")} · ◷ ${unssText(detail) || "Horaire non renseigné"}</small>
        <small>👤 ${unssText(slot.responsible_teacher || "Professeur non attribué")}</small>
        <small>${inscrits} inscrit(s) · ${demandes} vœu(x)${places}</small></span><b>›</b></button></div>`;
    }).join("");
  }
  wrap.innerHTML = html;

  document.getElementById("unssSlotAddBtn").addEventListener("click", () => openUnssSlotPanel(null));
  document.getElementById("unssSlotsDownloadBtn").addEventListener("click", showAllSlotsExport);
  wrap.querySelectorAll("[data-slot]").forEach(el => {
    el.addEventListener("click", () => ouvrirFicheCreneau(unssSlots.find(x => x.id === el.dataset.slot)));
  });
  wrap.querySelectorAll("[data-slot-delete]").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      await supprimerCreneau(btn.dataset.slotDelete);
    });
  });
}

function iconeActiviteAS(nom) {
  const n = String(nom || "").toLowerCase();
  if (n.includes("bad")) return "🏸"; if (n.includes("basket")) return "🏀";
  if (n.includes("foot")) return "⚽"; if (n.includes("volley")) return "🏐";
  if (n.includes("escal")) return "🧗"; if (n.includes("natation") || n.includes("sauvetage")) return "🏊";
  if (n.includes("vélo") || n.includes("vtt") || n.includes("route")) return "🚴";
  if (n.includes("athl") || n.includes("course")) return "🏃"; if (n.includes("danse")) return "💃";
  if (n.includes("gym")) return "🤸"; if (n.includes("pad")) return "🎾"; if (n.includes("aquathlon")) return "🏊‍♂️";
  return "🏆";
}

function emailsAS(value) {
  return [...new Set(String(value || "").split(/[;,\s]+/).map(v => v.trim().toLowerCase())
    .filter(v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)))];
}

function lirePieceJointeAS(file) {
  if (!file) return Promise.resolve(null);
  const type = globalThis.EpsEmailAttachments?.typeOf(file);
  if (!type) throw new Error("Formats acceptés : PDF, PNG, JPEG, Word, Excel, PowerPoint ou LibreOffice.");
  if (file.size > 3 * 1024 * 1024) throw new Error("La pièce jointe ne doit pas dépasser 3 Mo.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Impossible de lire la pièce jointe."));
    reader.onload = () => resolve({ name: file.name, type, content: String(reader.result || "").split(",")[1] || "" });
    reader.readAsDataURL(file);
  });
}

/** Fenêtre d'envoi confidentiel aux inscrits d'un créneau. Le serveur relit lui-même le créneau
 * et ses inscriptions : le navigateur ne décide jamais seul des destinataires. */
function signatureProfesseurAS(value) {
  const nom = String(value || "").trim();
  if (!nom) return "Le professeur EPS";
  // Civilités confirmées par l'établissement, y compris si une ancienne saisie porte M.
  const sansTitre = nom.replace(/^(?:M\.?|Mme\.?|Mlle\.?|Monsieur|Madame|Mademoiselle)\s+/i, "");
  if (/(?:^|[\s.,;@-])(?:eisenmann|schmitt|thooris)(?:[a-z]?@|$|[\s.,;-])/i.test(sansTitre)) return `Mme ${sansTitre}`;
  if (/^(?:M\.?|Monsieur)\s+/i.test(nom)) return nom.replace(/^(?:M\.?|Monsieur)\s+/i, "M. ");
  if (/^(?:Mme\.?|Madame)\s+/i.test(nom)) return nom.replace(/^(?:Mme\.?|Madame)\s+/i, "Mme ");
  if (/^(?:Mlle\.?|Mademoiselle)\s+/i.test(nom)) return nom.replace(/^(?:Mlle\.?|Mademoiselle)\s+/i, "Mlle ");
  return `M. ${nom}`;
}

function allSlotsExportRows(slots = unssSlots) {
  return slots.filter(slot => !slot.deleted).map(slot => [
    slot.activity_name || "Activité non renseignée",
    slot.responsible_teacher ? signatureProfesseurAS(slot.responsible_teacher) : "Non attribué",
    capitaliseJour(slot.day_of_week) || "À préciser",
    heureEmailAS(slot.start_time) || "À préciser",
    heureEmailAS(slot.end_time) || "À préciser"
  ]);
}

function allSlotsStudentGroups(slots = unssSlots) {
  return slots.filter(slot => !slot.deleted).map(slot => ({
    slot,
    students: elevesDuCreneau(slot.id)
  }));
}

function asDownloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function allSlotsCsv(mode) {
  if (mode === "students") {
    const rows = [["Créneau", "Jour", "Horaire", "Nom", "Prénom", "Classe"]];
    allSlotsStudentGroups().forEach(({ slot, students }) => {
      const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
      if (!students.length) rows.push([slot.activity_name || "", capitaliseJour(slot.day_of_week), horaire, "Aucun élève inscrit", "", ""]);
      students.forEach(student => rows.push([
        slot.activity_name || "", capitaliseJour(slot.day_of_week), horaire,
        String(student.last_name || "").toUpperCase(), student.first_name || "",
        classeTableurAs(student)
      ]));
    });
    return { filename: "eleves-par-creneau-aslvh.csv", rows };
  }
  return { filename: "creneaux-professeurs-aslvh.csv", rows: [["Activité", "Professeur", "Jour", "Début", "Fin"], ...allSlotsExportRows()] };
}

function downloadAllSlotsCsv(mode) {
  const exportData = allSlotsCsv(mode);
  const csv = "\ufeff" + exportData.rows.map(row => row.map(celluleCsvAs).join(";")).join("\r\n");
  asDownloadBlob(new Blob([csv], { type:"text/csv;charset=utf-8" }), exportData.filename);
}

function asDirectoryRows({categories = [], studentMail = false, parentMail = false} = {}) {
  const wanted = new Set(categories.map(String));
  const students = unssStudents.filter(s => s.licensed && !s.deleted && (!wanted.size || wanted.has(String(s.category || s.sex || ""))));
  const headers = ["Nom", "Prénom", "Classe", "Catégorie"];
  if (studentMail) headers.push("Mail élève");
  if (parentMail) headers.push("Mail parent");
  const parent = s => [...new Set([s.parent_email, s.parent1_email, s.parent2_email].flatMap(v => String(v || "").split(/[;,\n]+/)).map(v => v.trim()).filter(Boolean))].join(" ; ");
  const rows = students.map(s => {
    const row = [String(s.last_name || "").toUpperCase(), s.first_name || "", classeTableurAs(s), unssCategoryLabel(s.category, s.sex)];
    if (studentMail) row.push(s.student_email || "");
    if (parentMail) row.push(parent(s));
    return row;
  });
  return {headers, rows, count: students.length};
}

function downloadAsDirectory(format, options) {
  const data = asDirectoryRows(options);
  if (format === "csv") {
    const csv = "\ufeff" + [data.headers, ...data.rows].map(row => row.map(celluleCsvAs).join(";")).join("\r\n");
    asDownloadBlob(new Blob([csv], {type:"text/csv;charset=utf-8"}), "eleves-aslvh-selection.csv");
    return;
  }
  const pages = [];
  for (let i = 0; i < Math.max(1, data.rows.length); i += 25) {
    const chunk = data.rows.slice(i, i + 25), lines = [
      {type:"title", values:["ASLVH · Élèves sélectionnés", `${data.count} élève(s)`]},
      {type:"head", values:data.headers},
      ...chunk.map(values => ({type:"student", values}))
    ];
    pages.push(lines);
  }
  const widths = data.headers.map((_, i) => i === 0 ? 120 : i === 1 ? 115 : i === 2 ? 100 : 90);
  const xs = []; widths.reduce((sum, width, i) => {xs[i] = 45 + sum; return sum + width;}, 0);
  const contents = pages.map(lines => {
    const text = (size, x, y, value) => `BT /F1 ${size} Tf ${x} ${y} Td (${asPdfText(value)}) Tj ET\\n`;
    let content = text(18, 42, 550, lines[0].values[0]) + text(9, 600, 550, lines[0].values[1]);
    let y = 520;
    lines.slice(1).forEach(line => {content += line.type === "head" ? `0.91 0.96 0.99 rg 36 ${y-6} 770 20 re f\\n` : `0.82 0.87 0.91 RG 36 ${y-6} 770 19 re S\\n`;line.values.forEach((v, i) => content += text(line.type === "head" ? 8 : 7, xs[i], y, String(v).slice(0, i >= 4 ? 30 : 19)));y -= 20;});
    return content;
  });
  asDownloadBlob(asPdfDocument(contents), "eleves-aslvh-selection.pdf");
}

function allSlotsPdfLines(mode) {
  if (mode === "students") {
    const lines = [];
    allSlotsStudentGroups().forEach(({ slot, students }) => {
      const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
      lines.push({ type: "slot", values: [slot.activity_name || "Créneau AS", `${capitaliseJour(slot.day_of_week)} · ${horaire}`] });
      lines.push({ type: "head", values: ["Nom", "Prénom", "Classe"] });
      if (!students.length) lines.push({ type: "empty", values: ["Aucun élève inscrit", "", ""] });
      students.forEach(student => lines.push({ type: "student", values: [
        String(student.last_name || "").toUpperCase(), student.first_name || "",
        student.division || student.school_class_label || student.class_label || ""
      ] }));
    });
    return lines;
  }
  return allSlotsExportRows().map(row => ({ type: "teacher", values: row }));
}

function allSlotsStudentPdfPages() {
  const pages = [[]];
  allSlotsStudentGroups().forEach(({ slot, students }) => {
    const horaire = [heureEmailAS(slot.start_time), heureEmailAS(slot.end_time)].filter(Boolean).join(" - ");
    const chunks = students.length
      ? Array.from({ length: Math.ceil(students.length / 18) }, (_, i) => students.slice(i * 18, (i + 1) * 18))
      : [[]];
    chunks.forEach((chunk, chunkIndex) => {
      const block = [
        { type: "slot", values: [`${slot.activity_name || "Créneau AS"}${chunkIndex ? " (suite)" : ""}`, `${capitaliseJour(slot.day_of_week)} · ${horaire}`] },
        { type: "head", values: ["Nom", "Prénom", "Classe"] },
        ...(chunk.length ? chunk.map(student => ({ type: "student", values: [
          String(student.last_name || "").toUpperCase(), student.first_name || "",
          student.division || student.school_class_label || student.class_label || ""
        ] })) : [{ type: "empty", values: ["Aucun élève inscrit", "", ""] }])
      ];
      let page = pages[pages.length - 1];
      if (page.length && page.length + block.length > 22) {
        page = [];
        pages.push(page);
      }
      page.push(...block);
    });
  });
  return pages;
}

function downloadAllSlotsPdf(mode) {
  const students = mode === "students";
  const titre = students ? "ASLVH · Élèves inscrits par créneau" : "ASLVH · Créneaux et professeurs";
  const lines = allSlotsPdfLines(mode);
  const perPage = 24;
  const blocs = students ? allSlotsStudentPdfPages()
    : (lines.length ? Array.from({ length: Math.ceil(lines.length / perPage) }, (_, i) => lines.slice(i * perPage, (i + 1) * perPage)) : [[]]);
  const pages = blocs.map((bloc, pageIndex) => {
    const texte = (taille, x, y, valeur) => `BT /F1 ${taille} Tf ${x} ${y} Td (${asPdfText(valeur)}) Tj ET\n`;
    let content = texte(20, 42, 545, titre);
    content += texte(9, 42, 525, `Édité le ${new Date().toLocaleDateString("fr-FR")} · page ${pageIndex + 1}/${blocs.length}`);
    if (!students) {
      const heads = ["Activité", "Professeur", "Jour", "Début", "Fin"], x = [42, 255, 430, 555, 640], max = [31, 25, 17, 11, 11];
      content += "0.91 0.96 0.99 rg 36 486 770 25 re f\n";
      heads.forEach((head, i) => { content += texte(9, x[i], 495, head); });
      bloc.forEach((line, rowIndex) => {
        const y = 469 - rowIndex * 19;
        content += `0.82 0.87 0.91 RG 36 ${y - 5} 770 19 re S\n`;
        line.values.forEach((value, i) => content += texte(8, x[i], y, String(value).slice(0, max[i])));
      });
    } else {
      const x = [56, 335, 570], max = [39, 31, 22];
      let y = 493;
      bloc.forEach(line => {
        if (line.type === "slot") {
          content += `0.04 0.49 0.79 rg 40 ${y - 6} 762 20 re f\n1 1 1 rg\n`;
          content += texte(10, 50, y, line.values[0]); content += texte(9, 430, y, line.values[1]);
        } else {
          if (line.type === "head") content += `0.91 0.96 0.99 rg 40 ${y - 6} 762 19 re f\n0.10 0.23 0.35 rg\n`;
          else content += `0.82 0.87 0.91 RG 40 ${y - 6} 762 19 re S\n0.10 0.23 0.35 rg\n`;
          line.values.forEach((value, i) => content += texte(line.type === "head" ? 9 : 8, x[i], y, String(value).slice(0, max[i])));
        }
        y -= 20;
      });
    }
    return content;
  });
  asDownloadBlob(asPdfDocument(pages), students ? "eleves-par-creneau-aslvh.pdf" : "creneaux-professeurs-aslvh.pdf");
}

async function showAllSlotsExport() {
  await assurerInscriptions().catch(() => {});
  const overlay = document.createElement("div");
  overlay.className = "unified-export-overlay";
  document.body.appendChild(overlay);
  const close = () => overlay.remove();
  const bindClose = () => {
    overlay.querySelectorAll("[data-close]").forEach(button => button.onclick = close);
    overlay.onclick = event => { if (event.target === overlay) close(); };
  };
  const chooseContent = () => {
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true" aria-label="Télécharger les créneaux AS"><header><div><h3>Télécharger</h3><p>Choisissez les informations à inclure</p></div><button data-close aria-label="Fermer">×</button></header><main>
      <button class="export-choice save" data-export-content="teachers"><b>👤</b><span><strong>Créneaux et professeurs</strong><small>Activité, professeur, jour et horaires</small></span><em>›</em></button>
      <button class="export-choice share" data-export-content="students"><b>♟</b><span><strong>Élèves par créneau</strong><small>Nom, prénom et classe de tous les élèves inscrits</small></span><em>›</em></button>
      <button class="export-cancel" data-close>Annuler</button></main></section>`;
    bindClose();
    overlay.querySelectorAll("[data-export-content]").forEach(button => button.onclick = () => button.dataset.exportContent === "students" ? chooseStudentSelection() : chooseFormat(button.dataset.exportContent));
  };
  const chooseStudentSelection = () => {
    const values = [...new Set(unssStudents.filter(s => s.licensed && !s.deleted).map(s => String(s.category || s.sex || "")).filter(Boolean))];
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true"><header><div><h3>Élèves ASLVH</h3><p>Choisissez les élèves et les informations à exporter</p></div><button data-close aria-label="Fermer">×</button></header><main><label class="as-export-all"><input type="checkbox" id="asExportAll" checked> Tous les élèves inscrits</label><fieldset class="as-export-categories"><legend>Catégories d’âge</legend>${values.map(value => `<label><input type="checkbox" data-as-category value="${unssText(value)}"><span>${unssText(unssCategoryLabel(value, value))}</span></label>`).join("") || '<span class="muted">Aucune catégorie disponible</span>'}</fieldset><label class="as-export-check"><input type="checkbox" id="asExportStudentMail"> Ajouter le mail élève</label><label class="as-export-check"><input type="checkbox" id="asExportParentMail"> Ajouter le mail parent</label><div class="as-export-selection-count" id="asExportSelectionCount"></div><div class="as-export-format-actions"><button type="button" class="export-choice save" data-directory-format="csv"><b>▦</b><span><strong>Excel</strong><small>Fichier CSV compatible Excel</small></span><em>›</em></button><button type="button" class="export-choice share" data-directory-format="pdf"><b>▤</b><span><strong>PDF</strong><small>Liste imprimable</small></span><em>›</em></button></div><button class="export-cancel" data-back>← Retour</button></main></section>`;
    bindClose();
    const all = overlay.querySelector('#asExportAll'), cats = [...overlay.querySelectorAll('[data-as-category]')], count = overlay.querySelector('#asExportSelectionCount');
    const refresh = () => {const selected = all.checked ? [] : cats.filter(c => c.checked).map(c => c.value);count.textContent = `${asDirectoryRows({categories:selected}).count} élève(s) sélectionné(s)`;};
    all.onchange = () => {cats.forEach(c => c.checked = false);refresh();}; cats.forEach(c => c.onchange = () => {all.checked = false;refresh();}); refresh();
    overlay.querySelector('[data-back]').onclick = chooseContent;
    overlay.querySelectorAll('[data-directory-format]').forEach(button => button.onclick = () => {const selected = all.checked ? [] : cats.filter(c => c.checked).map(c => c.value);if(!all.checked && !selected.length){count.textContent = 'Choisissez au moins une catégorie ou cochez tous les élèves.';return;}downloadAsDirectory(button.dataset.directoryFormat,{categories:selected,studentMail:overlay.querySelector('#asExportStudentMail').checked,parentMail:overlay.querySelector('#asExportParentMail').checked});close();});
  };
  const chooseFormat = mode => {
    const eleves = mode === "students";
    overlay.innerHTML = `<section class="unified-export-dialog" role="dialog" aria-modal="true"><header><div><h3>${eleves ? "Élèves par créneau" : "Créneaux et professeurs"}</h3><p>Choisissez le format du fichier</p></div><button data-close aria-label="Fermer">×</button></header><main>
      <button class="export-choice save" data-format="csv"><b>▦</b><span><strong>Excel</strong><small>Tableau CSV compatible Excel</small></span><em>›</em></button>
      <button class="export-choice share" data-format="pdf"><b>▤</b><span><strong>PDF</strong><small>Fichier téléchargé directement</small></span><em>›</em></button>
      <button class="export-cancel" data-back>← Retour</button></main></section>`;
    bindClose();
    overlay.querySelector("[data-back]").onclick = chooseContent;
    overlay.querySelector('[data-format="csv"]').onclick = () => { downloadAllSlotsCsv(mode); close(); };
    overlay.querySelector('[data-format="pdf"]').onclick = () => { downloadAllSlotsPdf(mode); close(); };
  };
  chooseContent();
}

function allSlotsPrintHtml(rows) {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Créneaux ASLVH</title><style>@page{size:A4 portrait;margin:14mm}body{font:12px Arial,sans-serif;color:#163a5f;margin:0}h1{font-size:24px;margin:0 0 8px}p{color:#526e83}table{width:100%;border-collapse:collapse;margin-top:20px;table-layout:fixed}th,td{padding:10px 8px;border:1px solid #ccdae5;text-align:left;overflow-wrap:anywhere}th{background:#eaf4fb}th:first-child{width:29%}th:nth-child(2){width:25%}tr{break-inside:avoid}thead{display:table-header-group}button{margin:20px 0;padding:12px;background:#087dca;color:white;border:0;border-radius:8px}@media print{button{display:none}}</style></head><body><h1>ASLVH · Créneaux des activités</h1><p>${rows.length} créneau(x) · Édité le ${new Date().toLocaleDateString("fr-FR")}</p><table><thead><tr>${["Activité", "Professeur", "Jour", "Début", "Fin"].map(value => `<th>${value}</th>`).join("")}</tr></thead><tbody>${rows.map(row => `<tr>${row.map(value => `<td>${unssText(value)}</td>`).join("")}</tr>`).join("")}</tbody></table><button onclick="print()">Enregistrer / imprimer en PDF</button></body></html>`;
}

function prenomEmailAS(value) {
  return String(value || "").trim().toLocaleLowerCase("fr-FR")
    .replace(/(^|[\s'’\-])([a-zà-öø-ÿ])/g, (_m, sep, lettre) => `${sep}${lettre.toLocaleUpperCase("fr-FR")}`);
}
function heureEmailAS(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(value || ""));
  return match ? `${Number(match[1])}h${match[2] === "00" ? "" : match[2]}` : String(value || "");
}
function ligneCreneauEmailAS(slot) {
  const jourBrut = String(slot?.day_of_week || "").trim().toLocaleLowerCase("fr-FR");
  const jour = jourBrut ? jourBrut.charAt(0).toLocaleUpperCase("fr-FR") + jourBrut.slice(1) : "Jour à préciser";
  const debut = heureEmailAS(slot?.start_time), fin = heureEmailAS(slot?.end_time);
  const horaire = debut && fin ? ` de ${debut} à ${fin}` : debut ? ` à ${debut}` : "";
  return `• ${String(slot?.activity_name || "Activité AS").trim()} — ${jour}${horaire}`;
}
function personnaliserEmailAS(texte, eleve, creneaux) {
  const prenom = prenomEmailAS(eleve?.first_name);
  const nom = String(eleve?.last_name || "").trim().toLocaleUpperCase("fr-FR");
  const classe = String(eleve?.division || eleve?.school_class_label || eleve?.class_label || "Classe non renseignée").trim();
  return String(texte || "").replaceAll("{prenom}", prenom).replaceAll("{nom}", nom)
    .replaceAll("{enfant}", `${nom} ${prenom}`.trim()).replaceAll("{classe}", classe)
    .replaceAll("{creneaux}", creneaux);
}

async function ouvrirEmailGlobalLicencies(rows) {
  await assurerInscriptions();
  // Une inscription dans plusieurs créneaux ne crée qu'un destinataire par élève.
  rows = [...new Map(rows.filter(e => !e.deleted).map(e => [String(e.id), e])).values()];
  const idsRetenus = new Set(unssInscriptions.map(i => i.student_id));
  const etatGmailOuverture = typeof gmailDraftState === "function" ? gmailDraftState() : { connected: false, email: "" };
  const gmailProfessionnelActif = Boolean(etatGmailOuverture.connected && etatGmailOuverture.email);
  if (!rows.length) {
    EpsDialog.alert("Aucun élève licencié à contacter.");
    return;
  }
  document.getElementById("asSlotEmailOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "asSlotEmailOverlay";
  overlay.className = "as-slot-email-overlay ui-modal-overlay open";
  overlay.innerHTML = `<section class="as-slot-email-dialog ui-modal" role="dialog" aria-modal="true" aria-labelledby="asGlobalEmailTitle">
    <header><div><small>LICENCES AS</small><h2 id="asGlobalEmailTitle">Contacter les licenciés AS</h2><p>Choisissez un message proposé ou rédigez librement le vôtre</p></div><button type="button" data-email-close aria-label="Fermer">×</button></header>
    <main>
      <details class="ui-accordion" id="asEmailReasonStep" open><summary><span>1. Raison et objet</span><small id="asEmailReasonChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <label>Raison du message<select id="asEmailReason">
          <option value="">Choisir une raison</option><option value="free">Raison libre</option><option value="cancelled">Annulation AS</option>
          <option value="missing_certificate">Document manquant — certificat médical</option><option value="missing_payment">Frais d’inscription manquants</option>
          <option value="confirmation">Confirmation d’inscription</option><option value="host_available">Hébergement</option>
        </select></label>
        <label>Objet du mail<input id="asEmailSubject" maxlength="180" placeholder="Objet de votre message"></label>
        <label id="asEmailCancelDateWrap" hidden>Date de la séance annulée<input id="asEmailCancelDate" type="date"><small>Cochez ensuite le ou les créneaux annulés à l’étape 2 : chaque élève ne recevra que le sien.</small></label>
        <button type="button" class="secondary" id="asEmailToRecipients">Continuer vers les destinataires</button>
      </div></details>
      <details class="ui-accordion" id="asEmailRecipients"><summary><span>2. Destinataires</span><small id="asEmailAudienceChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <p id="asEmailAutomaticRecipients" hidden></p>
        <label id="asEmailDestinationWrap">À qui envoyer ?<select id="asEmailDestination">
          <option value="">Choisir les destinataires</option><option value="students">Élèves</option><option value="parents_personalized">Parents</option>
          <option value="both">Élèves et parents</option><option value="manual">Choisir les élèves manuellement</option><option value="recent_retained">Nouvelles inscriptions depuis une date</option>
        </select></label>
        <div id="asEmailManualWrap" hidden>
          <label>Rechercher un élève<input id="asEmailManualSearch" type="search" placeholder="Nom, prénom ou classe"></label>
          <fieldset class="as-email-filter"><legend>Catégories d’âge</legend><div class="as-email-filter-options" id="asEmailCategoryFilters"></div></fieldset>
          <fieldset class="as-email-filter"><legend>Créneaux ASLVH</legend><div class="as-email-filter-options" id="asEmailSlotFilters"></div></fieldset>
          <p class="as-email-help">Plusieurs catégories et créneaux peuvent être cochés. La liste affiche les élèves correspondant aux deux filtres. Sans filtre, tous les licenciés sont affichés.</p>
          <label class="as-email-choice as-email-check-all"><input type="checkbox" id="asEmailManualAll"><span id="asEmailManualAllLabel">Cocher tous les élèves affichés</span></label>
          <button type="button" class="secondary" id="asEmailManualClear">Tout décocher</button>
          <p id="asEmailManualCount" aria-live="polite"></p>
          <div id="asEmailManualSelected" class="as-email-selected" aria-label="Élèves sélectionnés"></div>
          <p class="as-email-help">Les élèves cochés restent sélectionnés quand vous changez de filtre ou de recherche.</p>
          <div id="asEmailManualList"></div>
        </div>
        <label id="asEmailRecentSinceWrap" hidden>Inscrits à partir du<input id="asEmailRecentSince" type="date"><small>La date est incluse. Envoi aux élèves concernés et à leurs parents. Les anciennes inscriptions sans date d’origine connue sont exclues. Ce filtre ne vérifie pas si un message a déjà été envoyé.</small></label>
        <div class="as-email-recipient-summary" id="asEmailRecipientSummary"></div>
        <details><summary>Reprendre un envoi interrompu</summary><label>Premier élève à contacter<select id="asEmailResumeStudent"><option value="">Nouvel envoi — commencer au premier élève</option></select><small>Choisissez le premier élève qui n’a pas encore reçu le message. Il sera inclus dans la reprise.</small></label></details>
        <button type="button" class="secondary" id="asEmailToMessage">Continuer vers le message</button>
      </div></details>
      <details class="ui-accordion" id="asEmailMessageStep"><summary><span>3. Message</span><small id="asEmailTemplateChoice">Message proposé</small></summary><div class="as-email-section ui-accordion-body">
        <label>Modèle de message<select id="asEmailTemplate"><option value="suggested">Message proposé selon la raison</option><option value="short">Version courte</option><option value="reminder">Relance courtoise</option><option value="free">Message libre</option></select></label>
        <label>Message<textarea id="asEmailMessage" rows="9" maxlength="8000" placeholder="Écrivez votre message ici"></textarea></label>
        <p class="as-email-help">Les champs {nom}, {prenom}, {classe} et {creneaux} sont remplacés automatiquement pour chaque élève. Tous les modèles restent modifiables.</p>
      </div></details>
      <details class="ui-accordion" id="asEmailAttachmentStep"><summary>4. Pièces jointes facultatives</summary><div class="as-email-section ui-accordion-body"><label>PDF, images, Word, Excel, PowerPoint ou LibreOffice · 10 fichiers, 3 Mo au total<input id="asEmailAttachment" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.odt,.ods,.odp"></label></div></details>
      ${gmailProfessionnelActif ? `<details class="ui-accordion" id="asEmailGmailStep"><summary><span>5. Gmail professionnel</span><small id="asEmailGmailStatus">${unssText(etatGmailOuverture.email)}</small></summary><div class="as-email-section ui-accordion-body">
        <p>Commencez par un brouillon test. Après l’avoir envoyé depuis Gmail et vérifié sa réception, préparez la campagne par petits lots.</p>
        <label>Adresse du test<input id="asEmailGmailTestAddress" type="email" autocomplete="email" placeholder="Votre adresse Hotmail"></label>
        <button type="button" class="secondary" id="asEmailGmailTest">Créer un brouillon test</button>
        <label>Nombre maximum de brouillons à préparer maintenant<select id="asEmailGmailBatchSize"><option value="10">10 brouillons</option><option value="20" selected>20 brouillons</option><option value="50">50 brouillons</option></select></label>
        <p class="as-email-help">Créer un brouillon ne l’envoie pas. Vous gardez le contrôle depuis votre boîte Gmail professionnelle.</p>
      </div></details>` : ""}
      <div class="as-email-result" id="asEmailResult"></div>
    </main>
    <footer><button type="button" class="secondary" data-email-close>Annuler</button>${gmailProfessionnelActif ? '<button type="button" class="secondary" id="asEmailGmailDrafts" disabled>Préparer dans Gmail</button><button type="button" id="asEmailSend" disabled>Envoyer avec le compte AS</button>' : '<button type="button" id="asEmailSend" disabled>Envoyer</button>'}</footer>
  </section>`;
  document.body.appendChild(overlay);

  const nomProfil = typeof loadPrefs === "function" ? loadPrefs().teacherName : "";
  const professeur = signatureProfesseurAS(nomProfil || session?.email?.split("@")[0]);
  const raison = () => overlay.querySelector("#asEmailReason").value;
  const raisonsAutomatiques = new Set(["missing_certificate", "missing_payment", "host_available"]);
  const destination = () => overlay.querySelector("#asEmailDestination").value;
  const choixEleves = () => ["students", "parents_personalized", "both", "manual"].includes(destination());
  const audience = () => raisonsAutomatiques.has(raison()) || ["manual", "recent_retained"].includes(destination()) ? "both" : destination();
  const filtre = () => !raison() ? "" : raisonsAutomatiques.has(raison()) ? raison() : choixEleves() ? "manual" : destination() === "recent_retained" ? "recent_retained" : "";
  const dateInscriptionDepuis = () => overlay.querySelector("#asEmailRecentSince")?.value || "";
  const inscriptionDepuisIso = () => dateInscriptionDepuis() ? new Date(`${dateInscriptionDepuis()}T00:00:00`).toISOString() : "";
  const modeleMessage = () => overlay.querySelector("#asEmailTemplate").value;
  // Annulation depuis E-mail : la date et les créneaux annulés sont demandés, comme depuis le
  // créneau, et le message ne part jamais avec un trou à remplir entre crochets (17/12/2026).
  const dateAnnulee = () => overlay.querySelector("#asEmailCancelDate")?.value || "";
  const dateAnnuleeTexte = () => dateAnnulee() ? new Date(`${dateAnnulee()}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "[date de la séance]";
  let dateAnnuleeAffichee = "[date de la séance]";
  const reprendreEleveId = () => String(overlay.querySelector("#asEmailResumeStudent")?.value || "");
  const testEmailInput = overlay.querySelector("#asEmailGmailTestAddress");
  if (testEmailInput) testEmailInput.value = localStorage.getItem("eps_gmail_test_address") || "";
  const piecesJointes = EpsEmailAttachments.mount(overlay,{onChange:()=>selectionModifiee()});
  let envoiEnCours = false;
  let envoiTermine = false;
  let brouillonsGmailPrepares = [];
  let campagneHistoriqueGmail = "";
  let livraisonsGmailConfirmees = [];
  const selectionManuelle = new Set();
  const categoriesSelectionnees = new Set(), creneauxSelectionnes = new Set();
  const categoriesEmail = [
    ["BF", "BENJAMIN", "F", "Benjamines"], ["BG", "BENJAMIN", "M", "Benjamins"],
    ["MF", "MINIME", "F", "Minimes filles"], ["MG", "MINIME", "M", "Minimes garçons"],
    ["CF", "CADET", "F", "Cadettes"], ["CG", "CADET", "M", "Cadets"],
    ["JF", "JUNIOR", "F", "Juniores"], ["JG", "JUNIOR", "M", "Juniors"],
    ["SF", "SENIOR", "F", "Seniors filles"], ["SG", "SENIOR", "M", "Seniors garçons"]
  ];
  const categorieEmail = e => categoriesEmail.find(c => c[1] === String(e.category || "").toUpperCase() && c[2] === normalizeSex(e.sex))?.[0] || "unknown";
  const creneauxEmail = unssSlots.filter(s => !s.deleted && s.active !== false)
    .sort((a, b) => unssSlotLabel(a).localeCompare(unssSlotLabel(b), "fr"));
  const idsCreneauxEmail = new Set(creneauxEmail.map(s => String(s.id)));
  const inscriptionsEmail = unssInscriptions.filter(i => !i.deleted && idsCreneauxEmail.has(String(i.slot_id)));
  const creneauxParEleveEmail = new Map();
  const libellesCreneauxEmail = new Map(creneauxEmail.map(s => [String(s.id), unssSlotLabel(s)]));
  inscriptionsEmail.forEach(i => {
    const id = String(i.student_id);
    if (!creneauxParEleveEmail.has(id)) creneauxParEleveEmail.set(id, new Set());
    creneauxParEleveEmail.get(id).add(String(i.slot_id));
  });
  const casesFiltres = (id, options, attr) => {
    overlay.querySelector(id).innerHTML = `<button type="button" class="secondary" data-email-filter-all="${attr}" aria-pressed="true">${attr === "category" ? "Toutes" : "Tous"}</button>` + options.map(([value, label, title]) =>
      `<label><input type="checkbox" data-email-${attr}="${unssText(value)}"><span>${unssText(label)}${title ? `<small>${unssText(title)}</small>` : ""}</span></label>`).join("");
  };
  casesFiltres("#asEmailCategoryFilters", [...categoriesEmail.filter(c => !c[0].startsWith("S") || rows.some(e => categorieEmail(e) === c[0])).map(c => [c[0], c[0], c[3]]),
    ...(rows.some(e => categorieEmail(e) === "unknown") ? [["unknown", "Non renseignée", "Catégorie ou sexe manquant"]] : [])], "category");
  casesFiltres("#asEmailSlotFilters", creneauxEmail.map(s => [String(s.id), unssSlotLabel(s)]), "slot");
  const verrouillerDestinataires = bloque => { piecesJointes.lock(bloque);overlay.querySelectorAll('#asEmailReasonStep input, #asEmailReasonStep select, #asEmailReasonStep button, #asEmailRecipients input, #asEmailRecipients select, #asEmailRecipients button').forEach(el => el.disabled = bloque);};
  const normaliserRechercheAS = texte => String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr");
  const elevesVisibles = () => {
    const recherche = normaliserRechercheAS(overlay.querySelector("#asEmailManualSearch").value);
    const inscrits = new Set(inscriptionsEmail.filter(i => creneauxSelectionnes.has(String(i.slot_id))).map(i => String(i.student_id)));
    return rows.filter(e => (!categoriesSelectionnees.size || categoriesSelectionnees.has(categorieEmail(e))) &&
      (!creneauxSelectionnes.size || inscrits.has(String(e.id))) &&
      normaliserRechercheAS(`${e.last_name} ${e.first_name} ${e.division || ""}`).includes(recherche))
      .sort((a, b) => `${a.last_name} ${a.first_name}`.localeCompare(`${b.last_name} ${b.first_name}`, "fr"));
  };
  const afficherSelectionManuelle = () => {
    const visibles = elevesVisibles();
    overlay.querySelector("#asEmailManualList").innerHTML = visibles.length ? visibles.map(e =>
      `<label class="as-email-choice"><input type="checkbox" data-manual-student="${unssText(String(e.id))}" ${selectionManuelle.has(String(e.id)) ? "checked" : ""}><span><b>${unssText(e.last_name)} ${unssText(e.first_name)}</b><small>${unssText(e.division || "Classe non renseignée")} · ${unssText(unssCategoryLabel(e.category, normalizeSex(e.sex)) || "Catégorie non renseignée")}</small><small>${unssText([...(creneauxParEleveEmail.get(String(e.id)) || [])].map(id => libellesCreneauxEmail.get(id)).join(" · ") || "Aucun créneau actif")}</small></span></label>`).join("") : "<p>Aucun élève trouvé pour ces filtres.</p>";
    const coches = visibles.filter(e => selectionManuelle.has(String(e.id))).length;
    const tous = overlay.querySelector("#asEmailManualAll");
    tous.checked = visibles.length > 0 && coches === visibles.length;
    tous.indeterminate = coches > 0 && coches < visibles.length;
    tous.disabled = envoiEnCours || !visibles.length;
    overlay.querySelector("#asEmailManualAllLabel").textContent = `Cocher tous les élèves affichés (${visibles.length})`;
    overlay.querySelector("#asEmailManualCount").textContent = `${selectionManuelle.size} élève(s) coché(s) au total · ${visibles.length} affiché(s) · ${selectionManuelle.size - coches} sélectionné(s) hors de cette liste`;
    overlay.querySelector("#asEmailManualSelected").innerHTML = rows.filter(e => selectionManuelle.has(String(e.id))).map(e =>
      `<button type="button" class="secondary" data-email-remove="${unssText(String(e.id))}" aria-label="Retirer ${unssText(`${e.last_name} ${e.first_name}`)}">${unssText(e.last_name)} ${unssText(e.first_name)} ×</button>`).join("");
  };
  const elevesFiltres = () => {
    if (filtre() === "all_licensed") return rows;
    if (filtre() === "manual") return rows.filter(e => selectionManuelle.has(String(e.id)));
    if (filtre() === "all_retained") return rows.filter(e => idsRetenus.has(e.id));
    if (filtre() === "recent_retained") {
      if (!dateInscriptionDepuis()) return [];
      const debut = new Date(`${dateInscriptionDepuis()}T00:00:00`).getTime();
      const idsRecents = new Set(unssInscriptions.filter(inscription => {
        const date = Date.parse(inscription.enrolled_at || "");
        return !inscription.deleted && unssSlots.some(slot => slot.id === inscription.slot_id && slot.active !== false && !slot.deleted) && Number.isFinite(date) && date >= debut;
      }).map(inscription => String(inscription.student_id)));
      return rows.filter(e => idsRecents.has(String(e.id)));
    }
    if (filtre() === "missing_certificate") return rows.filter(e => e.medical_certificate_missing);
    if (filtre() === "missing_payment") return rows.filter(e => e.payment_missing);
    if (filtre() === "host_available") return rows.filter(e => e.host_available);
    return [];
  };
  const compteur = mode => {
    let nombre = 0, manquants = 0;
    elevesFiltres().forEach(e => {
      const mailsEleve = emailsAS(e.student_email), mailsParent = emailsAS(e.parent_email);
      const mails = mode === "students" ? mailsEleve : mode === "parents_personalized" ? mailsParent : [...mailsEleve, ...mailsParent];
      if (!mails.length) manquants++; else nombre += new Set(mails).size;
    });
    return { nombre, manquants };
  };
  const remplirMessage = (majObjet = false) => {
    if (!raison()) return;
    const famille = audience() === "parents_personalized";
    let objet = "Information – Association sportive";
    let message = `Bonjour,\n\nCe message concerne {nom} {prenom}, classe {classe}.\n\n[Votre message]\n\nCordialement,\n${professeur}`;
    if (raison() === "confirmation") {
      objet = "Confirmation de vos inscriptions à l’AS";
      message = famille
        ? `Bonjour,\n\nVotre enfant {nom} {prenom}, classe {classe}, est retenu(e) dans les activités suivantes :\n\n{creneaux}\n\nCordialement,\n${professeur}`
        : `Bonjour,\n\nNous vous confirmons que {nom} {prenom}, classe {classe}, est retenu(e) dans les activités suivantes :\n\n{creneaux}\n\nCordialement,\n${professeur}`;
    } else if (raison() === "missing_certificate") {
      objet = "Dossier AS – certificat médical manquant";
      message = `Bonjour,\n\nLe certificat médical de {nom} {prenom}, classe {classe}, est indiqué comme manquant dans son dossier AS.\n\nMerci de nous le transmettre afin de compléter le dossier.\n\nCordialement,\n${professeur}`;
    } else if (raison() === "missing_payment") {
      objet = "Dossier AS – paiement à régulariser";
      message = `Bonjour,\n\nLe paiement de l’inscription AS de {nom} {prenom}, classe {classe}, est indiqué comme manquant.\n\nMerci de régulariser la situation ou de nous signaler si le règlement a déjà été remis.\n\nCordialement,\n${professeur}`;
    } else if (raison() === "host_available") {
      objet = "Hébergement – Association sportive";
      message = `Bonjour,\n\nVous avez indiqué pouvoir héberger dans le cadre de l’association sportive pour {nom} {prenom}, classe {classe}.\n\n[Précisez ici votre demande concernant l’hébergement.]\n\nCordialement,\n${professeur}`;
    }
    if (raison() === "cancelled") {
      objet = `Annulation d’une séance AS – ${dateAnnuleeTexte()}`;
      message = `Bonjour,\n\nLa séance AS du ${dateAnnuleeTexte()} est annulée pour {nom} {prenom}, classe {classe} :\n\n{creneaux}\n\nCordialement,\n${professeur}`;
    }
    if (majObjet) overlay.querySelector("#asEmailSubject").value = raison() === "free" ? "" : objet;
    if (modeleMessage() === "free") { overlay.querySelector("#asEmailMessage").value = ""; return; }
    if (modeleMessage() === "short") {
      const textes = {
        confirmation: "L’inscription de {nom} {prenom} est confirmée pour :\n{creneaux}",
        cancelled: `La séance AS du ${dateAnnuleeTexte()} est annulée :\n{creneaux}`,
        missing_certificate: "Le certificat médical de {nom} {prenom} manque au dossier AS. Merci de nous le transmettre.",
        missing_payment: "Les frais d’inscription AS de {nom} {prenom} restent à régulariser. Merci de nous contacter si le règlement a déjà été effectué.",
        host_available: "Vous avez proposé un hébergement pour l’AS. [Précisez les dates et les modalités à confirmer.]",
        free: "[Votre message concernant {nom} {prenom}]"
      };
      message = `Bonjour,\n\n${textes[raison()]}\n\nCordialement,\n${professeur}`;
    } else if (modeleMessage() === "reminder") {
      message = message.replace("Bonjour,", "Bonjour,\n\nNous revenons vers vous concernant notre précédent message.");
    }
    overlay.querySelector("#asEmailMessage").value = message;
    dateAnnuleeAffichee = dateAnnuleeTexte();
  };
  const elevesHorsCreneauxAnnules = () => elevesFiltres().filter(e => ![...(creneauxParEleveEmail.get(String(e.id)) || [])].some(id => creneauxSelectionnes.has(id)));
  const problemeAvantEnvoi = (objet, message) => {
    if (raison() === "cancelled") {
      if (!dateAnnulee()) { ouvrirEtape("asEmailReasonStep"); return "Choisissez la date de la séance annulée (étape 1)."; }
      if (!choixEleves() || !creneauxSelectionnes.size) { ouvrirEtape("asEmailRecipients"); return "Cochez le ou les créneaux annulés dans « Créneaux ASLVH » (étape 2), puis les élèves."; }
      const hors = elevesHorsCreneauxAnnules();
      if (hors.length) { ouvrirEtape("asEmailRecipients"); return `${hors.length} élève(s) coché(s) ne sont dans aucun créneau annulé : ${hors.slice(0, 4).map(e => `${e.last_name} ${e.first_name}`).join(", ")}${hors.length > 4 ? "…" : ""}. Décochez-les.`; }
    }
    const reste = `${objet}\n${message}`.match(/\[[^\]\n]{1,80}\]/)?.[0];
    if (reste) { ouvrirEtape(objet.includes(reste) ? "asEmailReasonStep" : "asEmailMessageStep"); return `Remplacez « ${reste} » dans ${objet.includes(reste) ? "l’objet" : "le message"} avant l’envoi.`; }
    return "";
  };
  const creneauxAnnules = () => raison() === "cancelled" ? [...creneauxSelectionnes] : undefined;
  const actualiser = () => {
    if (envoiTermine) return;
    overlay.querySelector("#asEmailAudienceChoice").textContent = raisonsAutomatiques.has(raison()) ? "Automatique · élèves et parents" : ({students:"Élèves",parents_personalized:"Parents",both:"Élèves et parents",manual:"Sélection manuelle",recent_retained:"Depuis une date"}[destination()] || "À choisir");
    const c = compteur(audience());
    const lots = Math.ceil(c.nombre / 100);
    const dateRecentRequise = filtre() === "recent_retained" && !dateInscriptionDepuis();
    overlay.querySelector("#asEmailRecipientSummary").innerHTML = dateRecentRequise
      ? `<span>Choisissez la date de début des nouvelles inscriptions.</span>`
      : filtre() && audience()
      ? `<b>${elevesFiltres().length} élève(s) sélectionné(s) · ${c.nombre} e-mail(s)</b>${!elevesFiltres().length ? '<span>Aucun destinataire. Choisissez les élèves manuellement ou changez de filtre.</span>' : `<span>${lots} lot(s) de 100 maximum seront envoyés successivement.</span>${c.manquants ? `<span>${c.manquants} élève(s) sans adresse adaptée.</span>` : `<span class="ok">Toutes les adresses nécessaires sont renseignées.</span>`}`}`
      : `<span>Choisissez le groupe à contacter et les adresses utilisées.</span>`;
    overlay.querySelector("#asEmailSend").disabled = !filtre() || dateRecentRequise || !c.nombre;
    const boutonBrouillons = overlay.querySelector("#asEmailGmailDrafts");
    const boutonTestGmail = overlay.querySelector("#asEmailGmailTest");
    if (boutonBrouillons) boutonBrouillons.disabled = !filtre() || dateRecentRequise || !c.nombre;
    if (boutonTestGmail) boutonTestGmail.disabled = !filtre() || dateRecentRequise || !c.nombre;
    const selectReprise = overlay.querySelector("#asEmailResumeStudent");
    const choixActuel = selectReprise.value;
    const elevesOrdonnes = [...elevesFiltres()].sort((a, b) =>
      `${a.last_name || ""} ${a.first_name || ""}`.localeCompare(`${b.last_name || ""} ${b.first_name || ""}`, "fr"));
    selectReprise.innerHTML = `<option value="">Nouvel envoi — commencer au premier élève</option>${elevesOrdonnes.map(e =>
      `<option value="${unssText(e.id)}">Reprendre à partir de ${unssText(String(e.last_name || "").toLocaleUpperCase("fr-FR"))} ${unssText(e.first_name || "")}${e.division ? ` · ${unssText(e.division)}` : ""}</option>`).join("")}`;
    if ([...selectReprise.options].some(option => option.value === choixActuel)) selectReprise.value = choixActuel;
  };
  const libelles = { students: "Élèves", parents_personalized: "Familles", both: "Élèves + familles" };
  const libellesFiltres = { all_licensed: "Tous les licenciés", manual: "Sélection manuelle", all_retained: "Inscriptions confirmées", recent_retained: "Nouvelles inscriptions", missing_certificate: "Certificat manquant", missing_payment: "Paiement manquant", host_available: "Peuvent héberger" };
  const selectionModifiee = () => {
    overlay.querySelector("#asEmailResumeStudent").value = "";
    if (brouillonsGmailPrepares.length) {
      brouillonsGmailPrepares = [];
      overlay.querySelector("#asEmailResult").textContent = "Sélection modifiée : préparez un nouveau lot. Les anciens brouillons restent dans Gmail mais ne seront pas envoyés depuis cette fenêtre.";
    }
    actualiser();
  };
  overlay.querySelector("#asEmailManualSearch").oninput = afficherSelectionManuelle;
  for (const [attr, selected] of [["category", categoriesSelectionnees], ["slot", creneauxSelectionnes]]) {
    const container = overlay.querySelector(attr === "category" ? "#asEmailCategoryFilters" : "#asEmailSlotFilters");
    container.onchange = event => {
      const value = event.target.getAttribute(`data-email-${attr}`);
      if (value === null || envoiEnCours) return;
      if (event.target.checked) selected.add(value); else selected.delete(value);
      container.querySelector("button").setAttribute("aria-pressed", String(!selected.size));
      afficherSelectionManuelle();
    };
    container.querySelector("button").onclick = () => {
      if (envoiEnCours) return;
      selected.clear(); container.querySelectorAll("input").forEach(input => input.checked = false);
      container.querySelector("button").setAttribute("aria-pressed", "true"); afficherSelectionManuelle();
    };
  }
  overlay.querySelector("#asEmailManualAll").onchange = event => {
    if (envoiEnCours) return;
    elevesVisibles().forEach(e => event.target.checked ? selectionManuelle.add(String(e.id)) : selectionManuelle.delete(String(e.id)));
    selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualSelected").onclick = event => {
    const button = event.target.closest("[data-email-remove]");
    if (!button || envoiEnCours) return;
    selectionManuelle.delete(button.dataset.emailRemove); selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualList").onchange = event => {
    const id = event.target.dataset.manualStudent;
    if (!id || envoiEnCours) return;
    if (event.target.checked) selectionManuelle.add(id); else selectionManuelle.delete(id);
    selectionModifiee(); afficherSelectionManuelle();
  };
  overlay.querySelector("#asEmailManualClear").onclick = () => {
    if (envoiEnCours) return;
    selectionManuelle.clear(); selectionModifiee(); afficherSelectionManuelle();
  };
  const fermerEmail = () => { if (!envoiEnCours) overlay.remove(); };
  overlay.querySelectorAll("[data-email-close]").forEach(b => b.onclick = fermerEmail);
  overlay.onclick = e => { if (e.target === overlay) fermerEmail(); };
  const ouvrirEtape = id => {
    overlay.querySelectorAll("main > details.ui-accordion").forEach(el => el.open = el.id === id);
  };
  overlay.querySelectorAll("main > details.ui-accordion").forEach(el => el.addEventListener("toggle", () => {
    if (el.open) overlay.querySelectorAll("main > details.ui-accordion").forEach(autre => { if (autre !== el) autre.open = false; });
  }));
  const adapterDestinataires = () => {
    const automatique = raisonsAutomatiques.has(raison());
    overlay.querySelector("#asEmailDestinationWrap").hidden = automatique;
    overlay.querySelector("#asEmailDestination").disabled = automatique || !raison();
    const explications = {
      missing_certificate: "Sélection automatique : élèves dont le certificat médical est manquant, et leurs parents.",
      missing_payment: "Sélection automatique : élèves dont les frais d’inscription sont manquants, et leurs parents.",
      host_available: "Sélection automatique : élèves ayant répondu Oui pour l’hébergement, et leurs parents."
    };
    overlay.querySelector("#asEmailAutomaticRecipients").hidden = !automatique;
    overlay.querySelector("#asEmailAutomaticRecipients").textContent = explications[raison()] || "";
    overlay.querySelector("#asEmailManualWrap").hidden = automatique || !choixEleves();
    overlay.querySelector("#asEmailRecentSinceWrap").hidden = automatique || destination() !== "recent_retained";
    overlay.querySelector("#asEmailCancelDateWrap").hidden = raison() !== "cancelled";
    if (!automatique && choixEleves()) afficherSelectionManuelle();
    selectionModifiee();
  };
  overlay.querySelector("#asEmailReason").onchange = () => {
    overlay.querySelector("#asEmailReasonChoice").textContent = overlay.querySelector("#asEmailReason").selectedOptions[0].textContent;
    overlay.querySelector("#asEmailTemplate").value = raison() === "free" ? "free" : "suggested";
    overlay.querySelector("#asEmailTemplateChoice").textContent = raison() === "free" ? "Message libre" : "Message proposé";
    remplirMessage(true); adapterDestinataires();
  };
  overlay.querySelector("#asEmailDestination").onchange = adapterDestinataires;
  overlay.querySelector("#asEmailRecentSince").onchange = selectionModifiee;
  overlay.querySelector("#asEmailCancelDate").onchange = () => {
    const nouvelle = dateAnnuleeTexte();
    for (const id of ["#asEmailSubject", "#asEmailMessage"]) {
      const champ = overlay.querySelector(id);
      if (champ.value.includes(dateAnnuleeAffichee)) champ.value = champ.value.replaceAll(dateAnnuleeAffichee, nouvelle);
    }
    dateAnnuleeAffichee = nouvelle;
    selectionModifiee();
  };
  overlay.querySelector("#asEmailToRecipients").onclick = () => {
    if (!raison()) { overlay.querySelector("#asEmailReason").focus(); return; }
    ouvrirEtape("asEmailRecipients");
  };
  overlay.querySelector("#asEmailToMessage").onclick = () => ouvrirEtape("asEmailMessageStep");
  overlay.querySelector("#asEmailTemplate").onchange = () => {
    overlay.querySelector("#asEmailTemplateChoice").textContent = overlay.querySelector("#asEmailTemplate").selectedOptions[0].textContent;
    remplirMessage(); selectionModifiee();
  };
  adapterDestinataires();

  const construireBrouillons = (adresseTest = "") => {
    const objet = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    const slotsParEleve = new Map();
    unssInscriptions.forEach(inscription => {
      const slot = unssSlots.find(item => String(item.id) === String(inscription.slot_id));
      if (!slot || slot.deleted) return;
      const cle = String(inscription.student_id), liste = slotsParEleve.get(cle) || [];
      if (!liste.some(item => String(item.id) === String(slot.id))) liste.push(slot);
      slotsParEleve.set(cle, liste);
    });
    const livraisons = [], deja = new Set();
    const eleves = [...elevesFiltres()].sort((a, b) => `${a.last_name || ""}|${a.first_name || ""}|${a.id}`.localeCompare(`${b.last_name || ""}|${b.first_name || ""}|${b.id}`, "fr"));
    const source = adresseTest ? eleves.slice(0, 1) : eleves;
    source.forEach(eleve => {
      const focus = creneauxAnnules();
      const lignes = (slotsParEleve.get(String(eleve.id)) || []).filter(slot => !focus || focus.includes(String(slot.id))).sort((a, b) => ligneCreneauEmailAS(a).localeCompare(ligneCreneauEmailAS(b), "fr")).map(ligneCreneauEmailAS).join("\n");
      const destinataires = adresseTest ? [adresseTest] : audience() === "students" ? emailsAS(eleve.student_email) : audience() === "parents_personalized" ? emailsAS(eleve.parent_email) : [...emailsAS(eleve.student_email), ...emailsAS(eleve.parent_email)];
      destinataires.forEach(to => {
        const cle = `${eleve.id}|${String(to).toLowerCase()}`;
        if (deja.has(cle)) return;
        deja.add(cle);
        livraisons.push({
          to, studentId: String(eleve.id), studentName: `${String(eleve.last_name || "").toLocaleUpperCase("fr-FR")} ${prenomEmailAS(eleve.first_name)}`.trim(),
          division: String(eleve.division || ""),
          recipientType: emailsAS(eleve.student_email).includes(String(to).toLowerCase()) ? "student" : "parent",
          subject: personnaliserEmailAS(objet, eleve, lignes), message: personnaliserEmailAS(message, eleve, lignes)
        });
      });
    });
    if (adresseTest) return livraisons;
    const reprise = reprendreEleveId();
    if (!reprise) return livraisons;
    const index = livraisons.findIndex(item => item.studentId === reprise);
    return index >= 0 ? livraisons.slice(index) : [];
  };
  const verifierCompteGmail = async () => {
    const state = await ensureGmailProfessional();
    const attendu = String((typeof loadPrefs === "function" ? loadPrefs().proEmail : "") || "").trim().toLowerCase();
    if (attendu && state.email !== attendu && !(await EpsDialog.confirm(`Le compte Gmail connecté est ${state.email}, alors que le profil enseignant indique ${attendu}. Continuer avec ${state.email} ?`))) throw Error("Choisissez votre compte Gmail professionnel.");
    overlay.querySelector("#asEmailGmailStatus").textContent = state.email;
    return state;
  };
  const afficherAccesBrouillons = (texte, proposerEnvoi = false) => {
    const resultat = overlay.querySelector("#asEmailResult");
    resultat.innerHTML = `<b>${unssText(texte)}</b><button type="button" class="secondary" id="asOpenGmailDrafts">Ouvrir les brouillons Gmail</button>${proposerEnvoi ? '<button type="button" id="asSendPreparedGmailDrafts">Envoyer ce lot avec Gmail professionnel</button><span>Vérifiez d’abord les brouillons. L’envoi du lot demandera une nouvelle confirmation.</span>' : ""}`;
    resultat.querySelector("#asOpenGmailDrafts").onclick = openConnectedGmailDrafts;
    if (proposerEnvoi) resultat.querySelector("#asSendPreparedGmailDrafts").onclick = envoyerLotGmailPrepare;
  };
  const boutonTestGmail = overlay.querySelector("#asEmailGmailTest");
  if (boutonTestGmail) boutonTestGmail.onclick = async () => {
    const bouton = overlay.querySelector("#asEmailGmailTest"), resultat = overlay.querySelector("#asEmailResult");
    if (!testEmailInput.reportValidity() || !testEmailInput.value.trim()) return;
    if (!overlay.querySelector("#asEmailSubject").value.trim() || !overlay.querySelector("#asEmailMessage").value.trim()) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const problemeTest = problemeAvantEnvoi(overlay.querySelector("#asEmailSubject").value, overlay.querySelector("#asEmailMessage").value);
    if (problemeTest) { resultat.textContent = problemeTest; return; }
    localStorage.setItem("eps_gmail_test_address", testEmailInput.value.trim());
    bouton.disabled = true; resultat.textContent = "Connexion à Gmail et création du brouillon test…";
    try {
      const state = await verifierCompteGmail();
      const livraison = construireBrouillons(testEmailInput.value.trim())[0];
      if (!livraison) throw Error("Aucun élève ne correspond au groupe choisi.");
      livraison.attachments = await piecesJointes.read();
      await createGmailDraft(livraison);
      afficherAccesBrouillons(`Brouillon test créé dans ${state.email}. Ouvrez Gmail, envoyez-le puis vérifiez sa réception avant de poursuivre.`);
    } catch (error) { resultat.innerHTML = `<span class="error">${unssText(error.message || "Création du brouillon impossible.")}</span>`; }
    finally { bouton.disabled = false; }
  };
  const boutonBrouillonsGmail = overlay.querySelector("#asEmailGmailDrafts");
  if (boutonBrouillonsGmail) boutonBrouillonsGmail.onclick = async () => {
    const bouton = overlay.querySelector("#asEmailGmailDrafts"), resultat = overlay.querySelector("#asEmailResult");
    const problemeBrouillons = problemeAvantEnvoi(overlay.querySelector("#asEmailSubject").value, overlay.querySelector("#asEmailMessage").value);
    if (problemeBrouillons) { resultat.textContent = problemeBrouillons; return; }
    const toutes = construireBrouillons();
    if (!toutes.length) { resultat.textContent = "Aucun destinataire à préparer."; return; }
    const limite = Number(overlay.querySelector("#asEmailGmailBatchSize").value || 20);
    let fin = 0;
    while (fin < toutes.length) {
      const eleve = toutes[fin].studentId;
      let finEleve = fin + 1;
      while (finEleve < toutes.length && toutes[finEleve].studentId === eleve) finEleve++;
      if (fin > 0 && finEleve > limite) break;
      fin = finEleve;
      if (fin >= limite) break;
    }
    const lot = toutes.slice(0, fin);
    if (!(await EpsDialog.confirm(`Créer ${lot.length} brouillon(s) personnalisés dans votre Gmail professionnel ? Aucun message ne sera envoyé automatiquement.`))) return;
    envoiEnCours = true; bouton.disabled = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = true);
    let crees = 0;
    try {
      const state = await verifierCompteGmail();
      const attachments = await piecesJointes.read();
      lot.forEach(item => item.attachments = attachments);
      brouillonsGmailPrepares = [];
      await createGmailDrafts(lot, progression => {
        crees = progression.created;
        brouillonsGmailPrepares.push({ draftId: progression.draft.id, delivery: progression.delivery });
        resultat.innerHTML = `<b>${crees}/${lot.length} brouillon(s) créé(s) dans ${unssText(state.email)}…</b>`;
      });
      const prochain = toutes[fin];
      if (prochain) overlay.querySelector("#asEmailResumeStudent").value = prochain.studentId;
      afficherAccesBrouillons(`${crees} brouillon(s) créé(s) dans ${state.email}.${prochain ? ` Pour le prochain lot, la reprise est positionnée sur ${prochain.studentName}.` : " Tous les destinataires sélectionnés sont préparés."}`, true);
    } catch (error) {
      const prochain = lot[Math.min(crees, lot.length - 1)];
      if (prochain) overlay.querySelector("#asEmailResumeStudent").value = prochain.studentId;
      resultat.innerHTML = `<span class="error">${unssText(error.message || "Création interrompue.")} ${crees} brouillon(s) ont été créés ; la reprise est positionnée sur ${unssText(prochain?.studentName || "le prochain élève")}.</span>`;
    } finally {
      envoiEnCours = false; bouton.disabled = false; verrouillerDestinataires(false);
      overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = false);
    }
  };

  async function envoyerLotGmailPrepare() {
    const resultat = overlay.querySelector("#asEmailResult");
    if (!brouillonsGmailPrepares.length) { resultat.textContent = "Aucun lot de brouillons n’est prêt dans cette fenêtre."; return; }
    const state = await verifierCompteGmail().catch(error => { resultat.innerHTML = `<span class="error">${unssText(error.message)}</span>`; return null; });
    if (!state) return;
    if (!(await EpsDialog.confirm(`Envoyer maintenant ${brouillonsGmailPrepares.length} message(s) depuis ${state.email} ? Les messages partiront progressivement. Cette action ne peut pas être annulée.`))) return;
    envoiEnCours = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("button").forEach(button => button.disabled = true);
    const lotInitial = [...brouillonsGmailPrepares];
    let envoyes = 0;
    try {
      if (!campagneHistoriqueGmail) {
        if (typeof createEmailHistoryCampaign !== "function") throw Error("L’historique des e-mails n’est pas prêt.");
        campagneHistoriqueGmail = await createEmailHistoryCampaign({
          senderEmail: state.email, senderName: professeur, channel: "gmail", reason: raison(),
          recipientFilter: filtre(), audience: audience(), subject: overlay.querySelector("#asEmailSubject").value.trim(),
          message: overlay.querySelector("#asEmailMessage").value.trim(), attachmentName: piecesJointes.names()
        });
      }
      await sendGmailDrafts(lotInitial, progression => {
        envoyes = progression.sent;
        livraisonsGmailConfirmees.push(progression.item.delivery);
        resultat.innerHTML = `<b>${envoyes}/${lotInitial.length} message(s) accepté(s) par Gmail…</b><span>Ne fermez pas cette fenêtre pendant l’envoi.</span>`;
      });
      await recordEmailHistoryDeliveries(campagneHistoriqueGmail, livraisonsGmailConfirmees.map(item => ({ ...item, recipient: item.to, status: "sent" })));
      await completeEmailHistoryCampaign(campagneHistoriqueGmail, { sent: livraisonsGmailConfirmees.length });
      brouillonsGmailPrepares = [];
      resultat.innerHTML = `<b>${envoyes} message(s) accepté(s) par Gmail professionnel.</b><span class="ok">Le lot est terminé. Cela confirme l’envoi par Gmail, pas l’ouverture par les destinataires.</span>`;
    } catch (error) {
      const confirmes = Number(error.sentCount || envoyes);
      if (campagneHistoriqueGmail && livraisonsGmailConfirmees.length) {
        await recordEmailHistoryDeliveries(campagneHistoriqueGmail, livraisonsGmailConfirmees.map(item => ({ ...item, recipient: item.to, status: "sent" }))).catch(() => {});
        await completeEmailHistoryCampaign(campagneHistoriqueGmail, { sent: livraisonsGmailConfirmees.length, failed: 1, status: "partial" }).catch(() => {});
      }
      brouillonsGmailPrepares = lotInitial.slice(confirmes);
      resultat.innerHTML = `<span class="error">Envoi interrompu après ${confirmes} message(s) accepté(s) par Gmail : ${unssText(error.message || "erreur inconnue")}. ${brouillonsGmailPrepares.length} brouillon(s) restent à envoyer.</span><button type="button" id="asRetryPreparedGmailDrafts">Reprendre les brouillons restants</button>`;
      resultat.querySelector("#asRetryPreparedGmailDrafts").onclick = envoyerLotGmailPrepare;
    } finally {
      envoiEnCours = false;
      overlay.querySelectorAll("button").forEach(button => button.disabled = false);
      verrouillerDestinataires(false); actualiser();
    }
  }

  overlay.querySelector("#asEmailSend").onclick = async () => {
    const bouton = overlay.querySelector("#asEmailSend");
    const resultat = overlay.querySelector("#asEmailResult");
    const subject = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    const c = compteur(audience());
    const resumeStudentId = reprendreEleveId();
    // Freeze the campaign before the first asynchronous step, including every batch.
    const recipientFilter = filtre(), campagneAudience = audience(), reason = raison();
    const selectedStudentIds = recipientFilter === "manual" ? elevesFiltres().map(e => String(e.id)) : undefined;
    const enrolledSince = recipientFilter === "recent_retained" ? inscriptionDepuisIso() : "";
    if (!filtre() || !audience() || !c.nombre) { resultat.textContent = "Choisissez un groupe et des destinataires disposant d’une adresse."; return; }
    if (!subject || !message) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const probleme = problemeAvantEnvoi(subject, message);
    if (probleme) { resultat.textContent = probleme; return; }
    const focusSlotIds = creneauxAnnules();
    const eleveReprise = elevesFiltres().find(e => String(e.id) === resumeStudentId);
    const lotsPrevus = Math.ceil(c.nombre / 100);
    const confirmation = resumeStudentId
      ? `Reprendre l’envoi à partir de ${String(eleveReprise?.last_name || "").toLocaleUpperCase("fr-FR")} ${eleveReprise?.first_name || ""}, inclus(e), puis continuer par lots de 100 ?`
      : `Envoyer ${c.nombre} e-mail(s) séparés en ${lotsPrevus} lot(s) de 100 maximum au groupe « ${libellesFiltres[filtre()]} » ?`;
    if (!(await EpsDialog.confirm(confirmation))) return;
    envoiEnCours = true; verrouillerDestinataires(true);
    overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = true);
    bouton.disabled = true; resultat.textContent = resumeStudentId ? "Préparation de la reprise…" : `Préparation de ${lotsPrevus} lot(s)…`;
    try {
      const attachmentPayload = await piecesJointes.forServer();
      const requestId = crypto.randomUUID();
      // Le serveur sait envoyer seul : la campagne part en arrière-plan et la page peut se fermer.
      // Sinon (SQL pas encore lancé), l'envoi par lots ci-dessous reste celui d'avant.
      if (globalThis.EpsEmailBackground && await EpsEmailBackground.disponible()) {
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId, mode: "global_confirmations", recipientFilter, selectedStudentIds, enrolledSince, focusSlotIds, reason, audience: campagneAudience, subject, message, ...attachmentPayload, senderName: professeur,
          resumeStudentId, background: true
        }) });
        const bilan = await response.json();
        if (!response.ok) throw new Error(bilan.error || "L’envoi n’a pas pu être lancé.");
        resultat.innerHTML = resumeEnvoiFond(bilan);
        resultat.scrollIntoView({ block: "nearest" });
        bouton.textContent = "Envoi lancé";
        envoiTermine = true;
        EpsEmailBackground.suivre();
        return;
      }
      let offset = 0, envoyes = 0, echecs = 0, totalServeur = c.nombre, manquants = [];
      while (true) {
        const numeroLot = Math.floor(offset / 100) + 1;
        const nombreLots = Math.max(1, Math.ceil(totalServeur / 100));
        resultat.innerHTML = `<b>Envoi du lot ${numeroLot}/${nombreLots}…</b><span>${envoyes} e-mail(s) déjà envoyé(s).</span>`;
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId, mode: "global_confirmations", recipientFilter, selectedStudentIds, enrolledSince, focusSlotIds, reason, audience: campagneAudience, subject, message, ...attachmentPayload, senderName: professeur,
          // Un lot visible de 100 est traité en sous-étapes courtes : Supabase ne dépasse
          // ainsi plus sa limite de ressources après plusieurs dizaines de messages.
          batchOffset: offset, batchSize: 10, resumeStudentId
        }) });
        const bilan = await response.json();
        if (!response.ok) throw new Error(bilan.error || `Le lot ${numeroLot} n’a pas pu être envoyé.`);
        totalServeur = Number(bilan.total || totalServeur);
        envoyes += Number(bilan.sent || 0);
        echecs += Number(bilan.failed || 0);
        if (Array.isArray(bilan.missing)) manquants = bilan.missing;
        if (bilan.failed) {
          const premierEchec = bilan.failures?.[0] || {};
          if (premierEchec.studentId) overlay.querySelector("#asEmailResumeStudent").value = String(premierEchec.studentId);
          const nomReprise = premierEchec.studentName ? ` à partir de ${premierEchec.studentName}` : "";
          throw new Error(`Gmail a refusé un message après ${envoyes} envoi(s) réussi(s). L’envoi a été arrêté immédiatement ; reprenez plus tard${nomReprise}.`);
        }
        resultat.innerHTML = `<b>${envoyes}/${totalServeur} e-mail(s) envoyé(s).</b><span>Lot ${Math.min(Math.floor(bilan.nextOffset / 100) + 1, Math.max(1, Math.ceil(totalServeur / 100)))}/${Math.max(1, Math.ceil(totalServeur / 100))} en cours.</span>`;
        if (!bilan.hasMore) break;
        if (!Number.isFinite(Number(bilan.nextOffset)) || Number(bilan.nextOffset) <= offset) throw new Error("La progression de l’envoi est incohérente.");
        offset = Number(bilan.nextOffset);
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      resultat.innerHTML = `<b>${envoyes} e-mail(s) envoyé(s) sur ${totalServeur}.</b>${echecs ? `<span>${echecs} échec(s).</span>` : `<span class="ok">Tous les lots sont terminés.</span>`}${manquants.length ? `<span>${manquants.length} élève(s) sans adresse adaptée.</span>` : ""}`;
      bouton.textContent = echecs ? "Terminé avec erreurs" : "Envoyé";
      envoiTermine = echecs === 0;
    } catch (error) {
      resultat.innerHTML += `<span class="error">${unssText(error.message || "L’envoi a échoué.")} Les lots déjà confirmés ne seront pas relancés automatiquement.</span>`;
      bouton.textContent = "Envoi interrompu";
    } finally {
      envoiEnCours = false; verrouillerDestinataires(false);
      overlay.querySelectorAll("[data-email-close]").forEach(b => b.disabled = false);
      if (!envoiTermine) actualiser();
      if (envoiTermine) {
        overlay.querySelectorAll("main input, main select, main textarea, main button").forEach(el => el.disabled = true);
        overlay.querySelectorAll("footer button").forEach(el => el.hidden = el !== bouton);
        bouton.textContent = "Terminer";
        bouton.disabled = false;
        bouton.onclick = fermerEmail;
        bouton.focus();
      }
    }
  };
}

async function ouvrirNouvelEmailAS() {
  await Promise.all([loadUnssStudents(), loadUnssSlots()]);
  await loadUnssInscriptions();
  const licencies = unssStudents.filter(student => student.licensed && !student.deleted);
  return ouvrirEmailGlobalLicencies(licencies);
}
globalThis.ouvrirNouvelEmailAS = ouvrirNouvelEmailAS;

async function ouvrirEmailCreneau(slot) {
  await assurerInscriptions();
  const eleves = elevesDuCreneau(slot.id);
  document.getElementById("asSlotEmailOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "asSlotEmailOverlay";
  overlay.className = "as-slot-email-overlay ui-modal-overlay open";
  overlay.innerHTML = `<section class="as-slot-email-dialog ui-modal" role="dialog" aria-modal="true" aria-labelledby="asEmailTitle">
    <header><div><small>CRÉNEAU AS</small><h2 id="asEmailTitle">Envoyer un e-mail</h2><p>${unssText(slot.activity_name)} · ${unssText(unssSlotLabel(slot))}</p></div><button type="button" data-email-close aria-label="Fermer">×</button></header>
    <main>
      <details class="ui-accordion" id="asEmailRecipients"><summary><span>1. Destinataires</span><small id="asEmailAudienceChoice">À choisir</small></summary><div class="as-email-section ui-accordion-body">
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="students"><span><b>Aux élèves</b><small>Adresse e-mail de chaque élève</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="parents"><span><b>Aux familles</b><small>Adresses parentales, envois confidentiels</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="both"><span><b>Aux élèves et aux familles</b><small>Personne ne voit les autres adresses</small></span></label>
        <label class="as-email-choice"><input type="radio" name="asEmailAudience" value="parents_personalized"><span><b>Message personnalisé aux familles</b><small>Un e-mail par enfant avec son nom</small></span></label>
        <div class="as-email-recipient-summary" id="asEmailRecipientSummary"></div>
      </div></details>
      <details class="ui-accordion" id="asEmailMessageStep"><summary><span>2. Message</span><small id="asEmailTemplateChoice">À compléter</small></summary><div class="as-email-section ui-accordion-body">
        <label>Modèle<select id="asEmailTemplate"><option value="confirmation">Confirmation d’inscription</option><option value="cancellation">Séance annulée</option><option value="information">Information importante</option><option value="free">Message libre</option></select></label>
        <label id="asEmailDateLine" hidden>Date de la séance annulée<input id="asEmailDate" type="date"></label>
        <label>Objet<input id="asEmailSubject" maxlength="180"></label>
        <label>Message<textarea id="asEmailMessage" rows="9" maxlength="8000"></textarea></label>
        <p class="as-email-help">Les champs {prenom}, {nom}, {enfant} et {classe} sont remplacés automatiquement pour chaque élève.</p>
      </div></details>
      <details class="ui-accordion"><summary>3. Pièces jointes facultatives</summary><div class="as-email-section ui-accordion-body"><label>Document de confirmation, PDF, images, Word, Excel, PowerPoint ou LibreOffice · 10 fichiers, 3 Mo au total<input id="asEmailAttachment" type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.pptx,.odt,.ods,.odp"></label></div></details>
      <div class="as-email-result" id="asEmailResult"></div>
    </main>
    <footer><button type="button" class="secondary" data-email-close>Annuler</button><button type="button" id="asEmailSend" disabled>Envoyer</button></footer>
  </section>`;
  document.body.appendChild(overlay);
  const piecesJointes = EpsEmailAttachments.mount(overlay);

  const heure = [slot.start_time, slot.end_time].filter(Boolean).join("–") || "horaire à préciser";
  const jour = capitaliseJour(slot.day_of_week || "");
  const professeur = signatureProfesseurAS(slot.responsible_teacher);
  const audience = () => overlay.querySelector('input[name="asEmailAudience"]:checked')?.value || "";
  const compteur = mode => {
    const adresses = new Set(), manquants = [];
    eleves.forEach(e => {
      const mailsEleve = emailsAS(e.student_email);
      const mailsParent = emailsAS(e.parent_email);
      const mails = mode === "students" ? mailsEleve : mode === "parents" || mode === "parents_personalized" ? mailsParent : [...mailsEleve, ...mailsParent];
      if (!mails.length) manquants.push(`${String(e.last_name || "").toUpperCase()} ${e.first_name || ""}`.trim());
      mails.forEach(m => adresses.add(mode === "parents_personalized" ? `${e.id}|${m}` : m));
    });
    return { nombre: adresses.size, manquants };
  };
  const actualiserDestinataires = () => {
    const bouton = overlay.querySelector("#asEmailSend");
    if (!audience()) {
      overlay.querySelector("#asEmailRecipientSummary").innerHTML = `<span>Choisissez les destinataires de ce message.</span>`;
      bouton.disabled = true;
      return;
    }
    const c = compteur(audience());
    const manque = c.manquants.length ? `<span>${c.manquants.length} sans adresse : ${unssText(c.manquants.slice(0, 4).join(", "))}${c.manquants.length > 4 ? "…" : ""}</span>` : `<span class="ok">Toutes les adresses nécessaires sont renseignées.</span>`;
    overlay.querySelector("#asEmailRecipientSummary").innerHTML = `<b>${c.nombre} e-mail(s) seront envoyés séparément</b>${manque}`;
    bouton.disabled = !c.nombre;
  };
  const appliquerModele = () => {
    const mode = overlay.querySelector("#asEmailTemplate").value;
    const typeDestinataire = audience();
    const dateInput = overlay.querySelector("#asEmailDate");
    overlay.querySelector("#asEmailDateLine").hidden = mode !== "cancellation";
    const date = dateInput.value ? new Date(`${dateInput.value}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : "[date à sélectionner]";
    const introduction = typeDestinataire === "students"
      ? `Bonjour {nom} {prenom},\n\nClasse : {classe}\n\n`
      : `Bonjour,\n\nCe message concerne {nom} {prenom}, classe {classe}.\n\n`;
    let objet = "", message = "";
    if (mode === "confirmation") {
      objet = `Confirmation d’inscription – ${slot.activity_name}`;
      message = typeDestinataire === "parents" || typeDestinataire === "parents_personalized"
        ? `Bonjour,\n\nVotre enfant {nom} {prenom}, classe {classe}, est retenu(e) dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`
        : typeDestinataire === "students"
          ? `Bonjour {nom} {prenom},\n\nClasse : {classe}\n\nCe message vous confirme que vous êtes retenu(e) dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`
          : `Bonjour,\n\nCe message confirme l’inscription de {nom} {prenom}, classe {classe}, dans l’activité ${slot.activity_name} du ${jour} de ${heure}.\n\nCordialement,\n${professeur}`;
    } else if (mode === "cancellation") {
      objet = `Séance d’AS ${slot.activity_name} annulée – ${date}`;
      message = `${introduction}La séance d’AS ${slot.activity_name} du ${date}, prévue de ${heure}, est annulée.\n\nCordialement,\n${professeur}`;
    } else if (mode === "information") {
      objet = `Information AS – ${slot.activity_name}`;
      message = `${introduction}Nous vous transmettons une information concernant l’activité ${slot.activity_name} du ${jour} de ${heure} :\n\n[Votre information]\n\nCordialement,\n${professeur}`;
    }
    overlay.querySelector("#asEmailSubject").value = objet;
    overlay.querySelector("#asEmailMessage").value = message;
    overlay.querySelector("#asEmailTemplateChoice").textContent = overlay.querySelector("#asEmailTemplate").selectedOptions[0]?.textContent || "À compléter";
  };
  overlay.querySelectorAll("[data-email-close]").forEach(b => b.onclick = () => overlay.remove());
  overlay.onclick = e => { if (e.target === overlay) overlay.remove(); };
  const libellesAudience = { students: "Élèves", parents: "Familles", both: "Élèves + familles", parents_personalized: "Familles · personnalisé" };
  overlay.querySelectorAll('input[name="asEmailAudience"]').forEach(r => r.onchange = () => {
    overlay.querySelector("#asEmailAudienceChoice").textContent = libellesAudience[audience()] || "À choisir";
    actualiserDestinataires(); appliquerModele();
    overlay.querySelector("#asEmailRecipients").open = false;
    overlay.querySelector("#asEmailMessageStep").open = true;
  });
  overlay.querySelector("#asEmailTemplate").onchange = () => {
    appliquerModele();
    if (overlay.querySelector("#asEmailTemplate").value === "cancellation") {
      const dateInput = overlay.querySelector("#asEmailDate");
      dateInput.focus();
      try { dateInput.showPicker?.(); } catch { /* Le champ reste visible et focalisé. */ }
    }
  };
  overlay.querySelector("#asEmailDate").onchange = appliquerModele;
  actualiserDestinataires(); appliquerModele();

  overlay.querySelector("#asEmailSend").onclick = async () => {
    const bouton = overlay.querySelector("#asEmailSend");
    const resultat = overlay.querySelector("#asEmailResult");
    const subject = overlay.querySelector("#asEmailSubject").value.trim();
    const message = overlay.querySelector("#asEmailMessage").value.trim();
    if (!audience()) { resultat.textContent = "Choisissez d’abord les destinataires."; overlay.querySelector("#asEmailRecipients").open = true; return; }
    const c = compteur(audience());
    if (!c.nombre) { resultat.textContent = "Aucune adresse utilisable pour ce choix."; return; }
    if (overlay.querySelector("#asEmailTemplate").value === "cancellation" && !overlay.querySelector("#asEmailDate").value) {
      resultat.textContent = "Choisissez la date de la séance annulée.";
      overlay.querySelector("#asEmailMessageStep").open = true;
      const dateInput = overlay.querySelector("#asEmailDate"); dateInput.focus();
      try { dateInput.showPicker?.(); } catch { /* Le champ reste visible et focalisé. */ }
      return;
    }
    if (!subject || !message) { resultat.textContent = "L’objet et le message sont obligatoires."; return; }
    const resteCreneau = `${subject}\n${message}`.match(/\[[^\]\n]{1,80}\]/)?.[0];
    if (resteCreneau) { resultat.textContent = `Remplacez « ${resteCreneau} » dans ${subject.includes(resteCreneau) ? "l’objet" : "le message"} avant l’envoi.`; overlay.querySelector("#asEmailMessageStep").open = true; return; }
    if (!(await EpsDialog.confirm(`Envoyer ${c.nombre} e-mail(s) séparés et confidentiels ?`))) return;
    bouton.disabled = true; piecesJointes.lock(true); resultat.textContent = "Envoi en cours…";
    try {
      const attachmentPayload = await piecesJointes.forServer();
      if (globalThis.EpsEmailBackground && await EpsEmailBackground.disponible()) {
        const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
          requestId: crypto.randomUUID(), slotId: slot.id, audience: audience(), subject, message,
          template: overlay.querySelector("#asEmailTemplate").value, selectedDate: overlay.querySelector("#asEmailDate").value || null,
          ...attachmentPayload, senderName: professeur, background: true
        }) });
        const bilan = await response.json();
        if (!response.ok) throw Error(bilan.error || "L’envoi n’a pas pu être lancé.");
        resultat.innerHTML = resumeEnvoiFond(bilan);
        resultat.scrollIntoView({ block: "nearest" });
        bouton.textContent = "Envoi lancé";
        EpsEmailBackground.suivre();
        return;
      }
      const response = await apiFetch(`${SUPABASE_URL}/functions/v1/eps-as-slot-email`, { method: "POST", body: JSON.stringify({
        requestId: crypto.randomUUID(), slotId: slot.id, audience: audience(), subject, message,
        template: overlay.querySelector("#asEmailTemplate").value, selectedDate: overlay.querySelector("#asEmailDate").value || null,
        ...attachmentPayload, senderName: professeur
      }) });
      const bilan = await response.json();
      if(!response.ok)throw Error(bilan.error||"L’envoi a échoué.");
      resultat.innerHTML = `<b>${bilan.sent || 0} e-mail(s) envoyé(s).</b>${bilan.failed ? `<span>${bilan.failed} échec(s).</span>` : ""}${bilan.missing?.length ? `<span>${bilan.missing.length} élève(s) sans adresse adaptée.</span>` : ""}`;
      if (!bilan.failed) bouton.textContent = "Envoyé";
    } catch (error) {
      resultat.textContent = error.message || "L’envoi a échoué.";
      bouton.disabled = false;piecesJointes.lock(false);
    }
  };
}

/** Ce que la fenêtre d'envoi affiche quand la campagne est partie en arrière-plan. */
function resumeEnvoiFond(bilan) {
  const sansAdresse = Array.isArray(bilan.missing) ? bilan.missing.length : 0;
  const note = sansAdresse ? `<span>${sansAdresse} élève(s) sans adresse adaptée, non prévenu(s).</span>` : "";
  if (!bilan.queued) return `<b>Aucun e-mail à envoyer.</b>${note}`;
  return `<b>Envoi lancé : ${Number(bilan.total || 0)} e-mail(s) partent en arrière-plan.</b>`
    + `<span class="ok">Vous pouvez fermer cette fenêtre ou quitter le site : l’envoi continue, et une fenêtre vous préviendra à la fin.</span>${note}`;
}

async function ouvrirFicheCreneau(slot) {
  if (!slot) return;
  const panel = document.getElementById("unssPanel"); ouvrirFenetreUnss();
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `<div class="ui-modal-head"><div><small>CRÉNEAU AS</small><h2>${unssText(slot.activity_name)}</h2></div><button class="ui-modal-close" id="asClose" aria-label="Fermer">×</button></div><div class="ui-modal-body"><section class="as-main-card"><div class="as-main-title"><i>${iconeActiviteAS(slot.activity_name)}</i><div><h2>${unssText(slot.activity_name)}</h2><p>⌖ ${unssText(slot.location || "Lieu non renseigné")}</p><p>👤 ${unssText(slot.responsible_teacher || "Professeur non attribué")}</p><p>▣ ${unssText(capitaliseJour(slot.day_of_week))} · ${unssText(slot.start_time || "")}–${unssText(slot.end_time || "")}</p></div></div></section><div class="ui-indicator-grid"><button class="ui-indicator" id="asMetricInscrits"><i>♟</i><span><b>${elevesDuCreneau(slot.id).length}</b><small>élèves inscrits</small></span></button><div class="ui-indicator"><i>▣</i><span><b>${seancesDuCreneau(slot.id).length}</b><small>appels enregistrés</small></span></div></div><div class="as-action-grid"><button id="asStudents">♟＋<b>Élèves</b></button><button id="asBalance">▥<b>Bilan</b></button></div><div class="top" style="margin:12px 0"><div class="muted">Les appels se créent et se modifient uniquement depuis l’onglet <strong>Appel AS</strong>.</div><details class="ui-actions"><summary>Actions</summary><div class="ui-actions-menu"><button id="asEmail">✉ Envoyer un e-mail</button><button id="asExport">⇩ Télécharger</button><button id="asEdit">✎ Modifier le créneau</button><button class="danger" id="asDelete">⌫ Supprimer ce créneau</button></div></details></div><section class="as-about"><h3>▤ À propos</h3><p>${unssText(slot.notes || "Créneau ouvert aux élèves inscrits. Pensez à vérifier le matériel et les dispenses avant l’appel.")}</p></section></div>`;
  asClose.onclick=()=>fermerFenetreUnss(); asStudents.onclick=()=>ouvrirElevesCreneau(slot); asBalance.onclick=()=>ouvrirBilanCreneau(slot); asExport.onclick=()=>showCreneauExport(slot,elevesDuCreneau(slot.id)); asEmail.onclick=()=>ouvrirEmailCreneau(slot);asEdit.onclick=()=>openUnssSlotPanel(slot);asDelete.onclick=()=>supprimerCreneau(slot.id);
  const extraireEmails=document.createElement('button');
  extraireEmails.id='asExtractEmails';extraireEmails.type='button';extraireEmails.textContent='⇩ Extraire les e-mails';
  document.getElementById('asExport').after(extraireEmails);
  extraireEmails.onclick=()=>{
    try { exporterEmailsCreneau(slot); }
    catch(error) { EpsDialog.alert(error.message||'Le fichier Excel n’a pas pu être créé.'); }
  };
  document.getElementById("asMetricInscrits").onclick=()=>ouvrirListeInscritsCreneau(slot);
}

/** Tous les inscrits actifs du créneau, sans dépendre des filtres ou de la pagination. */
function exporterEmailsCreneau(slot) {
  const ids=new Set(unssInscriptions.filter(i=>!i.deleted&&String(i.slot_id)===String(slot.id)).map(i=>String(i.student_id)));
  const students=unssStudents.filter(s=>!s.deleted&&ids.has(String(s.id))).sort((a,b)=>String(a.last_name||'').localeCompare(String(b.last_name||''),'fr')||String(a.first_name||'').localeCompare(String(b.first_name||''),'fr'));
  if(!students.length)throw Error('Aucun élève inscrit dans ce créneau : aucun fichier à extraire.');
  const parents=s=>[...new Map([s.parent_email,s.parent1_email,s.parent2_email].flatMap(value=>String(value||'').split(/[;,\n]+/)).map(value=>value.trim()).filter(Boolean).map(value=>[value.toLowerCase(),value])).values()].join(' ; ');
  EpsToolDocuments.download({
    title:`E-mails AS — ${slot.activity_name||'Créneau'} — ${slot.day_of_week||''} ${slot.start_time||''}`.trim(),
    context:`${students.length} élève(s) inscrit(s) · Les adresses non renseignées restent vides.`,
    headers:['Nom','Prénom','E-mail élève','E-mail parent(s)'],
    rows:students.map(s=>[s.last_name||'',s.first_name||'',s.student_email||'',parents(s)])
  },'Excel');
}

/** Nombre d'eleves ayant place ce creneau dans l'un de leurs trois voeux. */
function compterVoeux(slotId) {
  return unssStudents.filter(s =>
    s.wish1_slot_id === slotId || s.wish2_slot_id === slotId || s.wish3_slot_id === slotId).length;
}

/**
 * Supprimer un creneau demande par des eleves effacerait leur voeu sans que rien ne le
 * signale : on annonce le nombre concerne avant de confirmer. Les voeux gardent leur
 * intitule lisible (wish1/2/3), seule la reference au creneau disparait.
 */
async function supprimerCreneau(slotId) {
  const demandes = compterVoeux(slotId);
  const slot = unssSlots.find(x => x.id === slotId);
  const avertissement = demandes > 0
    ? `

Attention : ${demandes} élève(s) ont placé ce créneau dans leurs voeux. Le voeu restera lisible mais ne pointera plus sur un créneau.`
    : "";
  if (!(await EpsDialog.confirm(`Supprimer le créneau "${slot ? slot.activity_name : ""}" ?${avertissement}`))) return;
  try { await supprimerLigne("unss_slots", slotId); }
  catch (erreur) { EpsDialog.alert(erreur.message || "Créneau non supprimé. Vérifiez votre connexion."); return; }
  await loadUnssSlots();
  renderUnssTab();
}

async function openUnssSlotPanel(slot) {
  const panel = document.getElementById("unssPanel");
  const isNew = !slot;
  const contexte = await loadTeamContext().catch(() => null);
  const professeurs = contexte?.members || [];
  const responsableActuel = slot?.responsible_teacher || "";
  const responsableIdActuel = slot?.assigned_teacher_id ||
    professeurs.find(p => (p.name || p.email) === responsableActuel)?.id || "";
  // Une ancienne valeur saisie librement doit rester sélectionnable même si le compte associé
  // n'est plus dans l'établissement : la modifier ne doit pas l'effacer silencieusement.
  const nomsProfesseurs = [...new Set(professeurs.map(p => p.name || p.email).filter(Boolean))];
  if (responsableActuel && !nomsProfesseurs.includes(responsableActuel)) nomsProfesseurs.unshift(responsableActuel);
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `<div class="ui-modal-head"><div><small>CRÉNEAU AS</small><h2>${isNew ? "Nouveau créneau AS" : "Modifier le créneau"}</h2></div><button type="button" class="ui-modal-close" id="unssSlotCloseBtn" aria-label="Fermer">×</button></div><div class="ui-modal-body">
    <label for="unssSlotActivity">Activité</label>
    <input type="text" id="unssSlotActivity" value="${slot ? unssText(slot.activity_name) : ""}" placeholder="Badminton, Cross, Futsal...">
    <label for="unssSlotDay">Jour</label>
    <select id="unssSlotDay">
      <option value="">Non renseigné</option>
      ${UNSS_SLOT_DAYS.map(j => `<option value="${j}"${slot && slot.day_of_week === j ? " selected" : ""}>${capitaliseJour(j)}</option>`).join("")}
    </select>
    <label for="unssSlotStart">Heure de début</label>
    <input type="time" id="unssSlotStart" value="${normaliserHeureCreneau(slot?.start_time)}">
    <label for="unssSlotEnd">Heure de fin</label>
    <input type="time" id="unssSlotEnd" value="${normaliserHeureCreneau(slot?.end_time)}">
    <label for="unssSlotLocation">Lieu</label>
    <input type="text" id="unssSlotLocation" value="${slot ? unssText(slot.location) : ""}" placeholder="Gymnase, stade...">
    <label for="unssSlotPlaces">Places (facultatif)</label>
    <input type="number" id="unssSlotPlaces" min="1" value="${slot && slot.max_places ? slot.max_places : ""}">
    <label for="unssSlotTeacher">Professeur responsable</label>
    <select id="unssSlotTeacher">
      <option value="">Non attribué</option>
      ${professeurs.map(prof => {
        const nom = prof.name || prof.email;
        return `<option value="${unssText(prof.id)}"${prof.id === responsableIdActuel ? " selected" : ""}>${unssText(nom)}</option>`;
      }).join("")}
    </select>
    ${nomsProfesseurs.length === 0 ? `<div class="muted">Aucun autre compte professeur n’est disponible dans cet établissement.</div>` : ""}
    <label for="unssSlotComment">Commentaire</label>
    <input type="text" id="unssSlotComment" value="${slot ? unssText(slot.comment) : ""}">
    <div class="error" id="unssSlotError"></div></div><div class="ui-modal-footer"><button class="secondary" id="unssSlotCancelBtn">Annuler</button><button id="unssSlotSaveBtn">Enregistrer</button></div>`;
  ouvrirFenetreUnss();

  document.getElementById("unssSlotCloseBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssSlotCancelBtn").addEventListener("click", () => fermerFenetreUnss());
  document.getElementById("unssSlotSaveBtn").addEventListener("click", async () => {
    const activite = document.getElementById("unssSlotActivity").value.trim();
    if (!activite) { document.getElementById("unssSlotError").textContent = "L'activité est obligatoire."; return; }
    const places = parseInt(document.getElementById("unssSlotPlaces").value, 10);
    const professeurChoisi = document.getElementById("unssSlotTeacher");
    const body = {
      activity_name: activite,
      day_of_week: document.getElementById("unssSlotDay").value,
      start_time: normaliserHeureCreneau(document.getElementById("unssSlotStart").value),
      end_time: normaliserHeureCreneau(document.getElementById("unssSlotEnd").value),
      location: document.getElementById("unssSlotLocation").value.trim(),
      max_places: Number.isFinite(places) && places > 0 ? places : null,
      responsible_teacher: professeurChoisi.selectedOptions[0]?.textContent === "Non attribué"
        ? "" : professeurChoisi.selectedOptions[0]?.textContent || "",
      comment: document.getElementById("unssSlotComment").value.trim(),
      updated_at: new Date().toISOString()
    };
    if (affectationCreneauxActive) body.assigned_teacher_id = professeurChoisi.value || null;
    try {
      // institution_id est pose par le declencheur cote base : ne pas l'envoyer d'ici.
      if (isNew) {
        await enregistrerLigne("unss_slots",
          { id: crypto.randomUUID(), user_id: session.user_id, deleted: false, ...body });
      } else {
        await enregistrerLigne("unss_slots", { ...slot, ...body });
      }
    } catch (erreur) {
      document.getElementById("unssSlotError").textContent =
        erreur.message || "Créneau non enregistré. Vérifiez votre connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssSlots();
    renderUnssTab();
  });
}

/** Etape 1 pour licencier : on coche l'eleve deja present dans le repertoire Eleve LVH. */
/** Comparaison tolerante : sans accent, sans casse, pour chercher "Benoit" et trouver "Benoit". */
function chaineRecherche(valeur) {
  return String(valeur || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
}

/**
 * Classe les eleves par pertinence : un nom qui commence par la recherche passe avant un nom
 * qui la contient au milieu. Sur un repertoire d'etablissement de plus de mille eleves, une
 * simple liste alphabetique obligerait a faire defiler pour rien.
 */
function chercherEleves(eleves, recherche) {
  const q = chaineRecherche(recherche);
  if (!q) return eleves;
  const mots = q.split(/\s+/).filter(Boolean);
  return eleves
    .map(s => {
      const nom = chaineRecherche(s.last_name), prenom = chaineRecherche(s.first_name);
      // Chaque mot tape doit se retrouver quelque part : "abat nil" trouve ABAT Nil.
      if (!mots.every(m => nom.includes(m) || prenom.includes(m))) return null;
      const debut = mots.some(m => nom.startsWith(m) || prenom.startsWith(m));
      return { eleve: s, score: debut ? 0 : 1 };
    })
    .filter(Boolean)
    .sort((a, b) => a.score - b.score ||
      a.eleve.last_name.localeCompare(b.eleve.last_name, "fr") ||
      a.eleve.first_name.localeCompare(b.eleve.first_name, "fr"))
    .map(r => r.eleve);
}

/** Page courante de la fenetre de licence. Le repertoire depasse le millier de fiches. */
let pageLicence = 1;

/**
 * Choisir un eleve a licencier, dans le meme tableau que la Liste eleve.
 *
 * La fenetre n'affichait qu'une liste de noms : dans un repertoire de mille huit cents eleves,
 * deux "BENNANI Lina" ne se distinguent pas. On y retrouve donc les memes colonnes qu'ailleurs -
 * naissance, division, sexe, adresses - et la meme pagination, pour reconnaitre l'eleve avant de
 * le licencier plutot qu'apres.
 *
 * Sans case a cocher : licencier ouvre la fiche de l'eleve pour y saisir categorie, voeux et
 * taille de maillot. C'est un geste par eleve, pas une selection multiple.
 */
function openUnssPickPanel() {
  pageLicence = 1;
  const candidates = unssStudents.filter(s => !s.licensed);
  const panel = document.getElementById("unssPanel");
  panel.innerHTML = `<h2>Choisir un élève à licencier</h2>` +
    (candidates.length === 0
      ? `<div class="muted">Tous les élèves du répertoire sont déjà licenciés, ou le répertoire Élève LVH est vide. Importez-le d'abord dans cet onglet.</div>`
      : `<input type="search" id="unssPickSearch" placeholder="Rechercher un nom ou un prénom" autocomplete="off" style="width:100%">
         <div class="muted" id="unssPickCount" style="margin:8px 0"></div>
         <div id="unssPickResults"></div>`
    ) +
    `<button class="secondary" id="unssPickCancel" style="margin-top:14px">Annuler</button>`;
  ouvrirFenetreUnss();

  const resultats = document.getElementById("unssPickResults");
  if (resultats) {
    const champ = document.getElementById("unssPickSearch");
    const compteur = document.getElementById("unssPickCount");

    const afficher = () => {
      const trouves = trierEleves(chercherEleves(candidates, champ.value.trim()));
      const totalPages = Math.max(1, Math.ceil(trouves.length / TAILLE_PAGE_LISTE));
      if (pageLicence > totalPages) pageLicence = totalPages;
      const debut = (pageLicence - 1) * TAILLE_PAGE_LISTE;
      const page = trouves.slice(debut, debut + TAILLE_PAGE_LISTE);

      compteur.textContent = trouves.length === 0
        ? "Aucun élève ne correspond."
        : `${debut + 1}–${debut + page.length} sur ${trouves.length} élève(s) à licencier`;
      resultats.innerHTML = paginationHtml(pageLicence, totalPages, "licence")
        + tableauLicenceHtml(page);

      resultats.querySelectorAll("[data-licence-page]").forEach(b =>
        b.addEventListener("click", () => { pageLicence = Number(b.dataset.licencePage); afficher(); }));
      resultats.querySelectorAll("[data-licence-tri]").forEach(b =>
        b.addEventListener("click", () => {
          const cle = b.dataset.licenceTri;
          triEleve = { cle, croissant: triEleve.cle === cle ? !triEleve.croissant : true };
          afficher();
        }));
      resultats.querySelectorAll("[data-licence-eleve]").forEach(ligne =>
        ligne.addEventListener("click", () => {
          openUnssStudentPanel(unssStudents.find(s => s.id === ligne.dataset.licenceEleve), true);
        }));
    };

    champ.addEventListener("input", () => { pageLicence = 1; afficher(); });
    afficher();
    champ.focus();
  }
  document.getElementById("unssPickCancel").addEventListener("click", () => fermerFenetreUnss());
}

/** Le tableau de la fenetre de licence : memes colonnes que la Liste eleve, sans case a cocher. */
function tableauLicenceHtml(eleves) {
  let html = `<div class="tableDefilante"><table class="eleveTable"><thead><tr>`;
  COLONNES_ELEVE.forEach(c => {
    const actif = triEleve.cle === c.cle;
    html += `<th><button type="button" class="eleveTri${actif ? " actif" : ""}" data-licence-tri="${c.cle}">`
      + `${planningText(c.titre)}${actif ? (triEleve.croissant ? " ▲" : " ▼") : ""}</button></th>`;
  });
  html += `</tr></thead><tbody>`;
  eleves.forEach(e => {
    html += `<tr class="unssPickLigne" data-licence-eleve="${e.id}">`
      + COLONNES_ELEVE.map(c => `<td>${planningText(c.texte ? c.texte(e) : c.valeur(e))}</td>`).join("")
      + `</tr>`;
  });
  return html + `</tbody></table></div>`;
}

/** Etape 2 (ou modification directe) : identite + categorie + voeux + taille maillot + emails. */
function openUnssStudentPanel(student, licensing, directoryEditing = false) {
  // Keep the exact pre-edit record, even if a sync refreshes the shared student list.
  student = student ? structuredClone(student) : student;
  const panel = document.getElementById("unssPanel");
  const isNew = !student;
  const category = student ? student.category : "MINIME";
  panel.classList.remove("as-full-panel", "as-list-modal", "as-call-modal", "as-date-panel");
  panel.classList.add("ui-modal-panel");
  panel.innerHTML = `
    <div class="student-editor-hero"><span aria-hidden="true">👤</span><div>
      <small>RÉPERTOIRE DES ÉLÈVES</small>
      <h2>${licensing ? "Licencier " + planningText(student.first_name || "") : (isNew ? "Nouvel élève" : "Modifier l’élève")}</h2>
      <p>${isNew ? "Complétez l’identité et les coordonnées." : "Les changements seront synchronisés avec l’application."}</p>
    </div></div>
    <div class="student-editor-section"><h3>Identité</h3>
    <div class="student-editor-grid">
    <label for="unssLastName">Nom</label>
    <input type="text" id="unssLastName" value="${student ? planningText(student.last_name) : ""}">
    <label for="unssFirstName">Prénom</label>
    <input type="text" id="unssFirstName" value="${student ? planningText(student.first_name) : ""}">
    <label for="unssDivision">Division (classe d'origine)</label>
    <input type="text" id="unssDivision" placeholder="ex : 2.1, 6e3" value="${student ? planningText(student.division || "") : ""}">
    <label for="unssBirth">Date de naissance (JJ/MM/AAAA)</label>
    <input type="text" id="unssBirth" value="${formatFrDate(student ? student.birth_date_epoch_millis : null)}">
    <label for="unssSex">Sexe</label>
    <select id="unssSex">
      <option value=""${!student || !student.sex ? " selected" : ""}>Non renseigné</option>
      <option value="M"${student && student.sex === "M" ? " selected" : ""}>Garçon</option>
      <option value="F"${student && student.sex === "F" ? " selected" : ""}>Fille</option>
    </select>
    <label for="unssCategory">Catégorie</label>
    <select id="unssCategory">${UNSS_CATEGORIES.map(c => `<option value="${c.value}"${c.value === category ? " selected" : ""}>${unssCategoryLabel(c.value, student ? student.sex : "")}</option>`).join("")}</select>
    </div></div>
    ${licensing || (student && student.licensed) ? `
      <div class="student-editor-section"><h3>Association sportive</h3>
      <div class="student-editor-grid">
      ${[1, 2, 3].map(n => `
        <label for="unssWish${n}">Voeu ${n}</label>
        ${menuCreneaux(`unssWish${n}`, student ? student[`wish${n}_slot_id`] : null, student ? student[`wish${n}`] : "")}
      `).join("")}
      <label for="unssJersey">Taille maillot</label>
      <input type="text" id="unssJersey" value="${student ? planningText(student.jersey_size || "") : ""}">
      </div></div>
      <div class="student-editor-section"><h3>Hébergement</h3>
      <div class="student-editor-grid">
      <label for="unssHostAvailable">Peut héberger un(e) camarade</label>
      <select id="unssHostAvailable">
        <option value="non"${!student || !student.host_available ? " selected" : ""}>Non</option>
        <option value="oui"${student && student.host_available ? " selected" : ""}>Oui</option>
      </select>
      </div>
      <div class="student-editor-grid" id="unssHostDetails" style="${student && student.host_available ? "" : "display:none"}">
      <label for="unssHostCapacity">Nombre de places</label>
      <input type="number" id="unssHostCapacity" min="1" value="${student && student.host_capacity ? student.host_capacity : ""}">
      <label for="unssHostAgeMin">Âge souhaité (si possible)</label>
      <div style="display:flex; gap:8px">
        <input type="number" id="unssHostAgeMin" min="0" max="25" placeholder="de" value="${student && student.host_age_min ? student.host_age_min : ""}" style="width:80px">
        <input type="number" id="unssHostAgeMax" min="0" max="25" placeholder="à" value="${student && student.host_age_max ? student.host_age_max : ""}" style="width:80px">
      </div>
      <label for="unssHostSexPref">Sexe souhaité</label>
      <select id="unssHostSexPref">
        <option value=""${!student || !student.host_sex_pref ? " selected" : ""}>Indifférent</option>
        <option value="F"${student && student.host_sex_pref === "F" ? " selected" : ""}>Fille</option>
        <option value="M"${student && student.host_sex_pref === "M" ? " selected" : ""}>Garçon</option>
      </select>
      </div></div>
      <div class="student-editor-section"><h3>Dossier administratif</h3>
      <div class="student-editor-grid">
      <label for="unssMissingPayment">Il manque le paiement</label>
      <input type="checkbox" id="unssMissingPayment" style="width:auto; justify-self:start"${student && student.payment_missing ? " checked" : ""}>
      <label for="unssMissingCertificate">Il manque le certificat médical</label>
      <input type="checkbox" id="unssMissingCertificate" style="width:auto; justify-self:start"${student && student.medical_certificate_missing ? " checked" : ""}>
      </div></div>
    ` : ""}
    ${directoryEditing || licensing || (student && student.licensed) ? `
      <div class="student-editor-section"><h3>Coordonnées</h3>
      <div class="student-editor-grid">
      <label for="unssEmailEleve">Email élève</label>
      <input type="email" id="unssEmailEleve" value="${student ? planningText(student.student_email || "") : ""}">
      <label for="unssEmailParent">Email parent</label>
      <input type="email" id="unssEmailParent" value="${student ? planningText(student.parent_email || "") : ""}">
      </div></div>
    ` : ""}
    <div class="student-editor-actions"><button id="unssSaveBtn">✓ Enregistrer</button>
    ${!isNew && student.licensed ? `<button class="secondary" id="unssAttendanceBtn">Présences de l’année</button>` : ""}
    ${!isNew && student.licensed && unssAdmin ? `<button class="secondary" id="unssUnlicenseBtn">Retirer la licence AS</button>` : ""}
    <button class="secondary" id="unssCancelBtn">Annuler</button></div>
    <div class="error" id="unssError"></div>`;
  ouvrirFenetreUnss();
  panel.closest(".searchSheet")?.classList.add("ui-modal-wide");

  document.getElementById("unssBirth").addEventListener("change", () => {
    if (!isNew) return;
    const birth = parseFrDate(document.getElementById("unssBirth").value);
    const schoolYear = (document.getElementById("schoolYear") || {}).value || "2026-2027";
    document.getElementById("unssCategory").value = computeUnssCategory(birth, schoolYear);
  });
  document.getElementById("unssSex").addEventListener("change", () => {
    // Les intitules de categorie s'accordent au sexe : on les reecrit sans perdre la selection.
    const select = document.getElementById("unssCategory");
    const choisie = select.value, sexe = document.getElementById("unssSex").value;
    select.innerHTML = UNSS_CATEGORIES
      .map(c => `<option value="${c.value}"${c.value === choisie ? " selected" : ""}>${unssCategoryLabel(c.value, sexe)}</option>`)
      .join("");
  });
  document.getElementById("unssHostAvailable")?.addEventListener("change", () => {
    const details = document.getElementById("unssHostDetails");
    if (details) details.style.display = document.getElementById("unssHostAvailable").value === "oui" ? "" : "none";
  });
  document.getElementById("unssCancelBtn").addEventListener("click", () => fermerFenetreUnss());
  // En un clic depuis la fiche : la fenêtre Télécharger s'ouvre sur les présences de cet élève.
  document.getElementById("unssAttendanceBtn")?.addEventListener("click", () => showLicenciesExport(student.id));
  // Retirer la licence sans effacer la fiche : l'eleve redevient un simple eleve du repertoire,
  // ses voeux et sa taille de maillot n'ont plus de raison d'etre gardes. A distinguer de
  // "Supprimer", qui efface toute la fiche (identite comprise) et n'a rien a voir avec cette
  // demande frequente : ne plus le voir dans les licencies AS sans perdre son dossier eleve.
  document.getElementById("unssUnlicenseBtn")?.addEventListener("click", async () => {
    if (!(await EpsDialog.confirm(`Retirer la licence AS de ${student.first_name} ${student.last_name} ? L'élève reste dans le répertoire, mais disparaît des licenciés AS.`))) return;
    try {
      await enregistrerLigne("unss_students", {
        ...student, licensed: false,
        wish1_slot_id: null, wish1: "", wish2_slot_id: null, wish2: "", wish3_slot_id: null, wish3: "",
        jersey_size: "", host_available: false, host_capacity: null, host_age_min: null, host_age_max: null,
        host_sex_pref: null, payment_missing: false, medical_certificate_missing: false,
        updated_at: new Date().toISOString()
      }, student);
    } catch (erreur) {
      document.getElementById("unssError").textContent = erreur.message || "Licence non retirée. Vérifiez la connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssStudents();
    renderUnssTab();
  });
  document.getElementById("unssSaveBtn").addEventListener("click", async () => {
    const lastName = document.getElementById("unssLastName").value.trim();
    const firstName = document.getElementById("unssFirstName").value.trim();
    if (!lastName || !firstName) { document.getElementById("unssError").textContent = "Nom et prénom obligatoires."; return; }
    const birth = parseFrDate(document.getElementById("unssBirth").value);
    const body = {
      last_name: lastName, first_name: firstName, birth_date_epoch_millis: birth,
      category: document.getElementById("unssCategory").value,
      sex: document.getElementById("unssSex").value,
      division: document.getElementById("unssDivision").value.trim(),
      updated_at: new Date().toISOString()
    };
    const emailEleveField = document.getElementById("unssEmailEleve");
    const emailParentField = document.getElementById("unssEmailParent");
    if (emailEleveField) body.student_email = emailEleveField.value.trim() || null;
    if (emailParentField) body.parent_email = emailParentField.value.trim() || null;
    const wishField = document.getElementById("unssWish1");
    if (wishField) {
      body.licensed = true;
      // On enregistre la reference au creneau et son intitule lisible : l'intitule survit a
      // la suppression du creneau, et reste affichable pour les voeux saisis avant ce module.
      for (const n of [1, 2, 3]) {
        const slotId = document.getElementById(`unssWish${n}`).value;
        const slot = unssSlots.find(x => x.id === slotId);
        body[`wish${n}_slot_id`] = slotId || null;
        body[`wish${n}`] = slot ? unssSlotLabel(slot) : "";
      }
      body.jersey_size = document.getElementById("unssJersey").value;
      const hebergeOui = document.getElementById("unssHostAvailable").value === "oui";
      body.host_available = hebergeOui;
      body.host_capacity = hebergeOui ? (+document.getElementById("unssHostCapacity").value || null) : null;
      body.host_age_min = hebergeOui ? (+document.getElementById("unssHostAgeMin").value || null) : null;
      body.host_age_max = hebergeOui ? (+document.getElementById("unssHostAgeMax").value || null) : null;
      body.host_sex_pref = hebergeOui ? (document.getElementById("unssHostSexPref").value || null) : null;
      body.payment_missing = document.getElementById("unssMissingPayment").checked;
      body.medical_certificate_missing = document.getElementById("unssMissingCertificate").checked;
    }
    // Ligne entiere : la file d'attente ne porte pas de retouches, et un envoi differe qui
    // n'emporterait que les champs saisis effacerait les autres.
    const studentId = isNew ? crypto.randomUUID() : student.id;
    try {
      if (isNew) {
        await enregistrerLigne("unss_students",
          { id: studentId, user_id: session.user_id, licensed: false, deleted: false, ...body });
      } else {
        // L'identifiant reste identique : une correction de division ne duplique pas l'eleve
        // et conserve ses licences, ses voeux et ses inscriptions AS.
        await enregistrerLigne("unss_students", { ...student, ...body }, student);
      }
      // Le voeu 1 est le choix prioritaire de l'eleve : l'inscrire tout de suite au creneau
      // correspondant evite un aller-retour ("Ajouter des eleves" > le retrouver > confirmer)
      // pour ce qui est deja decide. Les voeux 2 et 3 restent proposes (precoches) depuis le
      // creneau, au cas ou la place manque sur le premier choix.
      if (body.wish1_slot_id) await inscrireAutomatiquementVoeu1(studentId, body.wish1_slot_id);
    } catch (erreur) {
      document.getElementById("unssError").textContent =
        erreur.message || "Élève non enregistré. Vérifiez la connexion.";
      return;
    }
    fermerFenetreUnss();
    await loadUnssStudents();
    renderUnssTab();
  });
}

/**
 * Inscrit l'eleve a son creneau de voeu 1, sans doublon si une inscription existe deja (voeu
 * modifie deux fois, ou saisi hors ligne puis rejoue). Silencieuse en cas d'echec reseau : la
 * fiche eleve est deja enregistree, l'inscription se rattrapera au prochain "Ajouter des eleves"
 * plutot que de faire echouer toute la licence pour cette seule etape.
 */
async function inscrireAutomatiquementVoeu1(studentId, slotId) {
  try {
    // unss_memberships est une table suivie (hors-connexion.js) : le filtre s'applique en JS via
    // "ou", pas dans la requete - le chemin direct ci-dessous ne sert qu'au repli non suivi.
    const existantes = await lireTable("unss_memberships",
      `unss_memberships?slot_id=eq.${encodeURIComponent(slotId)}&student_id=eq.${encodeURIComponent(studentId)}&deleted=eq.false&select=id`,
      { ou: r => r.slot_id === slotId && r.student_id === studentId });
    if (existantes.length) return false;
    const ligne = {
      id: crypto.randomUUID(), user_id: session.user_id, slot_id: slotId,
      student_id: studentId, enrolled_at: new Date().toISOString(), updated_at: new Date().toISOString(), deleted: false
    };
    await enregistrerLigne("unss_memberships", ligne);
    // unss_memberships n'est relue qu'une fois par session (chargement paresseux, voir
    // loadUnssInscriptions) : sans ce push, l'eleve resterait absent de l'ecran "Eleves inscrits"
    // tant que l'onglet Creneaux AS n'est pas rouvert depuis zero.
    unssInscriptions.push(ligne);
    return true;
  } catch { return false; /* la fiche eleve reste enregistree ; l'inscription se fera manuellement si besoin */ }
}
