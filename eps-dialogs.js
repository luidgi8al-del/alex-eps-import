/* Fenêtres maison du site : remplacent les alert() et confirm() natifs (gris, bloquants et
 * différents d'un téléphone à l'autre) par une fenêtre au style du site.
 *
 *   await EpsDialog.alert('Message')                    → se ferme sur OK / Échap
 *   if (!(await EpsDialog.confirm('Supprimer ?'))) return;   → true (OK) ou false (Annuler)
 *
 * Les anciennes questions écrites « OK : Marche rapide / Annuler : Course » deviennent deux
 * vrais boutons libellés. Une action de suppression s'affiche en rouge. Les fenêtres
 * demandées en même temps passent l'une après l'autre. */
(function (root) {
  const queue = [];
  let open = false;
  const DANGER = /\b(supprimer|effacer|retirer|d[ée]finitivement|quitter cet [ée]tablissement)\b/i;

  /** Sépare le texte des lignes « OK : … » et « Annuler : … » qui nomment les deux choix. */
  function parse(message) {
    const lines = String(message ?? '').split('\n');
    let ok = '', cancel = '';
    const kept = lines.filter(line => {
      const m = line.match(/^\s*(OK|Annuler)\s*:\s*(.+?)\s*$/i);
      if (!m) return true;
      if (m[1].toLowerCase() === 'ok') ok = m[2]; else cancel = m[2];
      return false;
    });
    while (kept.length && !kept[kept.length - 1].trim()) kept.pop();
    return { text: kept.join('\n'), ok, cancel };
  }

  function show(kind, message, options = {}) {
    return new Promise(resolve => { queue.push({ kind, message, options, resolve }); next(); });
  }

  function next() {
    if (open || !queue.length) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', next, { once: true }); return; }
    open = true;
    const { kind, message, options, resolve } = queue.shift();
    const parsed = parse(message);
    const confirmKind = kind === 'confirm';
    const danger = options.danger ?? (confirmKind && DANGER.test(parsed.text));
    const okLabel = options.confirmLabel || parsed.ok || (confirmKind ? (danger ? 'Confirmer' : 'OK') : 'OK');
    const cancelLabel = options.cancelLabel || parsed.cancel || 'Annuler';
    const previous = document.activeElement;

    const overlay = document.createElement('div');
    overlay.className = 'eps-dialog-overlay';
    const box = document.createElement('section');
    box.className = 'eps-dialog' + (danger ? ' eps-dialog-danger' : '');
    box.setAttribute('role', confirmKind ? 'alertdialog' : 'dialog');
    box.setAttribute('aria-modal', 'true');
    const id = 'epsDialog' + Date.now();
    box.setAttribute('aria-describedby', id);
    if (options.title) {
      const h = document.createElement('h2');
      h.textContent = options.title;
      box.appendChild(h);
    }
    const p = document.createElement('p');
    p.id = id;
    p.textContent = parsed.text;
    box.appendChild(p);
    const actions = document.createElement('div');
    actions.className = 'eps-dialog-actions';
    let cancelBtn = null;
    if (confirmKind) {
      cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'secondary';
      cancelBtn.textContent = cancelLabel;
      actions.appendChild(cancelBtn);
    }
    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = danger ? 'eps-dialog-ok danger' : 'eps-dialog-ok';
    okBtn.textContent = okLabel;
    actions.appendChild(okBtn);
    box.appendChild(actions);
    overlay.appendChild(box);

    function close(value) {
      document.removeEventListener('keydown', keys, true);
      overlay.remove();
      open = false;
      if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus();
      resolve(value);
      next();
    }
    function keys(event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(confirmKind ? false : undefined); }
      else if (event.key === 'Tab') {
        const nodes = [...actions.querySelectorAll('button')];
        const i = nodes.indexOf(document.activeElement);
        event.preventDefault();
        nodes[(i + (event.shiftKey ? nodes.length - 1 : 1)) % nodes.length].focus();
      }
    }
    okBtn.onclick = () => close(confirmKind ? true : undefined);
    if (cancelBtn) cancelBtn.onclick = () => close(false);
    // Un clic à côté vaut « Annuler » pour une question, « OK » pour une simple information.
    overlay.addEventListener('click', event => { if (event.target === overlay) close(confirmKind ? false : undefined); });
    document.addEventListener('keydown', keys, true);
    document.body.appendChild(overlay);
    // Sur une suppression, le bouton sûr (Annuler) a le focus : Entrée par réflexe n'efface rien.
    (danger && cancelBtn ? cancelBtn : okBtn).focus();
  }

  // Réservé aux tests automatiques : ils posent ce drapeau avant le chargement de la page pour
  // répondre aux fenêtres natives qu'ils savent déjà piloter. Aucun écran du site ne le pose.
  const native = () => root.__EPS_NATIVE_DIALOGS__ === true;
  root.EpsDialog = {
    alert: (message, options) => native() ? Promise.resolve(root.alert(String(message ?? ''))) : show('alert', message, options),
    confirm: (message, options) => native() ? Promise.resolve(root.confirm(String(message ?? ''))) : show('confirm', message, options),
    _parse: parse
  };
  if (typeof module !== 'undefined') module.exports = root.EpsDialog;
})(globalThis);
