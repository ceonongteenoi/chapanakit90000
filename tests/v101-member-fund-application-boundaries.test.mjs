import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");
const [relations, core, sync, html, spec, memberFundPolicy] = await Promise.all([
  read("supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql"),
  read("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("supabase/functions/v70-sync/index.ts"),
  read("index.html"),
  read("docs/v101-member-fund-application-boundaries.md"),
  read("supabase/migrations/20261129155754_v67_member_funds_policy_tuning.sql"),
]);

test("canonical person identity and one relationship per fund are schema-enforced", () => {
  assert.match(core, /id_card_hash\s+text\s+unique/);
  assert.match(relations, /unique\s*\(member_id,\s*fund_id\)/i);
  assert.match(relations, /status\s+text\s+not null default 'active' check \(status in \('active','inactive','ended'\)\)/);
});

test("application schema and sync allowlist do not yet provide normalized fund identity", () => {
  const start = core.indexOf("create table if not exists public.v67_applications");
  const end = core.indexOf("\n);", start);
  assert.notEqual(start, -1);
  const applicationDdl = core.slice(start, end);
  assert.match(applicationDdl, /applicant_member_id/);
  assert.match(applicationDdl, /applicant_data/);
  assert.doesNotMatch(applicationDdl, /\bfund_id\b/);
  const syncStart = sync.indexOf("  application: {");
  const syncEnd = sync.indexOf("\n  },", syncStart);
  const applicationMap = sync.slice(syncStart, syncEnd);
  assert.doesNotMatch(applicationMap, /fund_id/);
});

test("integrity helper currently matches a member-fund link without checking its status", () => {
  const start = html.indexOf("function dataIntegrityScan(state){");
  const end = html.indexOf("\nV.integrity=function()", start);
  assert.notEqual(start, -1);
  const scanner = html.slice(start, end);
  const helperStart = scanner.indexOf("const memberHasFund=");
  const helperEnd = scanner.indexOf(";", helperStart);
  const helper = scanner.slice(helperStart, helperEnd + 1);
  assert.match(helper, /String\(link\.fundId\|\|'\'\)===String\(fundId\|\|'\'\)/);
  assert.doesNotMatch(helper, /link\.status/);
});

test("member-fund RLS write policies are role-only and omit tambon/fund scope", () => {
  assert.ok(memberFundPolicy.includes("for insert to authenticated"));
  assert.ok(memberFundPolicy.includes("for update to authenticated"));
  assert.ok(memberFundPolicy.includes("for delete to authenticated"));
  assert.ok(memberFundPolicy.includes("private.v67_profile_role() in ('admin','treasurer')"));
  assert.doesNotMatch(memberFundPolicy, /tambon_id|is_central|members\.update/);
});

test("audit documents the unresolved rejoin, historical eligibility and RLS scope decisions", () => {
  for (const phrase of [
    "Rejoining must therefore reactivate/update the existing row",
    "event date and status history",
    "Member-fund RLS currently lacks fund/tambon isolation for Treasurer writes",
    "same-fund block, cross-fund warning",
    "welfare fund is collection-only",
  ]) assert.ok(spec.includes(phrase), phrase);
});
