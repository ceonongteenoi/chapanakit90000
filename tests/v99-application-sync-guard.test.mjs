import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const edge = readFileSync(new URL('../supabase/functions/v67-application-read/index.ts', import.meta.url), 'utf8');
const adminEdge = readFileSync(new URL('../supabase/functions/v67-user-admin/index.ts', import.meta.url), 'utf8');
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

test('full ID-card values are returned only to admin/registrar or an explicit server-side profile override', () => {
  assert.match(edge, /select\("app_role,permission_overrides,is_active"\)/);
  assert.match(edge, /applications\.idcard\.read/);
  assert.match(edge, /\["admin", "registrar"\]\.includes/);
  assert.match(edge, /idCardMasked: !revealIdCard/);
  assert.match(edge, /maskThaiId\(normalized\)/);
  assert.match(edge, /idcValid = isValidThaiId\(normalized\)/);
  assert.match(edge, /beneficiary\.idcMasked = true/);
});

test('masked applications remain reviewable but cannot be edited or submitted with hidden ID values', () => {
  const screenStart = html.indexOf('function screen(d,exId,pairMode)');
  const screenEnd = html.indexOf('/* ===== auth ===== */', screenStart);
  const screen = html.slice(screenStart, screenEnd);
  assert.match(screen, /!d\.idcMasked&&!idOK\(d\.idc\)/);
  assert.match(screen, /d\.idcMasked\?'':String\(d\.idc\|\|''\)/);
  assert.match(html, /if\(d\.idcMasked\)e\.push/);
});

test('masked IDs are excluded from exact duplicate matching and do not create false collisions', () => {
  assert.equal((html.match(/idc:a\.data\.idcMasked\?'':\(a\.data\.idc\|\|''\)/g) || []).length, 2);
  const collectStart = html.indexOf('function collectCases()');
  const collectEnd = html.indexOf('function getReview(', collectStart);
  const duplicateScan = html.slice(collectStart, collectEnd);
  assert.match(duplicateScan, /idc:a\.data\.idcMasked\?'':\(a\.data\.idc\|\|''\)/);
});

test('application writes must not be added to the transport without a separate reviewed implementation', () => {
  assert.doesNotMatch(saveFlow, /entity_type\s*:\s*['"]application['"]/);
  assert.doesNotMatch(saveFlow, /applicant_data\s*:/);
});


test('cloud member adapter never fetches or reconstructs full ID-card values', () => {
  assert.match(adapter, /v67_members:'[^']*id_card_last4/);
  assert.doesNotMatch(adapter, /v67_members:'[^']*(id_card_ciphertext|id_card_hash)/);
  assert.match(adapter, /idc:'',idcLast4:m\.id_card_last4\|\|''/);
  assert.doesNotMatch(adapter, /idc:\s*m\.(?:id_card_hash|id_card_ciphertext)/);
});

test('masked or absent member IDs cannot be treated as exact duplicate evidence', () => {
  const memberMapStart = adapter.indexOf('const members=d.v67_members.map');
  const memberMapEnd = adapter.indexOf('const memberLegacyById', memberMapStart);
  const memberMap = adapter.slice(memberMapStart, memberMapEnd);
  assert.match(memberMap, /idc:''/);
  assert.match(memberMap, /idcLast4:m\.id_card_last4\|\|''/);
  assert.doesNotMatch(memberMap, /idc:[^,}]*id_card_last4/);
});


test('health answers are removed from application payloads unless the active profile has explicit permission', () => {
  assert.match(edge, /if \(key === "health" && !revealHealth\) continue/);
  assert.match(edge, /const healthOverride = profile\.permission_overrides\?\.\["applications\.health\.read"\]/);
  assert.match(edge, /typeof healthOverride === "boolean"\s*\? healthOverride\s*:\s*profile\.app_role === "admin"/);
  assert.match(edge, /health\[k\] = flag/);
  assert.match(edge, /typeof flag === "boolean"/);
});

test('inactive staff profiles are rejected before any application data is returned', () => {
  assert.match(edge, /if \(profileError \|\| !profile \|\| profile\.is_active !== true\)/);
  assert.match(edge, /return reply\(403, \{ error: "ไม่พบโปรไฟล์เจ้าหน้าที่ที่ใช้งานได้" \}\)/);
});


test('health permission can be safely stored through the admin allowlist and legacy mapping', () => {
  assert.match(adminEdge, /"applications\.health\.read"/);
  assert.match(adminEdge, /PERMISSIONS\.has\(k\) && typeof val === "boolean"/);
  assert.match(html, /'applications\.health\.read':\['applications\.health\.read'\]/);
  assert.match(html, /const UA_PROFILE_PERMS=PERMS\.filter\(p=>V67_SUPPORTED_OLD_PERMS\.has\(p\[0\]\)\)/);
});
