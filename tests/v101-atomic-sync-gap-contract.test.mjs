import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(
  new URL("../supabase/functions/v70-sync/index.ts", import.meta.url),
  "utf8",
);
const contract = readFileSync(
  new URL("../docs/v101-atomic-sync-gap-contract.md", import.meta.url),
  "utf8",
);

test("current source explicitly exposes the ledger-finalize indeterminate outcome", () => {
  assert.match(source, /ledger_finalize_pending/);
  assert.match(source, /บันทึกข้อมูลแล้ว แต่ยังยืนยันสถานะ Sync ไม่สำเร็จ/);
});

test("source baseline confirms ledger reservation and business write are separate requests", () => {
  assert.match(source, /admin\.from\("v70_sync_operations"\)\.insert\(/);
  assert.match(source, /userDb\.from\(table\)\.insert\(writePayload\)/);
  assert.match(source, /admin\.from\("v70_sync_operations"\)\.update\(/);
  assert.match(
    contract,
    /business write and ledger completion are therefore not one PostgreSQL transaction/i,
  );
});

test("the contract forbids unsafe new-key retries after an indeterminate result", () => {
  assert.match(contract, /Do not create a replacement key/);
  assert.match(contract, /Keep the original operation key and payload unchanged/);
  assert.match(contract, /route it to an authorized administrator for reconciliation/);
});

test("atomicity is gated on database integration and concurrency evidence", () => {
  assert.match(contract, /Isolated Postgres integration tests/);
  assert.match(contract, /Concurrent same-key requests proving exactly one business row/);
  assert.match(contract, /Unit tests or source-pattern checks alone do not prove transaction atomicity/);
});
