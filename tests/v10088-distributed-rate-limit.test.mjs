import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sqlPath = "supabase/proposals/v10088_distributed_rate_limit.sql";
const docPath = "docs/V100.88-DISTRIBUTED-RATE-LIMIT.md";

test("rate limiter stores only scoped HMAC fingerprints and expiring buckets", async () => {
  const sql = await readFile(sqlPath, "utf8");
  assert.match(sql, /key_hash text not null/i);
  assert.match(sql, /key_hash ~ '\^\[a-f0-9\]\{64\}\$'/i);
  assert.match(sql, /expires_at timestamptz not null/i);
  assert.doesNotMatch(sql, /id_card|pin_hash|phone|ip_address|authorization/i);
});

test("rate limit increments serialize through a unique-key upsert", async () => {
  const sql = await readFile(sqlPath, "utf8");
  assert.match(sql, /primary key \(scope, key_hash, window_start\)/i);
  assert.match(sql, /on conflict \(scope, key_hash, window_start\)/i);
  assert.match(sql, /hit_count = least\(b\.hit_count \+ 1, p_limit \+ 1\)/i);
  assert.match(sql, /returning b\.hit_count into v_hit_count/i);
  assert.match(sql, /p_window_seconds > 3600/i);
  assert.match(sql, /p_limit > 1000/i);
});

test("browser roles cannot read buckets or execute the RPC", async () => {
  const sql = await readFile(sqlPath, "utf8");
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /revoke all on table[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /revoke all on function[\s\S]*from public, anon, authenticated/i);
  assert.match(sql, /grant select, insert, update, delete[\s\S]*to service_role/i);
  assert.match(sql, /grant execute on function[\s\S]*to service_role/i);
});

test("release contract blocks trusting unverified client IP headers", async () => {
  const doc = await readFile(docPath, "utf8");
  assert.match(doc, /trusted client IP header/i);
  assert.match(doc, /must not be wired into production/i);
  assert.match(doc, /isolated PostgreSQL/i);
});
