/* Chargement à la demande des grosses bibliothèques (PDF, Word) : elles ne servent qu'à
 * l'export et pesaient plus de 600 Ko à chaque ouverture du site. Les fichiers restent dans la
 * copie hors connexion (offline-assets.js) : le service worker les sert aussi sans réseau. */
(function (root) {
  const pending = new Map();
  function load(src) {
    if (!pending.has(src)) pending.set(src, new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => { pending.delete(src); script.remove(); reject(Error('Module indisponible : ' + src)); };
      document.head.appendChild(script);
    }));
    return pending.get(src);
  }
  /** Renvoie la bibliothèque globale `name`, en chargeant `src` une seule fois au besoin. */
  async function ensure(name, src, message) {
    if (root[name]) return root[name];
    try { await load(src); } catch (_) { throw Error(message || 'Module indisponible. Vérifiez la connexion puis réessayez.'); }
    if (!root[name]) throw Error(message || 'Module indisponible. Actualisez la page.');
    return root[name];
  }
  root.EpsLazyScripts = { load, ensure };
})(globalThis);
