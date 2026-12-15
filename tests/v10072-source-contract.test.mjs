import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function section(start, end) {
  const from = html.indexOf(start);
  assert.notEqual(from, -1, `missing source marker: ${start}`);
  const to = html.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end marker: ${end}`);
  return html.slice(from, to);
}

test('wizard collection preserves selected funds as an array', () => {
  const collect = section('function collect(){', 'function renderWiz(');
  assert.match(collect, /d\.funds\s*=\s*\$\$\('\[data-wf=funds\]:checked'\)\.map\(e=>e\.value\)/);
});

test('current saveApp creates one parent application object containing the complete form data', () => {
  const saveApp = section('function saveApp(status){', 'A.wizDraft=');
  assert.match(saveApp, /data:d/);
  assert.match(saveApp, /S\.apps\.push\(a\)/);
  assert.equal((saveApp.match(/S\.apps\.push\(a\)/g) || []).length, 1);
});

test('local save persists the full application collection to browser localStorage', () => {
  const save = section('function save(){', 'function group(');
  assert.match(save, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
});

test('v70-sync transport allowlist excludes application writes', () => {
  const transport = section('async function v70SyncRequest(command){', 'async function v70SyncProbe(');
  const allowed = transport.match(/new Set\(\[(.*?)\]\)/s)?.[1] || '';
  const entities = [...allowed.matchAll(/'([^']+)'/g)].map(x => x[1]);
  assert.deepEqual(entities, ['member', 'payment', 'expense', 'claim', 'member_fund', 'beneficiary', 'donation']);
  assert.equal(entities.includes('application'), false);
});

test('v70SyncRequest has no application-form call site in the current HTML', () => {
  const occurrences = html.match(/v70SyncRequest\s*\(/g) || [];
  assert.equal(occurrences.length, 1, 'expected declaration only; no call sites');
});

test('read adapter projects the normalized application payload for local viewing', () => {
  assert.match(html, /v67_applications:'[^']*applicant_data[^']*'/);
  assert.match(html, /const apps=d\.v67_applications\.map\(a=>\(\{/);
});

test('source explicitly retains the Model B and write-safety boundary in the test fixture', () => {
  assert.match(html, /v70-sync client transport\. Prepared but deliberately not wired to business forms yet/);
  assert.match(html, /V100 Preview control layer/);
});
