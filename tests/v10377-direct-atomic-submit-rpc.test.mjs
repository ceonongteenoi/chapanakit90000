import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync(
  new URL("../supabase/migrations/20261224130000_v10377_restrict_direct_atomic_submit_rpc.sql", import.meta.url),
  "utf8",
);
const runtime = readFileSync(
  new URL("./postgres/v10377-restrict-direct-atomic-submit.sql", import.meta.url),
  "utf8",
);
const wrapperMigration = readFileSync(
  new URL("../supabase/migrations/20261224120000_v10369_application_submit_api.sql", import.meta.url),
  "utf8",
);

test("revokes all direct API execution of the low-level atomic submit function", () => {
  assert.match(migration, /revoke all on function public\.v67_submit_application_atomic\(uuid,text,uuid,jsonb,uuid,uuid\[\]\)/);
  assert.match(migration, /from public, anon, authenticated, service_role/);
});

test("retains only the canonical wrapper as the authenticated application submission entry point", () => {
  assert.match(wrapperMigration, /create or replace function public\.v67_submit_application_by_legacy_keys/);
  assert.match(wrapperMigration, /security definer[\s\S]*?set search_path = ''/);
  assert.match(wrapperMigration, /grant execute on function public\.v67_submit_application_by_legacy_keys[\s\S]*?to authenticated/);
  assert.match(runtime, /has_function_privilege\([\s\S]*?'authenticated'[\s\S]*?'public\.v67_submit_application_by_legacy_keys/);
});

test("PostgreSQL runtime test checks direct denial and successful wrapper path", () => {
  assert.match(runtime, /direct atomic RPC call unexpectedly succeeded/);
  assert.match(runtime, /when insufficient_privilege then null/);
  assert.match(runtime, /V10377Runtime/);
  assert.match(runtime, /canonical wrapper must still submit exactly one application/);
});
