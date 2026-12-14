import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261214080000_v10049_allow_application_sync_entity.sql", import.meta.url),
  "utf8",
);

test("V100.49 migration retains all previous sync entity types", () => {
  for (const entity of ["member", "payment", "expense", "claim", "member_fund", "beneficiary", "donation"]) {
    assert.match(migration, new RegExp("'" + entity + "'"));
  }
});

test("V100.49 migration adds application to the sync entity allowlist", () => {
  assert.match(migration, /'application'/);
  assert.match(migration, /v70_sync_operations_entity_type_check/);
  assert.match(migration, /check\s*\(/i);
});

test("V100.49 migration is transactional and does not rewrite ledger rows", () => {
  assert.match(migration, /^begin;/m);
  assert.match(migration, /^commit;/m);
  assert.doesNotMatch(migration, /\b(delete\s+from|truncate|update\s+public\.v70_sync_operations)\b/i);
  assert.doesNotMatch(migration, /drop\s+table/i);
});

console.log("V100.49 application sync ledger migration tests: PASS");
