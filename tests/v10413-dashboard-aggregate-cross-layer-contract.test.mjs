import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const sql = read("../supabase/migrations/20261229100000_v10410_audited_dashboard_aggregate_rpc.sql");
const edge = read("../supabase/functions/dashboard-aggregate-v10411/handler.mjs");
const client = read("../supabase/functions/_shared/dashboard-aggregate-client-v10412.mjs");

const ROOT = [
  "monthStart", "timezone", "totalCount", "monthlyCount", "submittedCount",
  "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount",
  "draftCount", "unassignedCount", "byTambon",
];
const TAMBON = [
  "tambonId", "tambonName", "totalCount", "submittedCount",
  "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount",
];
const COUNTS = [
  "totalCount", "monthlyCount", "submittedCount", "underReviewCount",
  "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount",
];
const REQUEST = ["request_id", "month", "timezone", "tambon_filter"];

function setBody(source, name) {
  const match = source.match(new RegExp("const\\s+" + name + "\\s*=\\s*new Set\\(\\[([^\\]]*)\\]\\)"));
  assert.ok(match, name + " allowlist exists");
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map(item => item[1]).sort();
}
function assertSameMembers(actual, expected, label) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

test("V104.10 SQL returns exactly the aggregate DTO keys declared by the API layers", () => {
  const sqlKeys = [...sql.matchAll(/(?:^|\\(|,)\\s*'([^']+)'\\s*,/gm)].map(match => match[1]);
  for (const key of [...ROOT, ...TAMBON]) {
    assert.ok(sqlKeys.includes(key), "SQL JSON DTO must include " + key);
  }
  assert.match(sql, /'byTambon'\\s*,\\s*v_by_tambon/);
  assert.match(sql, /public\\.v10410_read_dashboard_aggregate\\s*\\(/);
  assert.match(sql, /private\\.v67_has_permission\\('applications\\.read'\\)/);
  assert.match(sql, /for share/i);
  assert.match(sql, /outcome, total_count, monthly_count/);
  assert.doesNotMatch(sql, /a\\.applicant_data|applicant_data\\s*->|id_card|phone|beneficiary_name/i);
});

test("Edge and browser clients keep identical exact response allowlists", () => {
  assertSameMembers(setBody(edge, "ROOT_KEYS"), ROOT.filter(key => key !== "ok").concat("ok"), "Edge root response allowlist");
  assertSameMembers(setBody(client, "ROOT_KEYS"), ROOT, "Browser root response allowlist");
  assertSameMembers(setBody(edge, "TAMBON_KEYS"), TAMBON, "Edge tambon allowlist");
  assertSameMembers(setBody(client, "TAMBON_KEYS"), TAMBON, "Browser tambon allowlist");
  assert.match(edge, /COUNT_KEYS\\s*=\\s*\\[([\\s\\S]*?)\\]/);
  assert.match(client, /COUNT_KEYS\\s*=\\s*\\[([\\s\\S]*?)\\]/);
  for (const key of COUNTS) {
    assert.ok(edge.includes('"'+key+'"'), "Edge validates " + key);
    assert.ok(client.includes('"'+key+'"'), "Browser validates " + key);
  }
});

test("request contract, RPC name, Edge endpoint and browser URL remain aligned", () => {
  for (const key of REQUEST) {
    assert.ok(edge.includes('"'+key+'"'), "Edge accepts " + key);
    assert.ok(client.includes(key), "Browser sends " + key);
  }
  assert.match(edge, /v10410_read_dashboard_aggregate/);
  assert.match(client, /dashboard-aggregate-v10411/);
  assert.match(edge, /p_request_id:\\s*body\\.request_id/);
  assert.match(edge, /p_month:\\s*body\\.month/);
  assert.match(edge, /p_timezone:\\s*body\\.timezone/);
  assert.match(edge, /p_tambon_filter:\\s*body\\.tambon_filter/);
  assert.match(client, /request_id:\\s*requestId/);
  assert.match(client, /month,\\s*timezone,\\s*tambon_filter:\\s*tambonFilter/);
});

test("all three layers preserve PII minimization and caller-JWT-only boundaries", () => {
  assert.match(edge, /auth\\.getUser\\(token\\)/);
  assert.match(edge, /Authorization:\\s*"Bearer "\\s*\\+\\s*token/);
  assert.match(edge, /isPublicSupabaseKey/);
  assert.match(client, /getAccessToken\\(\\)/);
  assert.match(client, /credentials:\\s*"omit"/);
  assert.match(client, /cache:\\s*"no-store"/);
  assert.doesNotMatch(edge, /SERVICE_ROLE_KEY|sb_secret_/i);
  assert.doesNotMatch(client, /localStorage|sessionStorage|SERVICE_ROLE_KEY|sb_secret_/i);
  for (const forbidden of ["applicant_data", "applicantName", "idCard", "phone", "beneficiaryAddress", "signature", "ocr"]) {
    assert.ok(!ROOT.includes(forbidden) && !TAMBON.includes(forbidden), forbidden + " excluded from DTO schema");
    assert.ok(!setBody(edge, "ROOT_KEYS").includes(forbidden), forbidden + " excluded at Edge");
    assert.ok(!setBody(client, "ROOT_KEYS").includes(forbidden), forbidden + " excluded in browser");
  }
});
