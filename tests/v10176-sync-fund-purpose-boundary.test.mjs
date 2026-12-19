import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const sync = read("supabase/functions/v70-sync/index.ts");
const app = read("index.html");
const design = read("docs/V10175-fund-purpose-enforcement-design.md");

function entityBlock(entity, nextEntity) {
  const start = sync.indexOf(`  ${entity}: {`);
  const end = nextEntity ? sync.indexOf(`  ${nextEntity}: {`, start + 1) : sync.indexOf("\n};", start);
  assert.ok(start >= 0, `missing Sync entity: ${entity}`);
  assert.ok(end > start, `missing next Sync entity: ${nextEntity}`);
  return sync.slice(start, end);
}

test("Sync business write allowlists expose the fund references that need database enforcement", () => {
  assert.match(entityBlock("application", "member"), /"applicant_data"/);
  assert.match(entityBlock("payment", "expense"), /"member_id","fund_id"/);
  assert.match(entityBlock("claim", "member_fund"), /"member_id","fund_id"/);
  assert.match(entityBlock("member_fund", "beneficiary"), /"member_id","fund_id"/);
  assert.match(design, /Validate every value in `applicant_data->'funds'`/);
});

test("Sync business-table writes retain the caller JWT rather than using service-role bypass", () => {
  assert.match(sync, /createClient\(url, anonKey,[\s\S]*Authorization: "Bearer " \+ token/);
  assert.match(sync, /userDb\.from\(table\)\.insert\(writePayload\)/);
  assert.match(sync, /userDb\.from\(table\)\.update\(writePayload\)/);
  assert.match(design, /Retain least-privilege caller-JWT business writes/);
});

test("the operation ledger and business mutation remain separate transactions in this source baseline", () => {
  assert.match(sync, /admin\.from\("v70_sync_operations"\)\.insert\(/);
  assert.match(sync, /admin\.from\("v70_sync_operations"\)\.update\(/);
  assert.match(sync, /userDb\.from\(table\)\.insert\(writePayload\)/);
  assert.match(design, /business mutation and operation-ledger completion atomic/i);
  assert.match(design, /This source review is not evidence of the currently deployed Edge Function version/);
});

test("application Sync transport remains disconnected from the browser until end-to-end security tests pass", () => {
  const references = [...app.matchAll(/v70SyncRequest\s*\(/g)];
  assert.equal(
    references.length,
    1,
    "Keep the declaration only; do not wire application or financial forms to Sync before DB purpose enforcement and real JWT tests.",
  );
});

test("the source baseline does not claim that Sync currently enforces collection-only purpose", () => {
  assert.doesNotMatch(sync, /isCollectionOnlyFund|isMembershipFund|fund_purpose/);
  assert.match(design, /Unknown purpose must fail closed/);
  assert.match(design, /The checked-in source itself warns that operation-ledger and business writes are not atomic/);
});
