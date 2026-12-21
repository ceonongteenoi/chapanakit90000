import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const matrix = await readFile(new URL("docs/V10317-role-authorization-matrix.md", root), "utf8");

test("all non-Admin role permissions remain unresolved and deny by default", () => {
  for (const role of ["Executive", "Treasurer", "Registrar", "Collector", "Auditor"]) {
    assert.ok(matrix.includes(`| ${role} | U |`), `${role} must remain unresolved`);
  }
  assert.match(matrix, /non-Admin staff privileged actions must be denied/);
});

test("Admin authority is explicit, server-side, and audited", () => {
  assert.match(matrix, /distinct server-side, auditable superuser policy/);
  assert.match(matrix, /Admin performs privileged operation/);
  assert.match(matrix, /emit audit event/);
  assert.match(matrix, /not a client-side role flag/);
});

test("authorization requires both capability and exact fund assignment", () => {
  assert.match(matrix, /approved capability/);
  assert.match(matrix, /active exact-fund assignment/);
  assert.match(matrix, /Capability exists but exact fund assignment absent/);
  assert.match(matrix, /Assignment to Fund A, request Fund B/);
});

test("adversarial tests cover spoofing, member isolation, files, reports, and welfare restriction", () => {
  for (const phrase of [
    "Client changes actor/user ID",
    "Client changes role or adds Admin=true",
    "Member session invokes staff RPC/loader",
    "Cross-fund export/report",
    "Attachment/signature URL from another fund",
    "Welfare collection-only fund application submit",
  ]) assert.ok(matrix.includes(phrase), `missing adversarial case: ${phrase}`);
});

test("read paths share the same privacy boundary; no production implementation is claimed", () => {
  assert.match(matrix, /dashboard aggregates, reports, exports, attachments, signatures, and audit views/);
  assert.match(matrix, /separate DTO projections/);
  assert.match(matrix, /does not authorize implementation or deployment/);
});
