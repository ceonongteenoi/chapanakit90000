import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const html = read('index.html');
const applicationRead = read('supabase/functions/application-read/handler.ts');
const sync = read('supabase/functions/v70-sync/index.ts');
const report = read('docs/V10319-runtime-source-enforcement-mapping.md');

test('browser shell remains preview/local-first and flags broad application PII projection', () => {
  assert.match(html, /V100 Preview \(Development Only\)/);
  assert.match(html, /function save\(\)\{if\(APP_IS_PRODUCTION\)return false/);
  assert.match(html, /const allowedEntities=new Set\(\['member','payment','expense','claim','member_fund','beneficiary','donation'\]\)/);
  assert.match(html, /v67_applications:'id,legacy_id,application_no,applicant_member_id,applicant_data/);
  assert.match(html, /broad browser PII read/);
});

test('application-read handler authenticates and checks active profile but has role defaults and relies on RLS for row scope', () => {
  assert.match(applicationRead, /DETAIL_READ_ROLES = new Set\(\["admin", "registrar"\]\)/);
  assert.match(applicationRead, /auth\.getUser\(token\)/);
  assert.match(applicationRead, /profile\.is_active !== true/);
  assert.match(applicationRead, /return true;[\s\S]*current role default grants applications\.read to Registrar/);
  assert.match(applicationRead, /\.from\("v67_applications"\)[\s\S]*\.select\(SUMMARY_COLUMNS\)/);
  assert.doesNotMatch(applicationRead, /staff_fund_assignments|fund_assignment|\.eq\("fund_id"/);
});

test('v70-sync uses service role for profile/ledger and caller JWT for business writes', () => {
  assert.match(sync, /createClient\(url, serviceKey/);
  assert.match(sync, /admin\.auth\.getUser\(token\)/);
  assert.match(sync, /\.select\("user_id,app_role,is_active,tambon_id"\)/);
  assert.match(sync, /createClient\(url, anonKey,[\s\S]*Authorization: "Bearer " \+ token/);
  assert.match(sync, /userDb\.from\(table\)/);
  assert.match(sync, /v70_sync_operations/);
  assert.match(sync, /application: \{/);
});

test('audit records that client allowlists are not security boundaries and atomic application writes remain required', () => {
  assert.match(report, /A client-side allowlist is not a security boundary/);
  assert.match(report, /Keep application writes disabled/);
  assert.match(report, /one atomic command transaction/);
  assert.match(report, /deployed RLS policies/);
});

test('no Production changes or deployment are represented as completed', () => {
  assert.match(report, /not a live Supabase or deployed Edge Function audit/);
  assert.match(report, /No database, Auth, RLS, Storage, Edge Function deployment/);
});
