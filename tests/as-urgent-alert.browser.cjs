// Fenêtre urgente des sorties AS (home-alerts.js) et fenêtre « Rappel envoyé »
// (email-background.js), dans un vrai navigateur, avec une horloge simulée.
const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { chromium } = require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const page = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/styles/site.css"><link rel="stylesheet" href="/styles/ui-system.css"><link rel="stylesheet" href="/home-navigation.css"></head><body>
<section class="homeAlert"><h3 id="homeAlertTitle"></h3><div id="homeAlertContent"></div></section>
<script>var session={user_id:'createur'};var SUPABASE_URL='';globalThis.acquittes=[];
globalThis.AsAdministrationTracking={acknowledgeReminder:async r=>{acquittes.push(r.deliveryId);}};</script>
<script src="/home-alerts.js"></script><script src="/email-background.js"></script></body></html>`;
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/test.html') { res.setHeader('Content-Type', 'text/html; charset=utf-8'); return res.end(page); }
  try { const f = path.join(root, decodeURIComponent(url)); res.setHeader('Content-Type', f.endsWith('.js') ? 'application/javascript' : 'text/css'); res.end(fs.readFileSync(f)); }
  catch { res.statusCode = 404; res.end(); }
});
// L'horloge du navigateur suit le jour enregistré dans localStorage (« test-day »).
const horloge = `(()=>{const iso=localStorage.getItem('test-day');if(!iso)return;const fixe=Date.parse(iso+'T09:00:00');const V=Date;
  class D extends V{constructor(...a){if(a.length)super(...a);else super(fixe);}static now(){return fixe;}}window.Date=D;})();`;
const urgente = [{ target: 'as', id: 'a', eventLabel: 'Cross départemental', days: 7, urgent: true, detail: 'À compléter : élèves participants', label: 'Cross départemental : À compléter : élèves participants' }];
const simple = [{ target: 'as', id: 'b', eventLabel: 'Rencontre volley', days: 12, urgent: false, detail: 'Formulaire à envoyer', label: 'Rencontre volley : Formulaire à envoyer' }];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 800 }, serviceWorkers: 'block' });
      await context.addInitScript({ content: horloge });
      const p = await context.newPage(), errors = [];
      p.on('pageerror', e => errors.push(e.message));
      const url = `http://127.0.0.1:${server.address().port}/test.html`;
      const ouvrir = async (jour, lignes) => {
        await p.goto(url); await p.evaluate(j => localStorage.setItem('test-day', j), jour); await p.reload();
        await p.evaluate(l => EpsHomeAlerts.set('as', l), lignes);
      };
      const dialogue = p.locator('#homeUrgentAlert');

      await ouvrir('2027-03-13', urgente);
      assert.equal(await dialogue.count(), 1, 'J-7 incomplet : la fenêtre s’ouvre');
      assert.match(await dialogue.textContent(), /Sortie AS à compléter/);
      assert.match(await dialogue.textContent(), /Cross départemental · dans 7 jours/);
      assert.match(await dialogue.textContent(), /À compléter : élèves participants/);
      const boite = await p.locator('.home-urgent-dialog').boundingBox();
      assert(boite.x >= 0 && boite.x + boite.width <= width + 1, 'la fenêtre tient dans l’écran');
      await p.locator('.home-urgent-close').click();
      assert.equal(await dialogue.count(), 0, 'la croix ferme la fenêtre');

      await ouvrir('2027-03-13', urgente);
      assert.equal(await dialogue.count(), 0, 'fermée : ne revient pas le même jour');
      await ouvrir('2027-03-14', urgente);
      assert.equal(await dialogue.count(), 1, 'revient le lendemain si rien n’est réglé');
      await p.keyboard.press('Escape');
      assert.equal(await dialogue.count(), 0, 'Échap ferme aussi');
      await ouvrir('2027-03-15', simple);
      assert.equal(await dialogue.count(), 0, 'alerte non urgente : pas de fenêtre');
      assert.match(await p.locator('#homeAlertContent').textContent(), /Rencontre volley : Formulaire à envoyer/);
      await ouvrir('2027-03-15', [...urgente, { ...urgente[0], id: 'c', eventLabel: 'Tournoi badminton', days: 3 }]);
      assert.match(await dialogue.textContent(), /2 sorties AS à compléter/);
      assert.equal(await p.locator('.home-urgent-item').count(), 2);
      console.log('PASS', width, 'fenêtre urgente : J-7, fermée jusqu’au lendemain, Échap, non urgente ignorée, regroupement');

      await p.evaluate(() => EpsEmailBackground.rappels([{ deliveryId: 'auto-1', eventId: 'a', eventDate: '2027-03-20', label: 'Cross départemental', recipients: ['elodie@exemple.fr'], sentAt: '2027-03-13T07:00:05Z' }]));
      const carte = p.locator('.eps-email-job');
      assert.equal(await carte.count(), 1);
      assert.match(await carte.textContent(), /✓ Rappel envoyé aux professeurs accompagnants/);
      assert.match(await carte.textContent(), /« Cross départemental » — samedi 20 mars/);
      assert.match(await carte.textContent(), /Envoyé le 13 mars à elodie@exemple\.fr, avec la liste des élèves en PDF\./);
      const c = await carte.boundingBox();
      assert(c.x >= 0 && c.x + c.width <= width + 1, 'la carte tient dans l’écran');
      assert.equal(await dialogue.count(), 1, 'la fenêtre urgente reste devant la carte');
      await p.locator('.home-urgent-close').click();
      assert.equal(await carte.count(), 1, 'la carte reste visible après la fenêtre urgente');
      await carte.locator('.fermer').click();
      assert.equal(await carte.count(), 0);
      assert.deepEqual(await p.evaluate(() => acquittes), ['auto-1'], 'la croix est enregistrée sur le compte');
      assert.deepEqual(errors, []);
      console.log('PASS', width, 'fenêtre « Rappel envoyé » : contenu, taille, croix enregistrée');
      await context.close();
    }
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); server.close(); process.exitCode = 1; });
