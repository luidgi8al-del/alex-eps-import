const fs = require('node:fs'), path = require('node:path'), http = require('node:http'), assert = require('node:assert/strict');
const { chromium } = require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '..');
const server = http.createServer((req, res) => {
  let file = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  try { res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html'); res.end(fs.readFileSync(file)); }
  catch { res.statusCode = 404; res.end(); }
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    for (const [width, audience] of [[1280, 'parents_personalized'], [390, 'students'], [320, 'both']]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: 'block' });
      await context.route('**/*', route => new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort());
      await context.addInitScript({ content: fs.readFileSync(path.join(root, 'tests/faux-serveur.js'), 'utf8') });
      const page = await context.newPage(); await page.addInitScript(()=>{globalThis.__EPS_NATIVE_DIALOGS__=true});
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      page.on('dialog', d => d.accept());
      await page.goto(`http://127.0.0.1:${port}/#emails`);
      await page.waitForFunction(() => typeof ouvrirEmailGlobalLicencies === 'function');
      await page.waitForTimeout(500);
      await page.evaluate(async () => {
        assurerInscriptions = async () => {};
        unssSlots = ['s1', 's2', 's3'].map((id, i) => ({ id, activity_name: ['Basket', 'Volley', 'Escalade'][i], day_of_week: ['mercredi', 'vendredi', 'lundi'][i], start_time: '13:00', end_time: '14:30', active: true }));
        unssSlots.push({ id: 'archived', activity_name: 'Ancien créneau', active: false });
        const people = [
          ['p1', 'Élise', 'Martin', 'MINIME', 'F'], ['p2', 'Amine', 'Bernard', 'MINIME', 'M'],
          ['p3', 'Sarah', 'Dupont', 'MINIME', 'F'], ['p4', 'Zoé', 'Petit', 'BENJAMIN', 'F'],
          ['p5', 'Noam', 'Inactif', 'MINIME', 'M'], ['p6', 'Kim', 'Inconnu', '', '']
        ].map(([id, first_name, last_name, category, sex]) => ({ id, first_name, last_name, category, sex, licensed: true, division: '3e1', student_email: `${id}@student.example`, parent_email: `${id}@parent.example`, medical_certificate_missing: id === 'p1' }));
        unssInscriptions = [['p1', 's1'], ['p1', 's2'], ['p2', 's1'], ['p3', 's2'], ['p4', 's2'], ['p5', 'archived']].map(([student_id, slot_id]) => ({ student_id, slot_id }));
        unssInscriptions.push({ student_id: 'p5', slot_id: 's1', deleted: true });
        const previous = window.fetch;
        window.__emailPayloads = [];
        window.fetch = (url, options) => {
          if (String(url).includes('/functions/v1/eps-as-slot-email')) {
            const body = JSON.parse(options.body);
            // La question "envoi en arriere-plan possible ?" n'est pas un envoi.
            if (body.mode === 'attachment_capabilities') return Promise.resolve(new Response(JSON.stringify({ background: false }), { status: 200 }));
            window.__emailPayloads.push(body);
            return Promise.resolve(new Response(JSON.stringify({ sent: 3, total: 3, failed: 0, hasMore: false }), { status: 200 }));
          }
          return previous(url, options);
        };
        await ouvrirEmailGlobalLicencies([...people, people[0]]);
      });
      await page.selectOption('#asEmailReason', 'free');
      await page.click('#asEmailToRecipients');
      await page.selectOption('#asEmailDestination', 'students');
      assert.equal(await page.locator('[data-manual-student]').count(), 6, 'deduplicate pupils');
      assert.equal(await page.locator('#asEmailSend').isDisabled(), true, 'no recipients selected on opening');
      await page.check('[data-email-category=MF]');
      await page.check('[data-email-category=MG]');
      await page.check('[data-email-slot=s1]');
      assert.deepEqual(await page.locator('[data-manual-student]').evaluateAll(nodes => nodes.map(n => n.dataset.manualStudent).sort()), ['p1', 'p2']);
      await page.check('[data-email-slot=s2]');
      assert.equal(await page.locator('[data-manual-student]').count(), 3, 'union of slots, intersect categories');
      await page.check('#asEmailManualAll');
      assert.match(await page.locator('#asEmailManualCount').textContent(), /^3 élève/);
      await page.click('[data-email-filter-all=category]');
      await page.uncheck('[data-email-slot=s1]');
      assert.equal(await page.locator('[data-manual-student]').count(), 3);
      assert.equal(await page.locator('#asEmailManualAll').evaluate(n => n.indeterminate), true);
      await page.check('#asEmailManualAll');
      assert.match(await page.locator('#asEmailManualCount').textContent(), /^4 élève/);
      await page.fill('#asEmailManualSearch', 'zoe');
      assert.equal(await page.locator('[data-manual-student]').count(), 1, 'accent insensitive search');
      await page.uncheck('#asEmailManualAll');
      assert.match(await page.locator('#asEmailManualCount').textContent(), /^3 élève/);
      await page.fill('#asEmailManualSearch', 'notfound');
      assert.equal(await page.locator('#asEmailManualAll').isDisabled(), true);
      assert.match(await page.locator('#asEmailManualCount').textContent(), /3 sélectionné\(s\) hors/);
      await page.fill('#asEmailManualSearch', '');
      await page.selectOption('#asEmailDestination', audience);
      assert.match(await page.locator('#asEmailRecipientSummary').textContent(), new RegExp(`3 élève\\(s\\) sélectionné\\(s\\) · ${audience === 'both' ? 6 : 3} e-mail`));
      // Automatic reason constraints remain in place; switching back restores the explicit selection.
      await page.locator('#asEmailReasonStep summary').click();
      await page.selectOption('#asEmailReason', 'missing_certificate');
      await page.click('#asEmailToRecipients');
      assert.equal(await page.locator('#asEmailManualWrap').isVisible(), false);
      assert.match(await page.locator('#asEmailRecipientSummary').textContent(), /1 élève\(s\) sélectionné/);
      await page.locator('#asEmailReasonStep summary').click();
      await page.selectOption('#asEmailReason', 'free');
      await page.fill('#asEmailSubject', 'Message de test local');
      await page.click('#asEmailToRecipients');
      assert.match(await page.locator('#asEmailManualCount').textContent(), /^3 élève/);
      const geometry = await page.evaluate(() => {
        const dialog = document.querySelector('.as-slot-email-dialog'), main = dialog.querySelector('main');
        const check = document.querySelector('[data-email-category=MF]').getBoundingClientRect();
        return { overflow: dialog.scrollWidth - dialog.clientWidth, mainOverflow: main.scrollWidth - main.clientWidth, checkbox: check.width, inputFont: getComputedStyle(document.querySelector('#asEmailManualSearch')).fontSize };
      });
      assert.equal(geometry.overflow, 0); assert.equal(geometry.mainOverflow, 0); assert.ok(geometry.checkbox >= 20); assert.ok(parseFloat(geometry.inputFont) >= 16);
      await page.screenshot({ path: path.join(root, `output/email-recipient-selection-${width}.png`) });
      await page.click('#asEmailToMessage');
      await page.fill('#asEmailMessage', 'Bonjour {prenom}, message local.');
      await page.click('#asEmailSend');
      await page.waitForFunction(() => window.__emailPayloads.length === 1);
      const payload = await page.evaluate(() => window.__emailPayloads[0]);
      assert.equal(payload.recipientFilter, 'manual'); assert.equal(payload.audience, audience);
      assert.deepEqual(payload.selectedStudentIds.sort(), ['p1', 'p2', 'p3']);
      assert.deepEqual(errors, []);
      await context.close();
      console.log(`PASS ${width}px: multi-slot/category filters, persistent selection, search, bulk actions, ${audience} payload, no real mail`);
    }
  } finally { await browser.close(); server.close(); }
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
