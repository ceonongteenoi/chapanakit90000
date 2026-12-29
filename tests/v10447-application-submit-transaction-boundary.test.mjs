import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const verifier = read("./postgres/v10373-signed-application-envelope.sql");
const runtime = read("./postgres/v10373-signed-application-envelope-runtime.sql");
const legacySubmit = read("../supabase/migrations/20261224120000_v10369_application_submit_api.sql");
const gate = read("../index.html");
const doc = read("../docs/V104.47-APPLICATION-SUBMIT-TRANSACTION-BOUNDARY-AUDIT.md");

test("V104.47 confirms the isolated verifier derives actor identity from auth.uid()", () => {
  assert.match(verifier, /p_actor_id is distinct from auth\.uid\(\)/);
  assert.match(verifier, /private\.v10373_verify_submission_envelope/);
  assert.match(verifier, /extensions\.hmac\([\s\S]*'sha256'/);
  assert.match(runtime, /actor substitution was accepted/);
});

test("V104.47 confirms API roles cannot read fixture keys or execute the private verifier", () => {
  assert.match(verifier, /revoke all on v10373_fixture\.signing_keys from public, anon, authenticated, service_role/);
  assert.match(verifier, /revoke all on function private\.v10373_verify_submission_envelope[\s\S]*from public, anon, authenticated, service_role/);
  assert.match(verifier, /grant execute on function v10373_fixture\.submit_gate[\s\S]*to authenticated/);
  assert.match(runtime, /has_table_privilege\('authenticated'/);
});

test("V104.47 marks the test clock as scaffolding rather than production authorization input", () => {
  assert.match(verifier, /p_test_now_seconds/);
  assert.match(runtime, /fixed clock is fixture-only/);
  assert.match(doc, /production function must use the database clock/i);
});

test("V104.47 does not mistake the verifier gate for a persistence transaction", () => {
  assert.match(verifier, /returns boolean/);
  assert.match(verifier, /return true/);
  assert.doesNotMatch(verifier, /insert into public\.v67_applications/i);
  assert.doesNotMatch(verifier, /insert into .*application_funds/i);
  assert.doesNotMatch(verifier, /insert into .*audit/i);
  assert.doesNotMatch(runtime, /rollback/i);
  assert.match(doc, /does not insert an application, fund links, encrypted PII/i);
});

test("V104.47 keeps the unsafe legacy candidate blocked", () => {
  assert.match(legacySubmit, /jsonb_set\(p_applicant_data - 'funds', '\{idc\}', to_jsonb\(v_idc\), true\)/);
  assert.match(legacySubmit, /extensions\.digest\(v_idc, 'sha256'\)/);
  assert.match(doc, /must remain a blocked candidate/i);
});

test("V104.47 preserves the V104.44 fail-closed browser intake gate", () => {
  const start = gate.indexOf("// V104.44 — local applicant intake");
  const end = gate.indexOf("</script>", start);
  const section = gate.slice(start, end);
  assert.ok(start >= 0 && end > start);
  assert.ok(section.includes("A.intake=localApplicantIntakeUnavailable"));
  assert.ok(section.includes("A.wizSubmit=localApplicantIntakeUnavailable"));
  assert.doesNotMatch(gate, /allowedEntities=new Set\([^)]*['"]application['"]/);
});
