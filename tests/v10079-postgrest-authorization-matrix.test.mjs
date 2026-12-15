import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const matrixUrl = new URL("./fixtures/v10079-postgrest-authorization-matrix.json", import.meta.url);
const matrix = JSON.parse(await readFile(matrixUrl, "utf8"));

const requiredIds = [
  "AUTHZ-001", "AUTHZ-002", "AUTHZ-003", "AUTHZ-004", "AUTHZ-005",
  "AUTHZ-006", "AUTHZ-007", "AUTHZ-008", "AUTHZ-009", "AUTHZ-010",
  "AUTHZ-011", "AUTHZ-012", "AUTHZ-013", "AUTHZ-014", "AUTHZ-015",
  "AUTHZ-016", "AUTHZ-017", "AUTHZ-018", "AUTHZ-019", "AUTHZ-020",
  "AUTHZ-021",
];

test("V100.79 matrix is explicitly isolated and synthetic-only", () => {
  assert.equal(matrix.version, "V100.79");
  assert.equal(matrix.environment, "isolated_preview_only");
  assert.equal(matrix.dataClass, "synthetic_fixtures_only");
  assert.equal(matrix.executionState, "planned_not_executed");
  assert.equal(matrix.productionAllowed, false);
});

test("all required direct API and workflow security cases are present exactly once", () => {
  const ids = matrix.cases.map((item) => item.id);
  assert.deepEqual(ids, requiredIds);
  assert.equal(new Set(ids).size, ids.length);
});

test("every case has a defined actor, expected outcome, and evidence requirement", () => {
  for (const item of matrix.cases) {
    assert.equal(typeof item.category, "string", item.id);
    assert.equal(typeof item.request, "string", item.id);
    assert.equal(typeof item.actor, "string", item.id);
    assert.equal(typeof item.expected, "string", item.id);
    assert.equal(typeof item.evidenceNeeded, "string", item.id);
    assert.ok(item.request.length > 0, item.id);
    assert.ok(item.evidenceNeeded.length > 0, item.id);
  }
});

test("privileged direct-path bypasses and malformed authority cases are expected to deny", () => {
  const byId = Object.fromEntries(matrix.cases.map((item) => [item.id, item]));
  for (const id of ["AUTHZ-001","AUTHZ-002","AUTHZ-003","AUTHZ-005","AUTHZ-006","AUTHZ-008","AUTHZ-009","AUTHZ-010","AUTHZ-011","AUTHZ-012","AUTHZ-013","AUTHZ-014"]) {
    assert.equal(byId[id].expected, "deny", id);
  }
  assert.equal(byId["AUTHZ-021"].expected, "deny_and_preserve_source");
});

test("test-plan metadata never claims backend execution or Production readiness", () => {
  assert.equal(matrix.executionState, "planned_not_executed");
  assert.equal(matrix.productionAllowed, false);
  assert.ok(matrix.cases.every((item) => item.executionState === undefined || item.executionState === "planned_not_executed"));
});
