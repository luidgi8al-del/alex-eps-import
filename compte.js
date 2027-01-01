/*
 * Compte et etablissement : connexion, lien de mot de passe, rattachement par code.
 *
 * Sorti d'index.html. Script classique, comme les dix autres fichiers du site :
 * les fonctions restent accessibles depuis les autres fichiers sans rien exporter,
 * et ce fichier est charge avant le script principal qui s'en sert.
 */

// ---- Auth ----
let passwordLinkSession = null;
async function sendPasswordSetupLink(email) {
  const redirectTo = `${location.origin}${location.pathname}`;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email })
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.msg || body.message || "Impossible d’envoyer le lien de mot de passe.");
  }
}
async function preparePasswordLink() {
  const params = new URLSearchParams(location.hash.startsWith("#") ? location.hash.slice(1) : "");
  const type = params.get("type");
  const accessToken = params.get("access_token");
  if (!accessToken || !["invite", "recovery"].includes(type)) return false;
  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}` } });
  const user = await userResponse.json();
  if (!userResponse.ok || !user?.id) {
    history.replaceState(null, "", location.pathname + location.search);
    document.getElementById("authError").textContent = "Ce lien a expiré. Demandez à l’administrateur de renvoyer une invitation.";
    return false;
  }
  passwordLinkSession = { access_token: accessToken, refresh_token: params.get("refresh_token") || "", user, type };
  document.getElementById("authTitle").textContent = type === "invite" ? "Créer votre mot de passe" : "Choisir un nouveau mot de passe";
  document.getElementById("email").value = user.email || "";
  document.getElementById("email").readOnly = true;
  document.getElementById("password").value = "";
  document.getElementById("password").autocomplete = "new-password";
  document.getElementById("authSubmitBtn").textContent = "Enregistrer mon mot de passe";
  document.getElementById("authRecoverBtn").style.display = "none";
  showAuthView();
  return true;
}
document.getElementById("authRecoverBtn").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const feedback = document.getElementById("authError");
  feedback.className = "error";
  if (!email) { feedback.textContent = "Saisissez votre adresse e-mail pour recevoir un lien."; return; }
  try {
    await sendPasswordSetupLink(email);
    feedback.className = "ok";
    feedback.textContent = "Si cette adresse correspond à un compte, un lien de mot de passe vous sera envoyé.";
  } catch (error) { feedback.textContent = error.message; }
});

document.getElementById("authSubmitBtn").addEventListener("click", async () => {
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;
  const errorEl = document.getElementById("authError");
  errorEl.className = "error";
  errorEl.textContent = "";
  if (passwordLinkSession) {
    if (password.length < 6) { errorEl.textContent = "Choisissez un mot de passe d’au moins 6 caractères."; return; }
    try {
      const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
        method: "PUT",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${passwordLinkSession.access_token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ password })
      });
      const user = await res.json();
      if (!res.ok) throw new Error(user.msg || user.message || "Le mot de passe n’a pas été enregistré.");
      saveSession({ access_token: passwordLinkSession.access_token, refresh_token: passwordLinkSession.refresh_token, user_id: user.id, email: user.email });
      passwordLinkSession = null;
      history.replaceState(null, "", location.pathname + location.search);
      showMainView();
    } catch (e) { errorEl.textContent = e.message; }
    return;
  }
  if (!email || password.length < 6) {
    errorEl.textContent = "Email requis, mot de passe d'au moins 6 caractères.";
    return;
  }
  const path = "/auth/v1/token?grant_type=password";
  try {
    const res = await fetch(SUPABASE_URL + path, {
      method: "POST",
      headers: { "apikey": SUPABASE_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json();
    if (!res.ok) {
      const rawMessage = data.error_description || data.msg || data.message || "Échec de l'authentification.";
      throw new Error(rawMessage);
    }
    if (!data.access_token) {
      errorEl.textContent = "Réponse inattendue du serveur.";
      return;
    }
    saveSession({ access_token: data.access_token, refresh_token: data.refresh_token, user_id: data.user.id, email: data.user.email });
    showMainView();
  } catch (e) {
    errorEl.className = "error";
    errorEl.textContent = e.message;
  }
});

async function verifierAtelierEPPCSAvantDeconnexion(effacer = false) {
  const atelier = globalThis.EPSAtelierEPPCS;
  if (atelier?.hasUnsavedDraft?.()) {
    EpsDialog.alert(`${effacer ? 'Effacement' : 'Déconnexion'} annulé${effacer ? '' : 'e'} : une note EPPCS n’est pas encore enregistrée.\n\nRevenez dans Cours → Atelier EPPCS et choisissez « Enregistrer mes notes » pour la conserver, puis réessayez.`);
    return false;
  }
  const lireEtatEPPCS = async () => {
    // La copie persistée protège les saisies d'une visite précédente, même si
    // l'atelier n'a pas encore été ouvert dans cette fenêtre.
    if (globalThis.EPPCSStore && session?.user_id) {
      const reader = globalThis.EPPCSStore.create({userId: session.user_id, getSession: () => session});
      try { return await reader.load(); } finally { reader.destroy(); }
    }
    return atelier?.getState?.();
  };
  let state = await lireEtatEPPCS();
  const atelierUtilise = state?.library || Object.keys(state?.notes || {}).length || state?.status?.pending || state?.conflicts?.length;
  // Un professeur qui n'utilise pas EPPCS ne doit pas attendre une requête
  // Supabase supplémentaire (ou sa temporisation) à chaque déconnexion.
  if (navigator.onLine && atelierUtilise) { await atelier?.sync?.(); state = await lireEtatEPPCS(); }
  if (state?.status?.pending || state?.conflicts?.length) {
    EpsDialog.alert(`${effacer ? 'Effacement' : 'Déconnexion'} annulé${effacer ? '' : 'e'} : des cours ou notes EPPCS attendent leur envoi, ou deux versions restent à départager.\n\nLes données sont conservées sur cet appareil. Ouvrez Cours → Atelier EPPCS pour consulter l’état de l’envoi et conserver une sauvegarde.`);
    return false;
  }
  if (effacer && await globalThis.EPPCSStore?.hasPendingAllLocal()) {
    EpsDialog.alert('Effacement annulé : une autre copie EPPCS de cet appareil contient des modifications non synchronisées.\n\nAucune copie n’a été effacée. Connectez-vous au compte concerné pour terminer l’envoi et conserver une sauvegarde.');
    return false;
  }
  return true;
}

async function deconnecterEnSecurite() {
  const bouton = document.getElementById("logoutBtn");
  bouton.disabled = true;
  try {
    if (!await verifierAtelierEPPCSAvantDeconnexion()) return false;
    const copieLocale = modeHorsConnexion || await demarrerModeHorsConnexion();
    if (copieLocale) {
      // Un dernier envoi est tenté quand Internet est disponible. La décision repose ensuite sur
      // le contenu réel de la file locale, pas sur un voyant qui pourrait dater de quelques secondes.
      if (navigator.onLine) await copieLocale.synchroniser();
      const [{countPendingOperations},{countConflicts}] = await Promise.all([
        import('./pwa/sync/outbox.js'), import('./pwa/sync/conflicts.js')
      ]);
      const pending = await countPendingOperations(), conflicts = await countConflicts();
      if (pending || conflicts) {
        const details = [
          pending ? `${pending} modification${pending > 1 ? 's' : ''} à envoyer` : '',
          conflicts ? `${conflicts} conflit${conflicts > 1 ? 's' : ''} à régler` : ''
        ].filter(Boolean).join(' et ');
        EpsDialog.alert(`Déconnexion annulée : ${details}.\n\nVos saisies restent conservées sur cet appareil. ${navigator.onLine ? 'Ouvrez Réglage → Compte web / synchronisation pour terminer.' : 'Reconnectez Internet, puis attendez le voyant vert avant de vous déconnecter.'}`);
        return false;
      }
    }
  } catch (error) {
    EpsDialog.alert(`Déconnexion annulée : la copie locale n’a pas pu être vérifiée.\n\nVos données sont conservées. Réessayez ou vérifiez Réglage → Compte web / synchronisation.`);
    return false;
  } finally { bouton.disabled = false; }
  // La session est fermée, mais la copie hors connexion propre à ce compte reste sur l'appareil.
  // Elle ne devient de nouveau accessible qu'après l'authentification de ce même compte.
  localStorage.removeItem(ADMIN_SESSION_KEY);
  document.getElementById("impersonationBar").style.display = "none";
  clearSession();
  showAuthView();
  return true;
}
document.getElementById("logoutBtn").addEventListener("click", deconnecterEnSecurite);

async function deconnecterEtEffacerCetAppareil() {
  if (!(await EpsDialog.confirm("Effacer toutes les copies hors connexion enregistrées sur cet appareil ?\n\nLes données déjà synchronisées resteront sur le serveur. Cette action est destinée à un ordinateur perdu, prêté ou partagé."))) return false;
  try {
    if (!await verifierAtelierEPPCSAvantDeconnexion(true)) return false;
    const copieLocale = modeHorsConnexion || await demarrerModeHorsConnexion();
    if (copieLocale) {
      if (navigator.onLine) await copieLocale.synchroniser();
      const [{countPendingOperations},{countConflicts}] = await Promise.all([
        import('./pwa/sync/outbox.js'), import('./pwa/sync/conflicts.js')
      ]);
      const pending = await countPendingOperations(), conflicts = await countConflicts();
      if (pending || conflicts) {
        EpsDialog.alert("Effacement annulé : certaines saisies ne sont pas encore envoyées ou un conflit reste à régler. Vos données sont conservées.");
        return false;
      }
    }
    // Toutes les vérifications sont terminées avant de détruire la première copie.
    await globalThis.EPPCSStore?.eraseAllLocal();
    if (copieLocale) await copieLocale.oublierDonneesLocales();
    for (const key of Object.keys(localStorage)) {
      if (/^eps:offline-(team|institution|schema)/.test(key)) localStorage.removeItem(key);
    }
    localStorage.removeItem(ADMIN_SESSION_KEY);
    document.getElementById("impersonationBar").style.display = "none";
    clearSession();
    showAuthView();
    return true;
  } catch (error) {
    EpsDialog.alert("L’effacement n’a pas pu être vérifié. Par sécurité, le compte reste ouvert et les données sont conservées.");
    return false;
  }
}

function showAuthView() {
  globalThis.EPSAtelierEPPCS?.reset?.();
  document.getElementById('connectionIssueNotice').hidden = true;
  document.getElementById("authView").style.display = "flex";
  document.getElementById("mainView").style.display = "none";
  document.getElementById("logoutBtn").style.display = "none";
  document.getElementById("searchBtn").style.display = "none";
  document.getElementById("settingsBtn").style.display = "none";
  document.getElementById("tabbar").style.display = "none";
}
async function showMainView() {
  if (!session) { showAuthView(); return; }
  const activeUserId = session.user_id;
  const roleKey = `eps:installation-manager-role:${activeUserId}`;
  const knownRole=localStorage.getItem(roleKey);
  let manager = knownRole==='true' ? true : knownRole==='false' ? false : null;
  if (navigator.onLine) {
    try {
      const response = await apiFetch(`${SUPABASE_URL}/rest/v1/rpc/eps_installation_manager_context`,
        { method: "POST", body: "{}" });
      if (!response.ok) throw Error('Vérification du compte indisponible.');
      const context=await response.json();
      if(typeof context?.is_manager!=='boolean')throw Error('Réponse de vérification invalide.');
      manager = context.is_manager;
      localStorage.setItem(roleKey, String(manager));
    } catch { /* Une base non encore migrée ne bloque pas les comptes professeur. */ }
  }
  if (session?.user_id !== activeUserId) return;
  if(manager===null) {
    showAuthView();
    let notice=document.getElementById('roleVerificationNotice');
    if(!notice){notice=document.createElement('div');notice.id='roleVerificationNotice';notice.setAttribute('role','alert');notice.className='card';document.getElementById('authView').prepend(notice);}
    notice.replaceChildren(document.createTextNode('Vérification de votre compte impossible. Aucun espace professeur n’a été ouvert. Reconnectez cet appareil à Internet puis réessayez. '));
    const retry=document.createElement('button');retry.textContent='Réessayer';retry.onclick=showMainView;notice.append(retry);
    return;
  }
  document.getElementById('roleVerificationNotice')?.remove();
  if (manager) {
    localStorage.setItem("eps_installation_manager_session", JSON.stringify(session));
    location.replace("responsable-installations.html");
    return;
  }
  document.getElementById("authView").style.display = "none";
  document.getElementById("mainView").style.display = "block";
  // Comme dans l'application, la deconnexion se fait depuis Reglages > Compte : le bouton du
  // bandeau reste cache, mais c'est toujours lui qui porte la deconnexion securisee.
  document.getElementById("logoutBtn").style.display = "none";
  document.getElementById("searchBtn").style.display = "inline-block";
  document.getElementById("settingsBtn").style.display = "inline-block";
  document.getElementById("tabbar").style.display = "flex";
  showTab("home");
  if (new URLSearchParams(location.search).has('epi')) openEpiLinkFromLocation();
  renderImpersonationBar();
  demarrerModeHorsConnexion().then(engine => engine?.changerDeCompte(activeUserId)).catch(error => console.warn(error.message));
  startAutomaticOfflinePreparation({force:true});
  refreshTeacherSettings().then(() => { if(currentWebTab === "home") showTab("home"); }).catch(e => console.warn(e.message));
  loadInstitution();
  maybeLock();
}

// ---- Etablissement : rattachement par code (n'importe qui peut creer un etablissement en
// choisissant son propre code ; les collegues rejoignent en saisissant ce meme code). ----
let justSignedUp = false;
let currentInstitution = null;

/**
 * Relit le rattachement du compte a son etablissement.
 *
 * Une lecture qui echoue n'est pas un compte sans etablissement. C'etait pourtant traite pareil :
 * la moindre reponse en erreur affichait "Aucun etablissement rattache" a un professeur qui
 * l'etait, et coupait du meme coup le Planning et la Programmation, qui ne se partagent
 * qu'entre collegues du meme etablissement. Le rattachement precedent est donc conserve, et
 * l'incertitude est dite comme telle.
 */
let rattachementIncertain = false;
async function loadInstitution() {
  const owner = session?.user_id;
  const key = `eps:offline-institution:${owner}`;
  if (navigator.onLine === false) {
    try { currentInstitution = JSON.parse(localStorage.getItem(key) || "null"); } catch { currentInstitution = null; }
    rattachementIncertain = !currentInstitution;
    renderInstitutionCard();
    return;
  }
  let res;
  try {
    res = await apiFetch(`${SUPABASE_URL}/rest/v1/profiles?id=eq.${session.user_id}&select=institution_id,institutions(name,code,created_by)`);
  } catch (e) {
    rattachementIncertain = true;
    renderInstitutionCard();
    return;
  }
  if (!res.ok) {
    rattachementIncertain = true;
    renderInstitutionCard();
    return;
  }
  rattachementIncertain = false;
  const rows = await res.json();
  if (session?.user_id !== owner) return;
  currentInstitution = rows[0]?.institutions || null;
  try { localStorage.setItem(key, JSON.stringify(currentInstitution)); } catch {}
  renderInstitutionCard();
  if (justSignedUp) {
    justSignedUp = false;
    if (!currentInstitution) openInstitutionPrompt();
  }
}

function renderInstitutionCard() {
  // La carte était initialement masquée et n'était jamais réaffichée après le chargement.
  // Le bouton « Gérer mon établissement » pouvait donc fermer les réglages sans rien montrer.
  document.getElementById("institutionCard")?.removeAttribute("hidden");
  const statusEl = document.getElementById("institutionStatus");
  // La carte n'existe que quand la page Reglage est affichee : ailleurs, rien a dessiner. Sans ce
  // garde-fou, le chargement de l'etablissement affichait « Une action n'a pas pu aboutir ».
  if (!statusEl) return;
  if (currentInstitution) {
    const isAdministrator=currentInstitution.created_by && currentInstitution.created_by===session?.user_id;
    statusEl.innerHTML = `Rattaché à <strong>${currentInstitution.name}</strong> (code ${currentInstitution.code}).${isAdministrator
      ? ` <span class="muted">Compte administrateur de l’établissement.</span>`
      : ` <button class="secondary" id="institutionLeaveBtn" style="margin-top:10px">Quitter cet établissement</button>`}`;
    if(!isAdministrator) document.getElementById("institutionLeaveBtn").addEventListener("click", async () => {
      if(!(await EpsDialog.confirm("Quitter cet établissement retirera l’accès au Planning et aux données partagées. Continuer ?")))return;
      await apiFetch(`${SUPABASE_URL}/rest/v1/rpc/leave_institution`, { method: "POST", body: JSON.stringify({}) });
      currentInstitution = null;
      renderInstitutionCard();
    });
  } else if (rattachementIncertain) {
    statusEl.innerHTML = `Impossible de vérifier le rattachement à l'établissement pour l'instant.
      Rien n'est perdu : réessayez dans un moment.
      <button id="institutionRetryBtn" style="margin-top:10px">Réessayer</button>`;
    document.getElementById("institutionRetryBtn").addEventListener("click", () => loadInstitution());
  } else {
    statusEl.innerHTML = `Non rattaché. Le Planning et la Programmation annuelle ne se partagent qu'entre collègues du même établissement.
      <button id="institutionLinkBtn" style="margin-top:10px">Se rattacher à un établissement</button>`;
    document.getElementById("institutionLinkBtn").addEventListener("click", openInstitutionChooser);
  }
}

function openInstitutionPrompt() {
  const panel = document.getElementById("institutionPanel");
  panel.innerHTML = `
    <h2>Rattacher ce compte a un établissement ?</h2>
    <div class="muted" style="margin-bottom:10px">Cela permet de partager le Planning et la Programmation annuelle avec vos collègues du même établissement, et seulement eux.</div>
    <button id="institutionPromptYesBtn">Oui</button>
    <button class="secondary" id="institutionPromptNoBtn">Non merci</button>`;
  panel.style.display = "block";
  document.getElementById("institutionPromptYesBtn").addEventListener("click", openInstitutionChooser);
  document.getElementById("institutionPromptNoBtn").addEventListener("click", () => panel.style.display = "none");
}

function openInstitutionChooser() {
  const panel = document.getElementById("institutionPanel");
  panel.innerHTML = `
    <h2>Établissement</h2>
    <button id="institutionCreateBtn">Créer un nouvel établissement</button>
    <button id="institutionJoinBtn">Rejoindre avec un code</button>
    <button class="secondary" id="institutionCancelBtn">Annuler</button>`;
  panel.style.display = "block";
  document.getElementById("institutionCreateBtn").addEventListener("click", openInstitutionCreateForm);
  document.getElementById("institutionJoinBtn").addEventListener("click", openInstitutionJoinForm);
  document.getElementById("institutionCancelBtn").addEventListener("click", () => panel.style.display = "none");
}

function openInstitutionCreateForm() {
  const panel = document.getElementById("institutionPanel");
  panel.innerHTML = `
    <h2>Créer un établissement</h2>
    <label for="institutionName">Nom (ex : Lycée Victor Hugo)</label>
    <input type="text" id="institutionName">
    <label for="institutionCode">Code (au choix, à partager avec vos collègues)</label>
    <input type="text" id="institutionCode" placeholder="Ex : 32320">
    <button id="institutionCreateSubmitBtn">Créer</button>
    <button class="secondary" id="institutionCreateCancelBtn">Annuler</button>
    <div class="error" id="institutionCreateError"></div>`;
  panel.style.display = "block";
  document.getElementById("institutionCreateCancelBtn").addEventListener("click", () => panel.style.display = "none");
  document.getElementById("institutionCreateSubmitBtn").addEventListener("click", async () => {
    const name = document.getElementById("institutionName").value.trim();
    const code = document.getElementById("institutionCode").value.trim();
    const errorEl = document.getElementById("institutionCreateError");
    errorEl.textContent = "";
    if (!name || !code) { errorEl.textContent = "Nom et code requis."; return; }
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/rpc/create_institution`, {
      method: "POST", body: JSON.stringify({ p_name: name, p_code: code })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      errorEl.textContent = (data.message || "").includes("duplicate") ? "Ce code est déjà utilisé par un autre établissement." : (data.message || "Erreur lors de la création.");
      return;
    }
    panel.style.display = "none";
    await loadInstitution();
  });
}

function openInstitutionJoinForm() {
  const panel = document.getElementById("institutionPanel");
  panel.innerHTML = `
    <h2>Rejoindre un établissement</h2>
    <label for="institutionJoinCode">Code fourni par un collègue</label>
    <input type="text" id="institutionJoinCode">
    <button id="institutionJoinSubmitBtn">Rejoindre</button>
    <button class="secondary" id="institutionJoinCancelBtn">Annuler</button>
    <div class="error" id="institutionJoinError"></div>`;
  panel.style.display = "block";
  document.getElementById("institutionJoinCancelBtn").addEventListener("click", () => panel.style.display = "none");
  document.getElementById("institutionJoinSubmitBtn").addEventListener("click", async () => {
    const code = document.getElementById("institutionJoinCode").value.trim();
    const errorEl = document.getElementById("institutionJoinError");
    errorEl.textContent = "";
    if (!code) { errorEl.textContent = "Code requis."; return; }
    const res = await apiFetch(`${SUPABASE_URL}/rest/v1/rpc/join_institution_by_code`, {
      method: "POST", body: JSON.stringify({ p_code: code })
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      errorEl.textContent = data.message || "Code introuvable.";
      return;
    }
    panel.style.display = "none";
    await loadInstitution();
  });
}
