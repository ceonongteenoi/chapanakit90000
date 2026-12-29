import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("./postgres/v10449-signed-envelope-atomic-gate.sql", import.meta.url), "utf8");
const runner = readFileSync(new URL("./run-v10448-postgres-fixture.sh", import.meta.url), "utf8");
const doc = readFileSync(new URL("../docs/V104.49-SIGNED-ENVELOPE-ATOMIC-SUBMIT-GATE.md", import.meta.url), "utf8");

test("V104.49 verifies signed payloads against a versioned server-side key", () => {
  for (const text of ["signing_keys", "public.hmac", "signature:v1:", "constant_time_equal", "signingKeyVersion", "expiresAt"]) {
    assert.ok(sql.includes(text), text);
  }
});

test("V104.49 derives actor from auth.uid and sends verified payload to atomic persistence", () => {
  assert.ok(sql.includes("actor uuid:=auth.uid()"));
  assert.ok(sql.includes("v10448_fixture.submit("));
  assert.ok(sql.includes("security definer"));
  assert.ok(sql.includes("alter function v10449_fixture.submit_signed"));
});

test("V104.49 denies direct low-level submit and private signing-key access", () => {
  for (const text of [
    "revoke all on v10449_fixture.signing_keys from public,authenticated",
    "revoke all on function v10449_fixture.verify_envelope",
    "revoke all on function v10448_fixture.submit",
    "grant execute on function v10449_fixture.submit_signed"
  ]) assert.ok(sql.includes(text), text);
});

test("V104.49 exercises valid submit, replay, tampering, actor spoofing, expiry, and missing keys", () => {
  for (const text of [
    "submit_signed(payload,signature_hex",
    "tampered payload accepted",
    "actor substitution accepted",
    "expired envelope accepted",
    "unknown signing key accepted",
    "direct low-level submit bypass accepted"
  ]) assert.ok(sql.includes(text), text);
});

test("V104.49 is included in the disposable PostgreSQL run and remains non-production", () => {
  assert.ok(runner.includes("tests/postgres/v10449-signed-envelope-atomic-gate.sql"));
  assert.ok(doc.includes("not a Supabase migration"));
  assert.ok(doc.includes("Do not copy its grants"));
  assert.ok(doc.includes("Keep V104.44 intake disabled"));
});
