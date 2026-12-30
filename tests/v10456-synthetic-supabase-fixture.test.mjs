import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const fixture = JSON.parse(read("./fixtures/v10456-synthetic-supabase-fixture.json"));
const spec = read("../docs/V104.56-SYNTHETIC-SUPABASE-FIXTURE-SPEC.md");

test("V104.56 fixture contains only synthetic identities and no national-ID values", () => {
  assert.equal(fixture.version, "V104.56");
  assert.equal(fixture.no_real_personal_data, true);
  assert.equal(fixture.no_national_id_values, true);
  assert.equal(fixture.actors.length, 4);
  assert.ok(fixture.actors.every(actor => actor.created_via === "local_auth_only"));
  assert.doesNotMatch(JSON.stringify(fixture), /\b\d{13}\b/);
});

test("V104.56 fixture covers eligible and collection-only fund mapping cases", () => {
  const f5 = fixture.funds.find(fund => fund.legacy_id === "F5");
  assert.equal(f5.accepts_applications, false);
  assert.equal(fixture.funds.filter(fund => fund.accepts_applications).length, 2);
  assert.ok(fixture.application_fund_key_cases.some(item => item.expected_issues.includes("unmapped_fund_key")));
  assert.ok(fixture.application_fund_key_cases.some(item => item.expected_issues.includes("malformed_fund_key")));
  assert.ok(fixture.application_fund_key_cases.some(item => item.expected_issues.includes("fund_not_application_eligible")));
});

test("V104.56 fixture exercises document scope ambiguity and excludes legacy submit migrations", () => {
  assert.ok(fixture.document_cases.some(item => item.expected_issues.includes("ambiguous_member_funds")));
  assert.ok(fixture.excluded_migrations.some(path => path.includes("v10369_application_submit_api")));
  assert.ok(fixture.excluded_migrations.some(path => path.includes("v10368_atomic_application_submit")));
  assert.match(spec, /Do not enable the application intake endpoint/i);
});
