import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const doc = await readFile(
  new URL("../docs/V10203-NORMALIZED-BROWSER-PII-PROJECTION-INVENTORY.md", import.meta.url),
  "utf8",
);

function projection(table) {
  const match = html.match(new RegExp(table + ":'([^']+)'"));
  assert.ok(match, "explicit projection for " + table + " must exist");
  return match[1].split(",");
}

test("V102.03 records member contact/address fields returned by the browser adapter", () => {
  const fields = projection("v67_members");
  for (const field of ["phone", "address", "notes", "date_of_birth"]) {
    assert.ok(fields.includes(field), "expected audited field " + field);
  }
});

test("V102.03 records beneficiary identity and contact fields returned by the browser adapter", () => {
  const fields = projection("v67_member_beneficiaries");
  for (const field of ["full_name", "relationship", "phone", "age", "id_card_last4"]) {
    assert.ok(fields.includes(field), "expected audited field " + field);
  }
});

test("V102.03 records broad application, notification and audit projections", () => {
  assert.ok(projection("v67_applications").includes("applicant_data"));
  for (const field of ["recipient_user_id", "recipient_member_id", "title"]) {
    assert.ok(projection("v67_notification_outbox").includes(field));
  }
  for (const field of ["actor_id", "entity_id", "changed_fields"]) {
    assert.ok(projection("v67_audit_events").includes(field));
  }
});

test("V102.03 distinguishes browser receipt from Production localStorage persistence", () => {
  assert.match(html, /function save\(\)\{if\(APP_IS_PRODUCTION\)return false/);
  assert.match(doc, /browser still receives the selected fields/i);
  assert.match(doc, /does \*\*not\*\* claim that this specific path persists Production state to localStorage/);
});

test("V102.03 requires DTO replacement and isolated Staging before loader changes", () => {
  assert.match(doc, /purpose-specific, role-scoped DTOs/);
  assert.match(doc, /isolated Staging environment/);
  assert.match(doc, /does not change Production/);
});
