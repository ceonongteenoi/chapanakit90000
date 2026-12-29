import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const api = read("../supabase/functions/application-submit/index.ts");
const secure = read("../supabase/functions/_shared/secure-application-submit.mjs");
const runner = read("./run-v10448-postgres-fixture.sh");
const migrationInventory = read("../docs/v101-migration-replay-safety-inventory.md");
const audit = read("../docs/V104.50-DISPOSABLE-SUPABASE-E2E-READINESS.md");
const html = read("../index.html");

test("V104.50 does not mislabel the PostgreSQL fixture as a Supabase stack", () => {
  assert.match(runner, /postgres:16-alpine/);
  assert.doesNotMatch(runner, /supabase start|supabase db reset|supabase functions serve/);
  assert.match(audit, /does not start GoTrue, PostgREST, Storage, or the Supabase gateway/);
  assert.match(audit, /No full Supabase E2E run is claimed/);
});

test("V104.50 blocks blind migration replay when Supabase bootstrap is absent", () => {
  assert.equal(existsSync(new URL("../supabase/config.toml", import.meta.url)), false);
  assert.match(migrationInventory, /destructive_reset/);
  assert.match(migrationInventory, /synthetic_import/);
  assert.match(migrationInventory, /Never run as part of an automated migration replay/);
  assert.match(audit, /No migration was replayed/);
});

test("V104.50 records that the current Edge Function still bypasses secure preparation", () => {
  assert.match(api, /userDb\.auth\.getUser\(token\)/);
  assert.match(api, /rpc\("v67_submit_application_by_legacy_keys"/);
  assert.doesNotMatch(api, /prepareSecureApplicationSubmission|secure-application-submit/);
  assert.match(secure, /encryptApplicantPiiWithKeyring/);
  assert.match(secure, /signSubmissionEnvelope/);
  assert.match(secure, /does not call Supabase or persist data/);
});

test("V104.50 preserves the fail-closed browser intake until real integration proof exists", () => {
  const start = html.indexOf("// V104.44 — local applicant intake");
  const end = html.indexOf("</script>", start);
  assert.ok(start >= 0 && end > start);
  const section = html.slice(start, end);
  assert.ok(section.includes("A.intake=localApplicantIntakeUnavailable"));
  assert.ok(section.includes("A.wizSubmit=localApplicantIntakeUnavailable"));
  assert.match(audit, /keep V104\.44 browser intake fail-closed/i);
});
