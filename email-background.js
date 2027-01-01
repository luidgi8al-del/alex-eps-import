/**
 * Suivi des e-mails AS envoyes en arriere-plan.
 *
 * Le serveur envoie la campagne meme si la page est fermee (schema_email_arriere_plan.sql). Ici,
 * une petite fenetre en bas de l'ecran suit l'avancement, puis annonce "E-mails envoyes" avec une
 * croix pour la fermer. La croix est enregistree sur le compte : la fenetre ne revient ni sur ce
 * navigateur, ni sur l'application. Meme logique dans l'application (EnvoisEmailSuivi.kt).
 */
(function () {
  const SELECTION = 'campaign_id,status,total,error_message,created_at,updated_at,finished_at,'
    + 'eps_email_campaigns(subject,sent_count,failed_count,missing_count)';
  const ACTIF = ['queued', 'running'];
  const etat = { jobs: [], timer: null, masques: new Set(), deja: new Set(), relance: 0, indisponible: false, rappels: [] };
  try { JSON.parse(sessionStorage.getItem('eps_email_jobs_masques') || '[]').forEach(id => etat.masques.add(id)); } catch { /* rien */ }

  const connecte = () => typeof session !== 'undefined' && session && session.access_token;
  const texte = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[c]));
  const fonction = () => `${SUPABASE_URL}/functions/v1/eps-as-slot-email`;

  /** Le serveur accepte-t-il l'envoi en arriere-plan ? Faux tant que le SQL n'est pas lance. */
  async function disponible() {
    try {
      const response = await apiFetch(fonction(), { method: 'POST', body: JSON.stringify({ mode: 'attachment_capabilities' }) });
      if (!response.ok) return false;
      return (await response.json()).background === true;
    } catch { return false; }
  }

  // Sous toutes les fenetres du site (1100 et plus) : la carte ne masque jamais un bouton d'une
  // fenetre ouverte, et reapparait des que celle-ci se ferme.
  function style() {
    if (document.getElementById('epsEmailJobsStyle')) return;
    const css = document.createElement('style');
    css.id = 'epsEmailJobsStyle';
    css.textContent = `
      .eps-email-jobs{position:fixed;right:16px;bottom:16px;z-index:1000;display:flex;flex-direction:column;gap:10px;width:min(360px,calc(100vw - 32px));pointer-events:none}
      .eps-email-job{pointer-events:auto;position:relative;background:var(--surface,#fff);color:var(--text,#173a57);border:1px solid var(--border,#dce6ee);border-radius:var(--radius-md,16px);box-shadow:0 10px 30px rgba(18,58,85,.18);padding:14px 44px 14px 16px;font-size:14px;line-height:1.45;}
      .eps-email-job.nouvelle{animation:epsEmailJobIn .25s ease-out}
      .eps-email-job[data-etat="done"]{border-color:var(--success,#168b6d);background:var(--success-soft,#dff6ec)}
      .eps-email-job[data-etat="paused"]{border-color:var(--warning,#986617);background:var(--warning-soft,#fff1d2)}
      .eps-email-job b{display:block;font-size:15px;margin-bottom:2px}
      .eps-email-job .sujet{color:var(--text-secondary,#61798c);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .eps-email-job .compte{font-variant-numeric:tabular-nums;font-weight:600;margin-top:6px}
      .eps-email-job .barre{height:6px;border-radius:3px;background:var(--primary-soft,#e8f4fc);margin-top:8px;overflow:hidden}
      .eps-email-job .barre i{display:block;height:100%;background:var(--primary,#087dca);transition:width .4s}
      .eps-email-job .note{color:var(--text-secondary,#61798c);font-size:13px;margin-top:6px}
      .eps-email-job .erreur{color:var(--danger,#c62828);font-size:13px;margin-top:6px;word-break:break-word}
      .eps-email-job .reprendre{margin-top:10px;border:0;border-radius:var(--radius-sm,10px);background:var(--primary,#087dca);color:#fff;font-weight:600;padding:8px 14px;cursor:pointer}
      .eps-email-job .reprendre:disabled{opacity:.6;cursor:wait}
      .eps-email-job .fermer{position:absolute;top:8px;right:8px;width:30px;height:30px;border:0;border-radius:50%;background:transparent;color:inherit;font-size:20px;line-height:1;cursor:pointer}
      .eps-email-job .fermer:hover{background:rgba(23,58,87,.08)}
      .eps-email-job button:focus-visible{outline:none;box-shadow:var(--focus-ring,0 0 0 3px rgba(8,125,202,.24))}
      @keyframes epsEmailJobIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
      @media (prefers-reduced-motion:reduce){.eps-email-job.nouvelle{animation:none}.eps-email-job .barre i{transition:none}}`;
    document.head.appendChild(css);
  }

  function conteneur() {
    let zone = document.getElementById('epsEmailJobs');
    if (!zone) {
      style();
      zone = document.createElement('div');
      zone.id = 'epsEmailJobs';
      zone.className = 'eps-email-jobs';
      zone.setAttribute('role', 'status');
      zone.setAttribute('aria-live', 'polite');
      document.body.appendChild(zone);
    }
    return zone;
  }

  function carte(job) {
    const campagne = job.eps_email_campaigns || {};
    const envoyes = Number(campagne.sent_count || 0), total = Number(job.total || 0);
    const echecs = Number(campagne.failed_count || 0), sansAdresse = Number(campagne.missing_count || 0);
    const sujet = campagne.subject ? `<div class="sujet">« ${texte(campagne.subject)} »</div>` : '';
    let corps;
    if (job.status === 'done') {
      corps = `<b>✓ E-mails envoyés</b>${sujet}<div class="compte">${envoyes} / ${total} envoyé${envoyes > 1 ? 's' : ''}</div>`
        + (echecs ? `<div class="erreur">${echecs} échec${echecs > 1 ? 's' : ''} : voir l’historique des e-mails.</div>` : '')
        + (sansAdresse ? `<div class="note">${sansAdresse} élève${sansAdresse > 1 ? 's' : ''} sans adresse adaptée, non prévenu${sansAdresse > 1 ? 's' : ''}.</div>` : '');
    } else if (job.status === 'paused') {
      corps = `<b>⚠ Envoi interrompu</b>${sujet}<div class="compte">${envoyes} / ${total} envoyé${envoyes > 1 ? 's' : ''}</div>`
        + `<div class="erreur">${texte(job.error_message || 'Gmail a refusé un message.')}</div>`
        + `<div class="note">Gmail limite parfois les envois : réessayez dans quelques minutes. Ceux qui ont déjà reçu le message ne le recevront pas deux fois.</div>`
        + `<button type="button" class="reprendre">Reprendre l’envoi</button>`;
    } else {
      const part = total ? Math.min(100, Math.round(envoyes / total * 100)) : 0;
      corps = `<b>Envoi des e-mails en cours…</b>${sujet}<div class="compte">${envoyes} / ${total}</div>`
        + `<div class="barre"><i style="width:${part}%"></i></div>`
        + `<div class="note">Vous pouvez fermer cette page : l’envoi continue et une fenêtre vous préviendra à la fin.</div>`;
    }
    const element = document.createElement('div');
    element.className = 'eps-email-job';
    element.dataset.etat = job.status === 'done' || job.status === 'paused' ? job.status : 'running';
    // Seule une carte qui apparait (ou change d'etat) s'anime, pas chaque actualisation.
    const cle = `${job.campaign_id}:${element.dataset.etat}`;
    if (!etat.deja.has(cle)) { etat.deja.add(cle); element.classList.add('nouvelle'); }
    element.dataset.campagne = job.campaign_id;
    element.innerHTML = corps + '<button type="button" class="fermer" aria-label="Fermer">×</button>';
    element.querySelector('.fermer').onclick = () => fermer(job);
    const reprendre = element.querySelector('.reprendre');
    if (reprendre) reprendre.onclick = () => reprendreEnvoi(job, reprendre);
    return element;
  }

  /** Rappel AS parti du serveur aux professeurs accompagnants (voir eps-as-event-reminders). */
  function carteRappel(rappel) {
    const element = document.createElement('div');
    element.className = 'eps-email-job';
    element.dataset.etat = 'done';
    const cle = `rappel:${rappel.deliveryId}`;
    if (!etat.deja.has(cle)) { etat.deja.add(cle); element.classList.add('nouvelle'); }
    const jour = new Date(rappel.sentAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rappel.eventDate || '')
      ? new Date(rappel.eventDate + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
    const n = rappel.recipients.length;
    element.innerHTML = `<b>✓ Rappel envoyé aux professeurs accompagnants</b>`
      + `<div class="sujet">« ${texte(rappel.label)} »${date ? ' — ' + texte(date) : ''}</div>`
      + `<div class="note">Envoyé le ${texte(jour)}${n ? ` à ${texte(rappel.recipients.join(', '))}` : ''}, avec la liste des élèves en PDF.</div>`
      + '<button type="button" class="fermer" aria-label="Fermer">×</button>';
    element.querySelector('.fermer').onclick = () => fermerRappel(rappel);
    return element;
  }

  async function fermerRappel(rappel) {
    etat.rappels = etat.rappels.filter(r => r.deliveryId !== rappel.deliveryId);
    afficher();
    try { await globalThis.AsAdministrationTracking?.acknowledgeReminder(rappel); }
    catch { /* la fenetre reviendra au prochain chargement : rien n'est perdu */ }
  }

  /** Appele par l'accueil avec les rappels pas encore vus. */
  function rappels(liste) {
    etat.rappels = Array.isArray(liste) ? liste : [];
    if (document.body) afficher();
  }

  function afficher() {
    const visibles = etat.jobs.filter(job => !(ACTIF.includes(job.status) && etat.masques.has(job.campaign_id)));
    const zone = visibles.length || etat.rappels.length || document.getElementById('epsEmailJobs') ? conteneur() : null;
    if (!zone) return;
    // Sur telephone, au-dessus de la barre de navigation du bas plutot que par-dessus.
    const nav = document.getElementById('mobileBottomNav');
    const hauteurNav = nav && getComputedStyle(nav).display !== 'none' ? nav.getBoundingClientRect().height : 0;
    zone.style.bottom = `${16 + hauteurNav}px`;
    zone.replaceChildren(...etat.rappels.map(carteRappel), ...visibles.map(carte));
  }

  async function fermer(job) {
    if (ACTIF.includes(job.status)) {
      // En cours : on cache seulement l'avancement. La fenetre de fin reviendra.
      etat.masques.add(job.campaign_id);
      try { sessionStorage.setItem('eps_email_jobs_masques', JSON.stringify([...etat.masques])); } catch { /* rien */ }
      afficher();
      return;
    }
    if (job.status === 'paused') {
      const reste = Math.max(0, Number(job.total || 0) - Number(job.eps_email_campaigns?.sent_count || 0));
      if (!(await EpsDialog.confirm(`Fermer sans reprendre ? Les ${reste} e-mail(s) restant(s) ne partiront pas.`))) return;
    }
    etat.jobs = etat.jobs.filter(item => item.campaign_id !== job.campaign_id);
    afficher();
    try {
      await apiFetch(`${SUPABASE_URL}/rest/v1/eps_email_jobs?campaign_id=eq.${encodeURIComponent(job.campaign_id)}`, {
        method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ acknowledged_at: new Date().toISOString() })
      });
    } catch { /* la fenetre reviendra au prochain chargement : rien n'est perdu */ }
  }

  async function reprendreEnvoi(job, bouton) {
    bouton.disabled = true; bouton.textContent = 'Reprise…';
    try {
      const response = await apiFetch(fonction(), { method: 'POST', body: JSON.stringify({ mode: 'resume_background', campaignId: job.campaign_id }) });
      const bilan = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(bilan.error || 'La reprise a échoué.');
    } catch (erreur) {
      EpsDialog.alert(erreur.message || 'La reprise a échoué. Réessayez plus tard.');
    }
    actualiser();
  }

  /** Une campagne qui n'avance plus depuis 2 minutes : on reveille le serveur (filet de securite). */
  function relancerSiBloque() {
    const bloque = etat.jobs.some(job => ACTIF.includes(job.status) && Date.now() - Date.parse(job.updated_at || job.created_at) > 120000);
    if (!bloque || Date.now() - etat.relance < 120000) return;
    etat.relance = Date.now();
    apiFetch(fonction(), { method: 'POST', body: JSON.stringify({ mode: 'worker' }) }).catch(() => {});
  }

  function planifier() {
    clearTimeout(etat.timer);
    if (etat.indisponible || !etat.jobs.some(job => ACTIF.includes(job.status))) return;
    etat.timer = setTimeout(actualiser, document.hidden ? 60000 : 8000);
  }

  async function actualiser() {
    if (!connecte() || etat.indisponible || navigator.onLine === false) return;
    try {
      const response = await apiFetch(`${SUPABASE_URL}/rest/v1/eps_email_jobs?select=${SELECTION}&acknowledged_at=is.null&order=created_at.desc&limit=5`);
      if (!response.ok) {
        // Table absente : le SQL n'est pas encore lance. On ne redemande pas a chaque page.
        if (response.status === 404 || response.status === 400) etat.indisponible = true;
        return;
      }
      etat.jobs = await response.json();
      afficher();
      relancerSiBloque();
    } catch { /* hors ligne ou session : on reessaiera */ }
    finally { planifier(); }
  }

  /** Apres un envoi lance depuis cette page : la fenetre de suivi apparait tout de suite. */
  function suivre() { etat.indisponible = false; actualiser(); }

  document.addEventListener('visibilitychange', () => { if (!document.hidden) actualiser(); });
  window.addEventListener('online', () => actualiser());
  window.addEventListener('load', () => setTimeout(actualiser, 2500));

  globalThis.EpsEmailBackground = { disponible, suivre, actualiser, rappels };
})();
