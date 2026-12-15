import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const plan = JSON.parse(fs.readFileSync(
  new URL("./fixtures/v10081-storage-authorization-contract.json", import.meta.url),
  "utf8"
));

test("V100.81 is specification-only and blocks production", () => {
  assert.equal(plan.status, "planned_not_executed");
  assert.equal(plan.environment, "isolated_preview_only");
  assert.equal(plan.dataClass, "synthetic_file_fixtures_only");
  assert.equal(plan.productionAllowed, false);
  assert.equal(plan.realStorageObjectsAllowed, false);
  assert.equal(plan.mutationsApplied, false);
});

test("current bucket metadata remains private and role-scoped only", () => {
  assert.equal(plan.currentMetadata.bucket, "docs");
  assert.equal(plan.currentMetadata.bucketPublic, false);
  assert.equal(plan.currentMetadata.policies.scope, "bucket_and_role_only");
  assert.deepEqual(plan.currentMetadata.policies.readRoles, [
    "admin", "treasurer", "registrar", "auditor"
  ]);
  assert.deepEqual(plan.currentMetadata.policies.writeRoles, [
    "admin", "treasurer", "registrar"
  ]);
  assert.deepEqual(plan.currentMetadata.policies.deleteRoles, ["admin"]);
});

test("contract covers isolation, path binding, least privilege and validation", () => {
  const ids = new Set(plan.requiredScenarios.map((x) => x.id));
  for (const id of [
    "anonymous-read-denied",
    "member-other-document-read",
    "registrar-cross-tambon-read",
    "registrar-cross-fund-upload",
    "treasurer-other-member-document-read",
    "auditor-upload-denied",
    "collector-document-read-denied",
    "forged-client-role-ignored",
    "forged-object-path-denied",
    "orphan-object-denied",
    "mime-not-allowlisted-denied",
    "oversize-upload-denied",
    "unauthorized-replacement-denied",
    "admin-delete-audited",
    "cross-role-signed-url-denied"
  ]) assert.ok(ids.has(id), "missing scenario: " + id);
});

test("fixture contains no real file or member payloads", () => {
  const serialized = JSON.stringify(plan);
  assert.doesNotMatch(serialized, /data:image|base64,|service_role|secret_key|id_card_number/i);
  assert.ok(plan.requiredScenarios.every((x) => !("fileContent" in x)));
});
