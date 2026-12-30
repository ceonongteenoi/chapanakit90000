import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/application-submit/index.ts", import.meta.url),
  "utf8",
);
const migration = readFileSync(
  new URL("../supabase/migrations/20261224120000_v10369_application_submit_api.sql", import.meta.url),
  "utf8",
);

test("legacy application submit migration remains identifiable but is no longer called by the Edge Function", () => {
  assert.match(migration, /create or replace function public\.v67_submit_application_by_legacy_keys/);
  assert.doesNotMatch(source, /v67_submit_application_by_legacy_keys|\.rpc\(/);
});

test("legacy RPC is authenticated-only and its low-level atomic writer remains server-controlled", () => {
  assert.match(migration, /grant execute on function public\.v67_submit_application_by_legacy_keys[\s\S]*to authenticated/);
  assert.match(migration, /return public\.v67_submit_application_atomic/);
  assert.match(migration, /p_applicant_data/);
});

test("legacy migration's duplicate and fund eligibility rules remain covered by its SQL contract", () => {
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /a\.status not in \('rejected','cancelled'\)/);
  assert.match(migration, /accepts_applications is distinct from true/);
  assert.match(migration, /f\.is_central is true and f\.tambon_id is null/);
});
