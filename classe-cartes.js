/* Présentation compacte de la classe : réutilise les données, droits et actions existants. */
(function(){
  const icons={eleves:'<circle cx="9" cy="8" r="3"/><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',evaluations:'<rect x="5" y="5" width="14" height="17" rx="2"/><rect x="9" y="2" width="6" height="5" rx="1"/><path d="M9 12h6m-6 5h6"/>',suivi:'<path d="m3 6 2 2 3-4m3 2h10M3 14l2 2 3-4m3 2h10M3 22l2-2m6 2h10"/>',dispenses:'<path d="M20.5 5.5a5 5 0 0 0-7 0L12 7l-1.5-1.5a5 5 0 0 0-7 7L12 21l8.5-8.5a5 5 0 0 0 0-7Z"/>',documents:'<path d="M3 7V5a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/>',groupes:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="8" y="14" width="8" height="7" rx="1"/><path d="M6.5 10v3h11v-3M12 13v1"/>'};
  const icon=key=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key]||''}</svg>`;
  function ecDessinerClasseCartes(panel){
    const {row,label}=dashboardClass,{cours,choisi,cycle,seance}=ecCoursRetenu();
    const preparation=preparationSeancePourClasse(row.id),statuts=Object.values(preparation?.statuts||{});
    const nbEval=dashboardEvaluations.filter(e=>!e.deleted).length+dashboardTests.filter(t=>!t.deleted).length;
    const dispenses=dashboardDispenses.filter(d=>!d.deleted&&dispenseEnCours(d)).length;
    const groupes=ecEquipes.filter(g=>!g.deleted).length,alertes=ecAlertesSuiviClasse().length,documents=ecDocumentsManquants();
    const activity=choisi?.activite?.apsa_name||cycle?.apsa_name||'Aucun cours programmé';
    const horaire=choisi?[libelleJour(JOURS_SEMAINE[choisi.jour]),choisi.creneau.start_time?String(choisi.creneau.start_time).slice(0,5):''].filter(Boolean).join(' · '):'Renseignez la programmation de cette période';
    const cartes=[['eleves','Élèves',ecPluriel(dashboardStudents.length,'élève')],['evaluations','Évaluations',ecPluriel(nbEval,'évaluation')],['suivi','Suivi de classe',`${alertes} à traiter`,alertes?'urgent':''],['dispenses','Dispenses',`${dispenses} en cours`,dispenses?'info':''],['documents','Documents',`${documents} à rendre`,documents?'todo':''],['groupes','Groupes',ecPluriel(groupes,'composition')]];
    panel.innerHTML=`<section class="ec-ecran ec-classe-compacte">
      <header class="ec-cards-head"><button type="button" class="ec-cards-back" data-ec-retour>← Mes classes</button><div class="ec-cards-overview"><div class="ec-cards-title"><h2>${ecTexte(label)}</h2><div><span>${ecPluriel(dashboardStudents.length,'élève')}</span><span class="ec-cards-period">P${dashboardPeriod}</span></div></div>
        <section class="ec-cards-session"><strong>${ecTexte(activity)}</strong><small>${ecTexte(horaire)}${seance?` · Séance ${seance.numero} / ${seance.total}`:''}</small>
          ${cours.length>1?`<label class="ec-cards-course">Cours<select id="ecCardsCourse">${cours.map(c=>`<option value="${ecTexte(c.creneau.id)}" ${c.creneau.id===choisi?.creneau.id?'selected':''}>${ecTexte(libelleJour(JOURS_SEMAINE[c.jour]))} · ${ecTexte(c.creneau.start_time||'')} · ${ecTexte(c.activite.apsa_name)}</option>`).join('')}</select></label>`:''}
          <button type="button" id="ecPreparerSeance" class="ec-cards-start">${preparation?'Séance en cours':'Commencer la séance'}</button>
          ${preparation?`<small>${statuts.filter(s=>s==='present').length} présents · ${statuts.filter(s=>s!=='present').length} écartés des outils</small><button type="button" class="secondary" id="ecTerminerSeance">Terminer la séance</button>`:''}
        </section></div></header>
      <div class="ec-corps ec-cards-body">
        <nav class="ec-cards-grid" aria-label="Rubriques de la classe">${cartes.map(([vue,titre,detail,pastille])=>`<button type="button" class="ec-cards-tile" data-vue="${vue}">${icon(vue)}<b>${titre}</b><small>${pastille?`<span class="ui-pill ui-pill-${pastille}">${ecTexte(detail)}</span>`:ecTexte(detail)}</small></button>`).join('')}</nav>
        <div class="ec-cards-links"><button type="button" class="secondary" data-vue="cours">Cours du cycle</button><button type="button" class="secondary" data-vue="recap">Bilan de classe</button></div>
        <details class="ec-cards-notes"><summary>Bloc-notes · ${notesClasse.length}</summary><button type="button" class="secondary" id="ajoutNote">＋ Ajouter une note</button>${notesClasse.length?notesClasse.map(n=>`<button type="button" class="ec-note" data-ec-note="${ecTexte(n.id)}"><span>${ecTexte(n.content)}</span><small>${ecDateCourte(n.created_at)}</small></button>`).join(''):'<p>Aucune note pour cette classe.</p>'}</details>
        <details class="ec-cards-options"><summary>Organisation de la classe</summary><div><button type="button" class="secondary" data-classe-action="schedule">Emploi du temps</button><button type="button" class="secondary" data-classe-action="edit">Modifier la classe</button><button type="button" class="secondary" id="ecSyncRond">Synchroniser</button></div></details>
      </div></section>`;
    panel.querySelector('[data-ec-retour]').onclick=()=>toggleClasseAccordeon(true);
    panel.querySelectorAll('[data-vue]').forEach(b=>b.onclick=()=>ecAller(b.dataset.vue));
    panel.querySelector('#ecPreparerSeance').onclick=ouvrirPreparationSeance;
    panel.querySelector('#ecTerminerSeance')?.addEventListener('click',terminerPreparationSeance);
    panel.querySelector('[data-classe-action="schedule"]').onclick=()=>openClassSchedule(row,label);
    panel.querySelector('[data-classe-action="edit"]').onclick=()=>openEditImport(row);
    panel.querySelector('#ecSyncRond').onclick=synchroniserClasses;
    panel.querySelector('#ajoutNote').onclick=ajouterNoteClasse;
    panel.querySelectorAll('[data-ec-note]').forEach(b=>{const note=notesClasse.find(n=>String(n.id)===b.dataset.ecNote);b.onclick=()=>modifierNoteClasse(note);ecAppuiLong(b,()=>supprimerNoteClasse(note.id));});
    panel.querySelector('#ecCardsCourse')?.addEventListener('change',event=>{ecCreneauChoisi=event.target.value;const c=cours.find(c=>c.creneau.id===ecCreneauChoisi);if(c)dashboardJour=JOURS_SEMAINE[c.jour];dashboardSeanceManuelle=null;renderClassDashboard();});
  }
  globalThis.ecDessinerClasseCartes=ecDessinerClasseCartes;
})();
