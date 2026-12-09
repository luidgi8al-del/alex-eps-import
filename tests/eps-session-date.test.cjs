const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const source = fs.readFileSync(path.join(__dirname, '../pwa/sync/record-shape.js'), 'utf8');
  const { normalizeRecordShape: normalize } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const date = '2026-12-09T15:33:01.905Z';
  const original = { created_at: date, test_name: 'Nœud de huit /5' };
  assert.equal(normalize('eps_test_sessions', original).created_at, Date.parse(date));
  assert.equal(original.created_at, date);
  assert.equal(normalize('eps_test_sessions', { created_at: 123 }).created_at, 123);
  assert.equal(normalize('classes', original).created_at, date);
  console.log('EPS session date normalization OK');
})().catch(error => { console.error(error); process.exitCode = 1; });
