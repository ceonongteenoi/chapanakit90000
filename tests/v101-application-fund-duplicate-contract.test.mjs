import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
const [core, edge, spec, returnedPolicy] = await Promise.all([
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("supabase/functions/v70-sync/index.ts"),
  read("docs/v101-application-fund-duplicate-contract.md"),
  read("docs/V10198-returned-application-status-policy.md"),
]);

test("current application schema has no normalized fund_id and applicant_member_id is nullable", () => {
  const block = core.match(/create table if not exists public\.v67_applications \(([\s\S]*?)\n\);/);
  assert.ok(block, "application table definition must exist");
  assert.doesNotMatch(block[1], /\bfund_id\b/);
  assert.match(block[1], /applicant_member_id uuid references public\.v67_members\(id\)/);
  assert.match(spec, /currently has \`applicant_member_id\`, \`applicant_data\`, \`tambon_id\`.*no normalized \`fund_id\`/);
});

test("current sync application allowlists do not bind fund_id", () => {
  const block = edge.match(/application:\s*\{([\s\S]*?)\n\s*\},\n\s*member:/);
  assert.ok(block, "application sync entity must exist");
  assert.doesNotMatch(block[1], /fund_id/);
  assert.match(block[1], /applicant_member_id/);
});

test("source workbooks do not provide a reliable normalized fund mapping", () => {
  assert.match(spec, /does not expose a normalized fund identifier column/);
  assert.match(spec, /likewise no explicit fund_id column/);
  assert.match(spec, /Do not infer fund_id from the member number prefix, leader, agent, line, or tambon/);
});

test("same-fund block and cross-fund warning remain distinct", () => {
  assert.match(spec, /same normalized person and same \`fund_id\`/);
  assert.match(spec, /allow submission if the target fund is eligible/);
  assert.match(spec, /A cross-fund match is never converted into a same-fund block/);
});

test("identity matching uses server-only keyed HMAC, not weak fallback matching", () => {
  assert.match(spec, /keyed HMAC identity token on a trusted server/);
  assert.match(spec, /Do not use a plain unsalted SHA hash/);
  assert.match(spec, /Do not fall back to plain hash, last-four digits, name\/date-of-birth matching/);
  assert.match(spec, /never return the HMAC or full identity number/i);
});

test("blocking statuses and reapplication semantics are explicit but require confirmation", () => {
  for (const status of ["submitted", "under_review", "approved"]) assert.ok(spec.includes("\`"+status+"\`"));
  for (const status of ["rejected", "cancelled"]) assert.ok(spec.includes("\`"+status+"\`"));
  assert.match(spec, /must be confirmed against the actual application rules/);
});

test("welfare fund remains collection-only and is rejected as an application target", () => {
  assert.match(spec, /Welfare fund is collection-only/);
  assert.match(spec, /collection-only welfare funds are rejected/);
});

test("legacy rows are not auto-assigned to a fund", () => {
  assert.match(spec, /do not infer a fund from tambon alone/i);
  assert.match(spec, /quarantine ambiguous\/unmapped rows for authorized human review/i);
  assert.match(spec, /Missing\/unverified fund_id on legacy row => quarantined; never auto-inferred/i);
});

test("writes require a single atomic server command, not generic sync CRUD", () => {
  assert.match(spec, /same database transaction/);
  assert.match(spec, /No application insert\/update should be exposed through generic CRUD/);
  assert.match(spec, /Production application writes remain disabled/);
});

test("cross-fund warning does not disclose other applicants' records", () => {
  assert.match(spec, /minimal warning such as \`other_fund_relationship_exists: true\`/);
  assert.match(spec, /do not reveal another fund's application details/);
});


test("legacy application inventory distinguishes records from fund-reference occurrences", () => {
  assert.match(returnedPolicy, /48 legacy application records/);
  assert.match(returnedPolicy, /58 total fund references/);
  assert.match(returnedPolicy, /F1 = 48, F2 = 6, F3 = 4/);
  assert.match(returnedPolicy, /must not be added and described as unique application records/);
  for (const [status, count] of [["pending",18],["approved",20],["returned",2],["draft",4],["rejected",2],["withdrawn",2]]) {
    assert.match(returnedPolicy, new RegExp(String.fromCharCode(96)+status+String.fromCharCode(96)+"\\s*=\\s*"+count));
  }
});

test("returned status policy remains explicitly provisional and separate from implementation", () => {
  const tick = String.fromCharCode(96);
  assert.ok(returnedPolicy.includes("| "+tick+"returned"+tick+" | Block |"));
  assert.ok(returnedPolicy.includes("| "+tick+"draft"+tick+" | Do not block |"));
  assert.ok(returnedPolicy.includes("| "+tick+"rejected"+tick+" | Do not block |"));
  assert.ok(returnedPolicy.includes("| "+tick+"withdrawn"+tick+" | Do not block |"));
  assert.match(returnedPolicy, /safe provisional default/);
  assert.match(returnedPolicy, /Production application writes remain disabled/);
});
