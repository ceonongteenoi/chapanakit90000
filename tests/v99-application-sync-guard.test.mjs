import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const syncStart = html.indexOf('async function v70SyncRequest(command)');
const syncEnd = html.indexOf('async function v70SyncProbe()', syncStart);
const adapterStart = html.indexOf('const V67Adapter = (() => {');
const adapterEnd = html.indexOf('async function v67LoadIntoState()', adapterStart);
const saveStart = html.indexOf('function saveApp(status)');
const saveEnd = html.indexOf('A.wizDraft=', saveStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, 'v70SyncRequest must be present');
assert.ok(adapterStart >= 0 && adapterEnd > adapterStart, 'V67Adapter must be present');
assert.ok(saveStart >= 0 && saveEnd > saveStart, 'saveApp must be present');

const syncTransport = html.slice(syncStart, syncEnd);
const adapter = html.slice(adapterStart, adapterEnd);
const saveFlow = html.slice(saveStart, saveEnd);

test('application writes remain disabled in the browser transport until security review passes', () => {
  assert.match(syncTransport, /const allowedEntities\s*=\s*new Set\(/);
  assert.doesNotMatch(syncTransport, /allowedEntities[^;]*application/);
  assert.match(adapter, /This adapter remains read-only/);
  assert.doesNotMatch(saveFlow, /v70SyncRequest\s*\(/);
});

test('local application save path remains intact while cloud sync is disabled', () => {
  assert.match(saveFlow, /function saveApp\(status\)/);
  assert.match(saveFlow, /save\(\)/);
  assert.match(saveFlow, /S\.apps\.push\(a\)/);
});

test('known applicant_data browser-read exposure is detected as an unresolved blocker', () => {
  assert.match(adapter, /v67_applications\s*:\s*['"][^'"]*applicant_data/);
  assert.match(adapter, /data:a\.applicant_data\|\|\{\}/);
});

test.todo('Replace raw applicant_data browser reads with a server-filtered projection or reviewed encrypted data contract before enabling cloud application reads.');

test('application writes must not be added to the transport without a separate reviewed implementation', () => {
  assert.doesNotMatch(saveFlow, /entity_type\s*:\s*['"]application['"]/);
  assert.doesNotMatch(saveFlow, /applicant_data\s*:/);
});
