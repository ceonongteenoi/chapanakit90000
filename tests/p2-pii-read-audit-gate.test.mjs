import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const doc = await readFile(new URL("../docs/P2-PII-READ-AUDIT-GATE.md", import.meta.url), "utf8");

test("PII read audit gate records the verified append-only Production boundary", () => {
  assert.match(doc, /RLS is enabled on `public\.v67_audit_events`/);
  assert.match(doc, /authenticated` has SELECT only/);
  assert.match(doc, /private\.v67_audit_row\(\)` is a SECURITY DEFINER trigger function/);
  assert.match(doc, /not a callable read-audit API/);
});

test("PII review stays blocked until read and audit share a proven transaction", () => {
  assert.match(doc, /single, narrowly scoped Postgres RPC transaction/);
  assert.match(doc, /audit event is appended successfully before any PII is returned/);
  assert.match(doc, /keep the PII review endpoint disabled/);
  assert.match(doc, /real JWTs and real Postgres RLS/);
});

test("audit contract forbids personal values and untrusted actor attribution", () => {
  assert.match(doc, /must not trust actor, role, tambon, purpose, or permission values supplied by the browser/);
  assert.match(doc, /Never store applicant_data/);
  assert.match(doc, /full\/partial ID card values, phone, address, beneficiary names, health details/);
  assert.match(doc, /server-generated correlation identifier/);
});

test("release boundary prohibits Production mutation and frontend exposure", () => {
  assert.match(doc, /not deployed or wired to the frontend/);
  assert.match(doc, /No Production schema, policy, grant, function, audit row, Auth record, Edge Function, or business data was changed/);
});
