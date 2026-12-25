import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10378-applicant-pii-storage-prototype.sql", import.meta.url), "utf8");
const docs = readFileSync(new URL("../docs/V10378-applicant-pii-storage-prototype.md", import.meta.url), "utf8");

test("V103.78 remains an isolated test fixture, not a production migration", () => {
  assert.match(sql, /TEST FIXTURE ONLY/);
  assert.match(docs, /No Supabase migration/);
  assert.doesNotMatch(docs, /Production-ready/i);
});

test("database prototype encrypts applicant ID and strips plaintext before persistence", () => {
  assert.match(sql, /pgp_sym_encrypt\(/);
  assert.match(sql, /p_applicant_data-'idc'-'funds'/);
  assert.match(sql, /idCardLast4/);
  assert.match(sql, /applicant_id_ciphertext/);
  assert.match(sql, /pgp_sym_decrypt\(/);
});

test("lookup tokens are generated in SQL for every retained key version", () => {
  assert.match(sql, /extensions\.hmac\(/);
  assert.match(sql, /active_lookup_keys/);
  assert.match(sql, /lookup_v1/);
  assert.match(sql, /lookup_v2/);
});

test("legacy duplicate checks and same-fund versus cross-fund rules are explicit", () => {
  assert.match(sql, /legacy_applications/);
  assert.match(sql, /legacy_members/);
  assert.match(sql, /fund_ids && p_fund_ids/);
  assert.match(sql, /Same-person same-fund/);
  assert.match(docs, /different-fund allowance/);
});

test("unhandled beneficiary ID and direct lookup-table reads fail closed", () => {
  assert.match(sql, /Beneficiary ID requires its own encrypted storage path/);
  assert.match(sql, /revoke all on all tables/);
  assert.match(sql, /insufficient_privilege/);
});

test("encryption key availability is checked before applicant ID parsing", () => {
  const keyGuard = sql.indexOf("Applicant encryption key is unavailable");
  const identityParse = sql.indexOf("v_id := regexp_replace");
  assert.ok(keyGuard >= 0 && identityParse > keyGuard);
  assert.match(sql, /Missing-key request persisted application or lookup rows/);
});
