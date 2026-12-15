import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const liveContract = JSON.parse(readFileSync(new URL('./v10072-v70-sync-contract-snapshot.json', import.meta.url), 'utf8'));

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

test('current saveApp creates one application object containing the complete form data', () => {
  const saveApp = section('function saveApp(status){', 'A.wizDraft=');
  assert.match(saveApp, /data:d/);
  assert.match(saveApp, /S\.apps\.push\(a\)/);
  assert.equal((saveApp.match(/S\.apps\.push\(a\)/g) || []).length, 1);
});

test('local save persists the full application collection to browser localStorage', () => {
  const save = section('function save(){', 'function group(');
  assert.match(save, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
});

test('browser v70-sync transport allowlist excludes application writes', () => {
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

test('deployed v70-sync snapshot records the active version and application mapping', () => {
  assert.equal(liveContract.function_slug, 'v70-sync');
  assert.equal(liveContract.status, 'ACTIVE');
  assert.equal(liveContract.version, 7);
  assert.equal(liveContract.verify_jwt, true);
  assert.equal(liveContract.application_entity.table, 'v67_applications');
  assert.deepEqual(liveContract.application_entity.allowed_status, ['draft', 'submitted', 'under_review', 'approved', 'rejected', 'cancelled']);
  assert.equal(liveContract.application_entity.delete_allowed, false);
});

test('deployed v70-sync snapshot exposes Model B safety gaps without enabling writes', () => {
  const c = liveContract.observed_controls;
  assert.equal(c.requires_active_profile, true);
  assert.equal(c.uses_caller_jwt_for_business_row_write, true);
  assert.equal(c.uses_service_role_for_sync_ledger, true);
  assert.equal(c.per_fund_grant_validation_in_function, false);
  assert.equal(c.same_fund_duplicate_validation_in_function, false);
  assert.equal(c.nested_applicant_data_schema_validation, false);
  assert.equal(c.application_identity_encryption, false);
  assert.equal(c.application_fund_fanout, false);
  assert.equal(c.application_status_transition_guard, false);
  assert.equal(c.sync_ledger_and_business_write_single_transaction, false);
});

test('source retains the Preview-only write-safety guard', () => {
  assert.match(html, /V100 Preview control layer/);
});
