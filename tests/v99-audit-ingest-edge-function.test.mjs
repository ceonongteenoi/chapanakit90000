import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../supabase/functions/v99-audit-ingest/index.ts", import.meta.url), "utf8");

test("audit endpoint authenticates caller JWT and loads active profile", () => {
  assert.match(source, /Authorization/);
  assert.match(source, /auth\.getUser\(token\)/);
  assert.match(source, /from\("v67_profiles"\)/);
  assert.match(source, /is_active !== true/);
});

test("audit endpoint checks target record through caller-scoped RLS", () => {
  assert.match(source, /global:\s*\{\s*headers:\s*\{\s*Authorization:\s*"Bearer "\s*\+\s*token/);
  assert.match(source, /from\(table\)\s*\.select\("id"\)/);
  assert.match(source, /Record is unavailable to this account/);
});

test("audit endpoint uses a bounded body and an allowlisted event contract", () => {
  assert.match(source, /MAX_BODY_BYTES = 8192/);
  assert.match(source, /new TextEncoder\(\)\.encode\(rawBody\)\.byteLength/);
  assert.match(source, /normalizeAuditIntent\(raw\)/);
});

test("audit endpoint never trusts actor or hash fields and never writes directly", () => {
  assert.match(source, /userDb\.rpc\("v99_append_personal_data_audit"/);
  assert.doesNotMatch(source, /\.from\(["']v67_audit_events["']\)\s*\.insert/);
  assert.doesNotMatch(source, /SUPABASE_SERVICE_ROLE_KEY|service_role/i);
  assert.doesNotMatch(source, /actor_id\s*:/);
  assert.doesNotMatch(source, /actor_role\s*:/);
  assert.doesNotMatch(source, /prev_hash\s*:/);
  assert.doesNotMatch(source, /event_hash\s*:/);
});

test("audit endpoint fails closed while the database append RPC is unavailable", () => {
  assert.match(source, /Audit recording is not configured/);
  assert.match(source, /return reply\(503/);
});
