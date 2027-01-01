// Fenêtre Télécharger : le bilan de l'année et les présences d'un élève se choisissent et se téléchargent.
const assert = require('node:assert/strict');
const path = require('path');
const { chromium } = require('C:/Users/Hp/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const root = path.resolve(__dirname, '..');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addStyleTag({ path: path.join(root, 'styles/as-downloads.css') });
  await page.addScriptTag({ content: 'function unssCategoryLabel(v){return v}' });
  await page.addScriptTag({ path: path.join(root, 'as-downloads.js') });
  await page.addScriptTag({ path: path.join(root, 'as-bilan.js') });
  await page.evaluate(() => {
    const d = (y, m, j) => new Date(y, m - 1, j).getTime();
    const data = {
      students: [{ id: '1', last_name: 'Arnaud', first_name: 'Léa', licensed: true, sex: 'F', category: 'MINIME' },
        { id: '2', last_name: 'Blanc', first_name: 'Noé', licensed: true, sex: 'M', category: 'CADET' }],
      slots: [{ id: 's1', activity_name: 'Volley' }], memberships: [{ student_id: '1', slot_id: 's1' }, { student_id: '2', slot_id: 's1' }],
      sessions: [{ id: 'a', slot_id: 's1', date_epoch_millis: Date.now() - 86400000 }],
      attendance: [{ session_id: 'a', student_id: '1', present: true }, { session_id: 'a', student_id: '2', present: false }], outings: []
    };
    window.telecharge = null;
    EpsAsDownloads.open({
      isCurrent: () => true, load: async () => data,
      bilan: { year: async () => EpsAsBilan.yearReport(data), student: async id => EpsAsBilan.studentAttendance(data, data.students.find(s => s.id === id)) },
      download: report => { window.telecharge = report; }
    });
  });
  await page.waitForFunction(() => !document.querySelector('[data-as-count]').textContent.includes('Chargement'));
  assert.equal(await page.isVisible('[data-as-documents]'), true);
  await page.check('[name="asDownloadDoc"][value="year"]');
  assert.equal(await page.isVisible('[data-as-list-only]'), false, 'les options de liste disparaissent');
  await page.waitForFunction(() => /licencié\(s\)/.test(document.querySelector('[data-as-count]').textContent));
  assert.match(await page.textContent('#asDownloadTitle'), /document AS/);
  await page.click('[data-as-download]');
  assert.match(await page.evaluate(() => window.telecharge.title), /Bilan de l'année/);

  await page.evaluate(() => EpsAsDownloads.open({ isCurrent: () => true, load: async () => ({ students: [{ id: '1', last_name: 'Arnaud', first_name: 'Léa', licensed: true }], slots: [], memberships: [] }),
    bilan: { year: async () => ({ rows: [] }), student: async id => ({ title: 'P ' + id, headers: ['Date'], rows: [['x']], context: '1 séance(s) pointée(s)' }) },
    download: r => { window.telecharge = r; } }));
  await page.waitForFunction(() => !document.querySelector('[data-as-count]').textContent.includes('Chargement'));
  await page.check('[name="asDownloadDoc"][value="student"]');
  assert.match(await page.textContent('[data-as-count]'), /choisissez un licencié/);
  assert.equal(await page.isDisabled('[data-as-download]'), true);
  await page.fill('[data-as-student-search]', 'lea');
  await page.click('[data-as-student-results] button');
  await page.waitForFunction(() => /séance/.test(document.querySelector('[data-as-count]').textContent));
  await page.click('[data-as-download]');
  assert.equal(await page.evaluate(() => window.telecharge.title), 'P 1');
  // Depuis la fiche d'un élève : la fenêtre s'ouvre directement sur ses présences.
  await page.evaluate(() => EpsAsDownloads.open({ isCurrent: () => true, initialStudent: '1',
    load: async () => ({ students: [{ id: '1', last_name: 'Arnaud', first_name: 'Léa', licensed: true }], slots: [], memberships: [] }),
    bilan: { year: async () => ({ rows: [] }), student: async id => ({ title: 'P ' + id, headers: ['Date'], rows: [['x']], context: '1 séance(s) pointée(s)' }) },
    download: r => { window.telecharge = r; } }));
  await page.waitForFunction(() => /séance/.test(document.querySelector('[data-as-count]').textContent));
  assert.equal(await page.isChecked('[name="asDownloadDoc"][value="student"]'), true);
  assert.equal(await page.inputValue('[data-as-student-search]'), 'Arnaud Léa');
  await browser.close();
  console.log('as-bilan-dialog OK');
})().catch(e => { console.error(e); process.exit(1); });
