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

test("permission override semantics are documented from Production definitions", () => {
  assert.match(doc, /matching `permission_overrides` key takes precedence over the role default/);
  assert.match(doc, /Exact JSON text `"true"` grants; `"false"` denies; any other value fails closed/);
  assert.match(doc, /Admin is an explicit unconditional grant/);
  assert.match(doc, /inactive\/missing profiles yield NULL/);
});

test("application SELECT role bypass is distinguished from effective permission checks", () => {
  assert.match(doc, /Admin, Executive, and Auditor are granted row visibility without consulting `applications\.read`/);
  assert.match(doc, /override of `applications\.read=false` does not remove application-row visibility/);
  assert.match(doc, /Executive\/Auditor remain summary-only in the PII review contract/);
  assert.match(doc, /Admin; or Registrar with active profile, effective `applications\.read=true`, and same-tambon scope/);
});

test("hash-chain append design preserves the existing serialization and hash format", () => {
  assert.match(doc, /pg_advisory_xact_lock\(hashtext\('v67_audit_chain'\)\)/);
  assert.match(doc, /latest `event_hash` ordered by `id DESC`/);
  assert.match(doc, /Hash version 2 computes SHA-256/);
  assert.match(doc, /same advisory lock, previous-event ordering, hash version and canonical field serialization/);
});

test("proposed PII RPC explicitly handles SECURITY DEFINER RLS bypass", () => {
  assert.match(doc, /must not claim to be RLS-enforced/);
  assert.match(doc, /must manually enforce every predicate above/);
  assert.match(doc, /empty `search_path`, fully qualified relations\/functions, fixed output columns, no dynamic SQL/);
  assert.match(doc, /Any authorization, row lookup, hash, or audit insert error aborts the transaction and returns no PII/);
  assert.match(doc, /EXECUTE is revoked from PUBLIC and granted only to `authenticated`/);
});
