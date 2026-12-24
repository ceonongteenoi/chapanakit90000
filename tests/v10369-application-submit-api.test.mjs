import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/application-submit/index.ts", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../supabase/migrations/20261224120000_v10369_application_submit_api.sql", import.meta.url),
  "utf8",
);

test("validates the Supabase Auth bearer token and uses the caller JWT without service role", () => {
  assert.match(source, /Authorization/);
  assert.match(source, /userDb\.auth\.getUser\(token\)/);
  assert.match(source, /Authorization: "Bearer " \+ token/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
});

test("CORS preflight uses a valid empty 204 response", () => {
  assert.match(source, /new Response\(null, \{ status: 204, headers: CORS_HEADERS \}\)/);
});

test("calls only the dedicated atomic legacy-key RPC", () => {
  assert.match(source, /rpc\("v67_submit_application_by_legacy_keys"/);
  assert.doesNotMatch(source, /\.from\("v67_applications"\)\.insert/);
  assert.match(migration, /create or replace function public\.v67_submit_application_by_legacy_keys/);
  assert.match(migration, /return public\.v67_submit_application_atomic/);
});

test("accepts exact tambon names and legacy fund keys but never trusts client UUID mappings", () => {
  assert.match(source, /tambon_name/);
  assert.match(source, /fund_keys/);
  assert.match(migration, /where t\.name = btrim\(p_tambon_name\)/);
  assert.match(migration, /join public\.v67_funds f on f\.legacy_id = x\.fund_key/);
  assert.doesNotMatch(source, /fund_ids/);
});

test("rejects duplicate or malformed fund keys and strips client funds from applicant JSON", () => {
  assert.match(source, /new Set\(fundKeys\)/);
  assert.match(source, /delete data\.funds/);
  assert.match(migration, /Duplicate fund keys are not allowed/);
  assert.match(migration, /unmapped or ambiguous/);
});

test("refuses binary attachments and signature payloads in applicant JSON", () => {
  assert.match(source, /BLOCKED_BINARY_FIELDS/);
  assert.match(source, /const inspect = \(node: unknown, depth = 0\)/);
  assert.match(source, /depth > 12/);
  assert.match(source, /ไฟล์ รูปบัตร และลายเซ็นต้องส่งผ่านระบบเอกสาร/);
  assert.match(source, /MAX_BODY_BYTES/);
});

test("preserves four-tambon central fund eligibility and local fund isolation", () => {
  assert.match(migration, /f\.is_central is true and f\.tambon_id is null/);
  assert.match(migration, /f\.is_central is false and f\.tambon_id = p_tambon_id/);
  assert.match(migration, /nullif\(btrim\(f\.legacy_id\), ''\) is null/);
  assert.match(migration, /accepts_applications is distinct from true/);
});

test("generates server-side application numbers and includes them in the response", () => {
  assert.match(migration, /private\.v67_application_no_seq/);
  assert.match(migration, /'APP-' \|\| \(extract\(year from current_date\)::integer \+ 543\)/);
  assert.match(migration, /'application_no', v_application_no/);
});

test("enforces essential application validation and same-fund duplicate rules server-side", () => {
  assert.match(migration, /Applicant national ID checksum is invalid/);
  assert.match(migration, /substring\(v_idc, v_i, 1\)::integer \* \(14 - v_i\)/);
  assert.match(migration, /PDPA consent and application read acknowledgement are required/);
  assert.match(migration, /At least one named beneficiary is required/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /a\.status not in \('rejected','cancelled'\)/);
  assert.match(migration, /mf\.status = 'active'/);
  assert.match(migration, /m\.id_card_hash = v_idc_hash/);
  assert.match(migration, /m\.member_status = 'active'/);
  assert.match(migration, /extensions\.digest\(v_idc, 'sha256'\)/);
  assert.match(migration, /m\.id = p_applicant_member_id[\s\S]*m\.id_card_hash = v_idc_hash/);
});

test("enforces active Admin/Registrar profile and applications.create inside SQL", () => {
  assert.match(migration, /v_role not in \('admin','registrar'\)/);
  assert.match(migration, /private\.v67_has_permission\('applications\.create'\)/);
  assert.match(migration, /p\.is_active = true/);
  assert.match(migration, /Registrar may submit applications only in own tambon/);
});

test("keeps RPC execution authenticated-only and revokes service role", () => {
  assert.match(migration, /revoke all on function public\.v67_submit_application_by_legacy_keys[\s\S]*from public, anon, service_role/);
  assert.match(migration, /grant execute on function public\.v67_submit_application_by_legacy_keys[\s\S]*to authenticated/);
});

const runtimeFixture = readFileSync(
  new URL("./postgres/v10369-application-submit-api.sql", import.meta.url),
  "utf8",
);
const piiGate = readFileSync(
  new URL("../docs/V10369-application-pii-release-gate.md", import.meta.url),
  "utf8",
);

test("PostgreSQL runtime fixture has balanced DO blocks and valid dollar terminators", () => {
  assert.equal((runtimeFixture.match(/do \$\$/g) || []).length, (runtimeFixture.match(/end \$\$;/g) || []).length);
  assert.doesNotMatch(runtimeFixture, /end \$;/);
  assert.match(runtimeFixture, /when invalid_parameter_value then null;\s*end \$\$;/);
});

test("Production remains blocked until applicant ID encryption and keyed lookup are implemented", () => {
  assert.match(piiGate, /BLOCKED for browser wiring and every real-data environment/);
  assert.match(piiGate, /Do not persist the full national ID in/);
  assert.match(piiGate, /separate keyed HMAC-SHA-256 lookup key/);
  assert.match(piiGate, /No encryption\/HMAC secrets have been provisioned or changed/);
});

const piiCrypto = readFileSync(
  new URL("./v10370-applicant-pii-crypto.test.mjs", import.meta.url),
  "utf8",
);
const piiModule = readFileSync(
  new URL("../supabase/functions/_shared/applicant-pii.mjs", import.meta.url),
  "utf8",
);

test("V103.70 cryptographic module uses AES-GCM and independent HMAC-SHA-256 without embedded keys", () => {
  assert.match(piiModule, /name: "AES-GCM"/);
  assert.match(piiModule, /name: "HMAC", hash: "SHA-256"/);
  assert.match(piiModule, /crypto\.getRandomValues\(new Uint8Array\(12\)\)/);
  assert.match(piiModule, /additionalData: aad/);
  assert.doesNotMatch(piiModule, /-----BEGIN|[A-Za-z0-9+/]{43}=/);
  assert.match(piiCrypto, /rejects tampered ciphertext/);
  assert.match(piiCrypto, /stable HMAC lookup/);
  assert.match(piiCrypto, /fails closed/);
});
