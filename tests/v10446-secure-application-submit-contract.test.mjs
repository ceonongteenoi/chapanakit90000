import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const api = read('../supabase/functions/application-submit/index.ts');
const sql = read('../supabase/migrations/20261224120000_v10369_application_submit_api.sql');
const secure = read('../supabase/functions/_shared/secure-application-submit.mjs');
const doc = read('../docs/V104.46-SECURE-APPLICATION-SUBMIT-CONTRACT.md');
const html = read('../index.html');
const gateStart = html.indexOf('// V104.44 — local applicant intake');
const gateEnd = html.indexOf('</script>', gateStart);
const gate = html.slice(gateStart, gateEnd);

test('V104.46 keeps the existing applicant intake gate active', () => {
  assert.ok(gateStart >= 0 && gateEnd > gateStart);
  assert.ok(gate.includes('A.intake=localApplicantIntakeUnavailable'));
  assert.ok(gate.includes('A.wizSubmit=localApplicantIntakeUnavailable'));
  assert.doesNotMatch(html, /allowedEntities=new Set\([^)]*['"]application['"]/);
});

test('V104.46 confirms the current Edge Function does not use secure PII envelope preparation', () => {
  assert.match(api, /userDb\.auth\.getUser\(token\)/);
  assert.match(api, /rpc\("v67_submit_application_by_legacy_keys"/);
  assert.doesNotMatch(api, /secure-application-submit|prepareSecureApplicationSubmission/);
  assert.match(secure, /encryptApplicantPiiWithKeyring/);
  assert.match(secure, /signSubmissionEnvelope/);
  assert.match(secure, /const \{ idc, \.\.\.publicApplicantData \} = applicantData/);
});

test('V104.46 guards against the current plaintext ID persistence path being mistaken for release-ready', () => {
  assert.match(sql, /v_applicant_data := jsonb_set\(p_applicant_data - 'funds', '\{idc\}', to_jsonb\(v_idc\), true\)/);
  assert.match(sql, /extensions\.digest\(v_idc, 'sha256'\)/);
  assert.match(doc, /NO-GO for browser wiring/);
  assert.match(doc, /does not import or call/);
});

test('V104.46 records that current duplicate logic blocks draft and requires status approval', () => {
  assert.match(sql, /a\.status not in \('rejected','cancelled'\)/);
  assert.match(doc, /consequently it also blocks `draft`/i);
  assert.match(doc, /status proposal must be approved/i);
});

test('V104.46 keeps signed-envelope verification and atomic persistence as explicit gates', () => {
  assert.match(doc, /database must independently verify the signed envelope/i);
  assert.match(doc, /application row, fund links, encrypted PII rows, lookup tokens, row-audit event, and final idempotency result must commit or roll back in one PostgreSQL transaction/i);
  assert.match(doc, /Do not solve this by introducing a browser-visible service-role key/i);
});
