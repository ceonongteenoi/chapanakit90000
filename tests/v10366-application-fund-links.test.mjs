import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [core, migration, fixture, assertions, html] = await Promise.all([
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("supabase/migrations/20261223140000_v10366_application_fund_links.sql"),
  read("tests/postgres/v10366-application-fund-links-fixture.sql"),
  read("tests/postgres/v10366-application-fund-links.sql"),
  read("index.html"),
]);

test("application-to-fund relationship is normalized as many-to-many, not a single fund_id", () => {
  assert.match(migration, /primary key \(application_id, fund_id\)/i);
  assert.match(migration, /application_id uuid not null references public\.v67_applications\(id\)/i);
  assert.match(migration, /fund_id uuid not null references public\.v67_funds\(id\)/i);
  assert.match(core, /applicant_data jsonb not null/);
});

test("legacy backfill accepts exact fund keys only and quarantines unknown or ambiguous keys", () => {
  assert.match(migration, /f\.legacy_id = s\.source_fund_key\s+or f\.fund_code = s\.source_fund_key/i);
  assert.doesNotMatch(migration, /tambon_id|f\.name|ilike|similar to/i);
  assert.match(migration, /unmapped_fund_key/);
  assert.match(migration, /ambiguous_fund_key/);
  assert.match(migration, /malformed_fund_list/);
  assert.match(migration, /malformed_fund_key/);
  assert.match(migration, /accepts_applications boolean not null default true/);
  assert.ok(migration.includes("update public.v67_funds set accepts_applications = false where legacy_id = 'F5'"));
  assert.match(migration, /fund_not_application_eligible/);
  assert.match(migration, /count\(distinct f\.id\)/i);
});

test("new relationship and issue tables are server-only until scoped API and RLS policies exist", () => {
  assert.match(migration, /enable row level security/i);
  assert.match(migration, /revoke all[\s\S]*from public, anon, authenticated/i);
  assert.match(migration, /grant all[\s\S]*to service_role/i);
  assert.match(assertions, /has_table_privilege\('authenticated'/i);
});

test("application form stores multiple selected fund keys and collection-only approval remains blocked", () => {
  assert.match(html, /funds:\[\]/);
  assert.match(html, /d\.funds\.slice\(\)/);
  assert.match(html, /d\.funds\.filter\(fid=>prior\.includes\(fid\)\)/);
  assert.match(html, /some\(isCollectionOnlyFund\)/);
});

test("synthetic PostgreSQL assertions cover exact mapping, duplicate keys, and fail-closed cases", () => {
  assert.match(fixture, /v10366-app-multi/);
  assert.match(fixture, /DUPLICATE-KEY/);
  assert.match(assertions, /unknown fund key must be quarantined/);
  assert.match(assertions, /collection-only F5 must never be linked to an application/);
  assert.match(assertions, /collection-only fund must be quarantined as application-ineligible/);
  assert.match(assertions, /ambiguous fund key must be quarantined/);
  assert.match(assertions, /malformed fund list must be quarantined/);
  assert.match(assertions, /non-string fund array items must be quarantined/);
});
