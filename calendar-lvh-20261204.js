/* Complément du calendrier LVH, document établissement mis à jour le 04/12/2026.
 * Lecture seule : n'écrit, ne déplace et ne supprime aucune date déjà enregistrée.
 * Les CCF EPS du document ne sont pas importés : les dates BAC existantes font foi.
 */
(function () {
  const rows = [
    ['sep08-pedago','2026-09-08','','Conseil pédagogique de rentrée scolaire','BANALISEE'],
    ['sep14-15-parents','2026-09-14','2026-09-15','Rencontres PP-Parents','AUTRE'],
    ['sep17-parents','2026-09-17','','Rencontres PP-Parents','AUTRE'],
    ['sep22-cvl-elus','2026-09-22','','CVL et réunion des élus personnels','BANALISEE'],
    ['sep24-conseil-ecole','2026-09-24','','Conseil d’école','BANALISEE'],
    ['sep28-elections-delegues','2026-09-28','','Élections des délégués élèves','AUTRE'],
    ['sep29-conseil-etudiant','2026-09-29','','Conseil d’établissement et tournée L’Étudiant LVH','BANALISEE'],
    ['oct06-ag-delegues','2026-10-06','','Assemblée générale des délégués élèves','AUTRE'],
    ['oct08-elections','2026-10-08','','Élections CVL, délégués CE et personnels','AUTRE'],
    ['oct09-elections-parents','2026-10-09','','Élections des parents','AUTRE'],
    ['oct12-formation-pp','2026-10-12','','Formation PP — Comprendre Parcours Avenir','AUTRE'],
    ['oct13-cesce','2026-10-13','','CESCE','BANALISEE'],
    ['oct15-etudes-sup','2026-10-15','','Présentation des études supérieures aux parents de 1ère et Terminale','AUTRE'],
    ['nov02-reunion-elus','2026-11-02','','Réunion des élus personnels','BANALISEE'],
    ['nov03-cvl-ecole','2026-11-03','','CVL et conseil d’école','BANALISEE'],
    ['nov10-conseil-t1','2026-11-10','','Conseil d’établissement T1','BANALISEE'],
    ['nov16-24-stage-stmg','2026-11-16','2026-11-25','Stages STMG Terminale','AUTRE'],
    ['nov23-25-integration','2026-11-23','2026-11-25','Intégration STMG Agadir','SORTIE'],
    ['nov23-epo','2026-11-23','','1er EPO Terminales','EXAMEN'],
    ['nov25-elus-parents','2026-11-25','','Réunion des élus parents','BANALISEE'],
    ['nov26-27-salon','2026-11-26','2026-11-27','Salon Avenir France','SORTIE'],
    ['nov26-chs','2026-11-26','','CHS et CHSCT n°1','BANALISEE'],
    ['nov27-cross','2026-11-27','','Cross LVH','SORTIE','AS'],
    ['nov28-fin-t1','2026-11-28','','Fin du 1er trimestre','AUTRE'],
    ['dec01-11-conseils','2026-12-01','2026-12-11','Conseils de classe T1 (6e à Terminale)','BANALISEE'],
    ['dec15-parents-bulletins','2026-12-15','','Rencontres parents et remise des bulletins 6e-5e','AUTRE'],
    ['dec17-parents-bulletins','2026-12-17','','Rencontres parents et remise des bulletins 4e-3e','AUTRE'],
    ['dec18-parcoursup-info','2026-12-18','','Parcoursup : ouverture du site d’information 2027','AUTRE'],
    ['jan05-parents-2gt','2027-01-05','','Réunion parents-professeurs 2GT — orientation et fiche dialogue','AUTRE'],
    ['jan07-parents-lycee','2027-01-07','','Réunion parents-professeurs 1ère et Terminale — Parcoursup','AUTRE'],
    ['jan12-galette','2027-01-12','','Galette et vœux à 12 h','AUTRE'],
    ['jan12-elus','2027-01-12','','Réunion des élus personnels','BANALISEE'],
    ['jan18-22-stages','2027-01-18','2027-01-22','Stage découverte 3e et stage STMG 1ère','AUTRE'],
    ['jan18-parcoursup','2027-01-18','','Parcoursup : ouverture des inscriptions et formulation des vœux','AUTRE'],
    ['jan18-22-pix-term','2027-01-18','2027-01-22','PIX Terminales','EXAMEN'],
    ['jan19-epo','2027-01-19','','2e EPO Terminales','EXAMEN'],
    ['jan20-prepa-code','2027-01-20','','Préparation de la Nuit du Code','AUTRE'],
    ['jan21-parcoursup-parents','2027-01-21','','Présentation Parcoursup aux parents de Terminale','AUTRE'],
    ['jan25-27-bac-blanc','2027-01-25','2027-01-27','Bac blanc GT — spécialités Terminale et philosophie','EXAMEN'],
    ['jan25-epo-premiere','2027-01-25','','1er EPO Premières','EXAMEN'],
    ['jan28-eam','2027-01-28','','EAM blanc 1ère','EXAMEN'],
    ['jan29-bac-francais','2027-01-29','','EAF blanc 1ère','EXAMEN'],
    ['jan31-feb04-escalade','2027-01-31','2027-02-04','Stage escalade','SORTIE','AS'],
    ['feb02-03-seminaire','2027-02-02','2027-02-03','Séminaire de zone','BANALISEE'],
    ['feb05-rapports','2027-02-05','','Remise des rapports de stage 3e','AUTRE'],
    ['feb06-pacanambo','2027-02-06','','Spectacle Pacanambo — salle polyvalente','AUTRE'],
    ['feb11-12-pacanambo','2027-02-11','2027-02-12','Spectacle Pacanambo — salle polyvalente','AUTRE'],
    ['feb11-12-speed','2027-02-11','2027-02-12','Speed dating STMG','AUTRE'],
    ['mar11-parcoursup','2027-03-11','','Parcoursup : dernier jour de formulation des vœux','AUTRE'],
    ['mar13-fin-t2','2027-03-13','','Fin du 2e trimestre','AUTRE'],
    ['mar15-conseils-etlv','2027-03-15','','Conseils de classe T2 et ETLV Terminale STMG','BANALISEE'],
    ['mar16-conseils-cvl','2027-03-16','','Conseils de classe T2, CVL et réunion des élus personnels','BANALISEE'],
    ['mar17-conseils','2027-03-17','','Conseils de classe T2','BANALISEE'],
    ['mar18-conseils-ecole','2027-03-18','','Conseils de classe T2 et conseil d’école','BANALISEE'],
    ['mar19-conseils-mismun','2027-03-19','','Conseils de classe T2 et MISMUN','BANALISEE'],
    ['mar20-21-mismun','2027-03-20','2027-03-21','MISMUN','SORTIE'],
    ['mar22-second-degre','2027-03-22','','Conseil du second degré','BANALISEE'],
    ['mar22-conseils','2027-03-22','','Conseils de classe T2','BANALISEE'],
    ['mar23-conseil-t2','2027-03-23','','Conseil d’établissement T2','BANALISEE'],
    ['mar23-conseils','2027-03-23','','Conseils de classe T2','BANALISEE'],
    ['mar24-conseils','2027-03-24','','Conseils de classe T2','BANALISEE'],
    ['mar25-dnb-bfi','2027-03-25','','DNB blanc et BFI blanc','EXAMEN'],
    ['mar25-conseils','2027-03-25','','Conseils de classe T2','BANALISEE'],
    ['mar26-dnb','2027-03-26','','DNB blanc','EXAMEN'],
    ['mar26-bfi','2027-03-26','','BFI blanc','EXAMEN'],
    ['mar26-talents','2027-03-26','','Soirée LVH — Incroyables talents','AUTRE'],
    ['mar29-epo','2027-03-29','','2e EPO Premières','EXAMEN'],
    ['apr01-parcoursup','2027-04-01','','Parcoursup : dernier jour de confirmation des vœux et finalisation des dossiers','AUTRE'],
    ['apr02-oraux-dnb','2027-04-02','','Oraux blancs DNB','EXAMEN'],
    ['apr05-07-francais','2027-04-05','2027-04-07','Oraux blancs de français 1ère','EXAMEN'],
    ['apr08-09-llcer','2027-04-08','2027-04-09','Oraux blancs LLCER','EXAMEN'],
    ['apr09-eam','2027-04-09','','EAM blanc 1ère','EXAMEN'],
    ['apr10-orientation','2027-04-10','','Forum de l’Orientation 2ndes — 4e édition','AUTRE'],
    ['apr12-eaf-eam','2027-04-12','','EAF blanc 1ère','EXAMEN'],
    ['apr14-16-bfi','2027-04-14','2027-04-16','Oraux Bac blanc BFI','EXAMEN'],
    ['may10-assr','2027-05-10','','ASSR collège','EXAMEN'],
    ['may10-francais','2027-05-10','','Devoir commun de français 2GT — 2 h','EXAMEN'],
    ['may10-12-grand-oral','2027-05-10','2027-05-12','Oral blanc du Grand Oral Terminale','EXAMEN'],
    ['may13-csd','2027-05-13','','CSD n°2','BANALISEE'],
    ['may14-gestion','2027-05-14','','Oral de gestion 1STMG et épreuve coefficient 5 1ères SDGN','EXAMEN'],
    ['may21-code','2027-05-21','','Nuit du Code — 14 h à 21 h','AUTRE'],
    ['may24-27-pix-3e','2027-05-24','2027-05-27','PIX 3e','EXAMEN'],
    ['may28-fin-t3-term','2027-05-28','','Fin du 3e trimestre Terminale','AUTRE'],
    ['may31-conseils-term','2027-05-31','','Conseils de classe T3 Terminale','BANALISEE'],
    ['jun02-parcoursup','2027-06-02','','Parcoursup : réponses des formations','AUTRE'],
    ['jun04-fin-t3','2027-06-04','','Fin du 3e trimestre 3e, 2GT et 1ère','AUTRE'],
    ['jun07-moharrem','2027-06-07','','1er Moharrem — à confirmer','VACANCES'],
    ['jun07-jul03-stage-2gt','2027-06-07','2027-07-03','Stage 2GT : fenêtre possible du 7 juin au 3 juillet (1 à 2 semaines à préciser)','AUTRE'],
    ['jun08-10-conseils-lycee','2027-06-08','2027-06-10','Conseils de classe T3 Lycée','BANALISEE'],
    ['jun11-fin-t3','2027-06-11','','Fin du 3e trimestre 6e, 5e et 4e','AUTRE'],
    ['jun14-conseils-college','2027-06-14','','Conseils de classe T3 Collège','BANALISEE'],
    ['jun15-chs','2027-06-15','','CHS et CHSCT n°2 et réunion des élus personnels','BANALISEE'],
    ['jun16-conseils-college','2027-06-16','','Conseils de classe T3 Collège','BANALISEE'],
    ['jun17-cvl-ecole','2027-06-17','','CVL et conseil d’école','BANALISEE'],
    ['jun18-conseils-college','2027-06-18','','Conseils de classe T3 Collège','BANALISEE'],
    ['jun21-elus-parents','2027-06-21','','Réunion des élus parents','BANALISEE'],
    ['jun24-conseil-t3','2027-06-24','','Conseil d’établissement T3','BANALISEE'],
    ['jun28-cesce','2027-06-28','','CESCE','BANALISEE'],
    ['jun29-pedago','2027-06-29','','Conseil pédagogique','BANALISEE']
  ];
  const normal = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const day = millis => { const d = new Date(Number(millis)); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
  const events = rows.map(([key,start,end,label,kind,category]) => Object.freeze({
    id:'lvh-2026-2027-'+key, label, kind, start_date_epoch_millis:new Date(start+'T12:00:00').getTime(), end_date_epoch_millis:new Date((end||start)+'T12:00:00').getTime(),
    comment:'Calendrier établissement LVH 2026-2027 — mise à jour du 04/12/2026', referenceCalendar:true, referenceCategory:category||'ETABLISSEMENT', deleted:false
  }));
  // Ancien import : quelques lignes regroupaient deux épreuves dans un même intitulé.
  const legacyCoverage = {
    'lvh-2026-2027-may10-assr':['may10-assr-grand-oral'],
    'lvh-2026-2027-may10-12-grand-oral':['may10-assr-grand-oral','may11-12-grand-oral']
  };
  function merge(existing) {
    const saved = [...existing];
    for (const event of events) {
      const sameLabel = saved.filter(e => !e.deleted && normal(e.label) === normal(event.label));
      let covered = true;
      for (let d = new Date(event.start_date_epoch_millis); d.getTime() <= event.end_date_epoch_millis; d.setDate(d.getDate()+1)) {
        const iso = day(d.getTime());
        if (!sameLabel.some(e => day(e.start_date_epoch_millis) <= iso && day(e.end_date_epoch_millis) >= iso)) { covered = false; break; }
      }
      const legacy = legacyCoverage[event.id];
      const duplicate = saved.some(e => e.id === event.id) || covered || (legacy && legacy.every(key => saved.some(e => e.id === 'lvh-2026-2027-'+key)));
      if (!duplicate) saved.push(event);
    }
    return saved.filter(e => !e.deleted).sort((a,b) => Number(a.start_date_epoch_millis)-Number(b.start_date_epoch_millis));
  }
  globalThis.EpsLvhCalendar = Object.freeze({ events:Object.freeze(events), merge });
})();
