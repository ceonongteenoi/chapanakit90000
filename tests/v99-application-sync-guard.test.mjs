import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../supabase/functions/v67-application-read/index.ts', import.meta.url), 'utf8');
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

test('browser adapter does not select applicant_data directly from PostgREST', () => {
  assert.doesNotMatch(adapter, /v67_applications\s*:\s*['"][^'"]*applicant_data/);
  assert.match(adapter, /async function loadApplications\(\)/);
  assert.match(adapter, /functions\/v1\/v67-application-read/);
  assert.match(adapter, /const loadNames=names\.filter\(n=>n!=='v67_applications'\)/);
});

test('count-only diagnostics request only row identifiers, not complete records', () => {
  assert.match(adapter, /\/rest\/v1\/\$\{table\}\?select=id/);
  assert.doesNotMatch(adapter, /\/rest\/v1\/\$\{table\}\?select=\*/);
});

test('filtered read function uses caller JWT and public key, preserving RLS', () => {
  assert.match(edge, /createClient\(url, anonKey/);
  assert.match(edge, /Authorization: "Bearer " \+ token/);
  assert.match(edge, /from\("v67_applications"\)/);
  assert.doesNotMatch(edge, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
});

test('filtered read function projects an explicit allowlist and excludes arbitrary attachment/signature fields', () => {
  assert.match(edge, /const TOP_LEVEL_FIELDS = new Set\(/);
  assert.match(edge, /const BENEFICIARY_FIELDS = new Set\(/);
  assert.match(edge, /function sanitizeApplicantData\(/);
  assert.match(edge, /applicant_data: sanitized/);
  assert.doesNotMatch(edge, /dataUrl|signatureData|documentBlob/);
});

test.todo('Review whether full ID-card number should be masked or separately permission-gated; current filtered projection retains it for existing authorized application workflows.');

test('application writes must not be added to the transport without a separate reviewed implementation', () => {
  assert.doesNotMatch(saveFlow, /entity_type\s*:\s*['"]application['"]/);
  assert.doesNotMatch(saveFlow, /applicant_data\s*:/);
});
