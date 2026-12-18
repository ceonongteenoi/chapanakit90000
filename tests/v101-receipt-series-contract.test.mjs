import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const paymentMigration = readFileSync(
  new URL("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", import.meta.url),
  "utf8",
);
const donationMigration = readFileSync(
  new URL("../supabase/migrations/20261201024835_v70_prepare_donations_and_adapter_schema.sql", import.meta.url),
  "utf8",
);
const syncSource = readFileSync(
  new URL("../supabase/functions/v70-sync/index.ts", import.meta.url),
  "utf8",
);
const contract = readFileSync(
  new URL("../docs/v101-receipt-series-contract.md", import.meta.url),
  "utf8",
);

test("payment receipt number is currently globally unique", () => {
  assert.match(paymentMigration, /receipt_no\s+text\s+unique/i);
});

test("donation receipt number currently has no inline uniqueness constraint", () => {
  const table = donationMigration.match(/create table if not exists public\.v70_donations \(([\s\S]*?)\n\);/i)?.[1] ?? "";
  assert.match(table, /receipt_no\s+text\s*,/i);
  assert.doesNotMatch(table, /receipt_no\s+text\s+unique/i);
});

test("current Sync accepts a caller-provided receipt number rather than allocating it", () => {
  assert.match(syncSource, /payment:\s*\{[\s\S]*?insert:\s*\[[^\]]*"receipt_no"/);
  assert.match(syncSource, /donation:\s*\{[\s\S]*?insert:\s*\[[^\]]*"receipt_no"/);
  assert.match(contract, /never in browser code and never by trusting a caller-supplied final number/i);
});

test("contract preserves historical numbers and leaves document-series policy unresolved", () => {
  assert.match(contract, /Preserve every existing receipt number/);
  assert.match(contract, /Do not silently decide whether payment receipts and donation receipts/);
  assert.match(contract, /shared, both tables must allocate from the same central fund\/series register/i);
  assert.match(contract, /If separate, each document series has an independent counter/i);
});

test("counter allocation is gated on a transaction and concurrency evidence", () => {
  assert.match(contract, /transactionally locked counter\/register/);
  assert.match(contract, /Test concurrent allocations, rollback, retry/);
  assert.match(contract, /No Production DDL/);
});
