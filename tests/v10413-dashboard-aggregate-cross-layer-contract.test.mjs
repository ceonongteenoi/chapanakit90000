import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const sql = read("../supabase/migrations/20261229100000_v10410_audited_dashboard_aggregate_rpc.sql");
const edge = read("../supabase/functions/dashboard-aggregate-v10411/handler.mjs");
const client = read("../supabase/functions/_shared/dashboard-aggregate-client-v10412.mjs");

const ROOT = ["monthStart", "timezone", "totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount", "byTambon"];
const TAMBON = ["tambonId", "tambonName", "totalCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount"];
const COUNTS = ["totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount"];
const REQUEST = ["request_id", "month", "timezone", "tambon_filter"];

function setBody(source, name) {
  const marker = "const " + name + " = new Set([";
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, name + " allowlist exists");
  const bodyStart = start + marker.length;
  const end = source.indexOf("]);", bodyStart);
  assert.notEqual(end, -1, name + " allowlist closes");
  return source.slice(bodyStart, end).split('"').filter((value, index) => index % 2 === 1).sort();
}
function assertSameMembers(actual, expected, label) {
  assert.deepEqual([...actual].sort(), [...expected].sort(), label);
}

test("V104.10 SQL exposes every root and tambon aggregate key", () => {
  for (const key of [...ROOT, ...TAMBON]) {
    assert.ok(sql.includes("'" + key + "'"), "SQL JSON DTO must include " + key);
  }
  assert.ok(sql.includes("'byTambon', v_by_tambon"));
  assert.ok(sql.includes("public.v10410_read_dashboard_aggregate("));
  assert.ok(sql.includes("private.v67_has_permission('applications.read')"));
  assert.ok(sql.toLowerCase().includes("for share"));
  assert.ok(sql.includes("outcome, total_count, monthly_count"));
  assert.ok(!sql.includes("a.applicant_data"));
  assert.ok(!sql.includes("applicant_data ->"));
});

test("Edge and browser clients keep identical exact response allowlists", () => {
  assertSameMembers(setBody(edge, "ROOT_KEYS"), [...ROOT, "ok"], "Edge root response allowlist");
  assertSameMembers(setBody(client, "ROOT_KEYS"), ROOT, "Browser root response allowlist");
  assertSameMembers(setBody(edge, "TAMBON_KEYS"), TAMBON, "Edge tambon allowlist");
  assertSameMembers(setBody(client, "TAMBON_KEYS"), TAMBON, "Browser tambon allowlist");
  for (const key of COUNTS) {
    assert.ok(edge.includes('"' + key + '"'), "Edge validates " + key);
    assert.ok(client.includes('"' + key + '"'), "Browser validates " + key);
  }
});

test("request contract, RPC name, Edge endpoint and browser URL remain aligned", () => {
  for (const key of REQUEST) {
    assert.ok(edge.includes('"' + key + '"'), "Edge accepts " + key);
    assert.ok(client.includes(key), "Browser sends " + key);
  }
  assert.ok(edge.includes("v10410_read_dashboard_aggregate"));
  assert.ok(client.includes("/functions/v1/dashboard-aggregate-v10411"));
  for (const fragment of [
    "p_request_id: body.request_id", "p_month: body.month",
    "p_timezone: body.timezone", "p_tambon_filter: body.tambon_filter ?? null",
  ]) assert.ok(edge.includes(fragment), "Edge RPC mapping: " + fragment);
  for (const fragment of [
    "request_id: requestId", "month, timezone, tambon_filter: tambonFilter",
  ]) assert.ok(client.includes(fragment), "Browser request mapping: " + fragment);
});

test("all three layers preserve PII minimization and caller-JWT-only boundaries", () => {
  assert.ok(edge.includes("db.auth.getUser(token)"));
  assert.ok(edge.includes('Authorization: "Bearer " + token'));
  assert.ok(edge.includes("isPublicSupabaseKey"));
  assert.ok(client.includes("await getAccessToken()"));
  assert.ok(client.includes('credentials: "omit"'));
  assert.ok(client.includes('cache: "no-store"'));
  assert.ok(!edge.includes("SERVICE_ROLE_KEY"));
  assert.ok(!client.includes("localStorage") && !client.includes("sessionStorage"));
  for (const forbidden of ["applicant_data", "applicantName", "idCard", "phone", "beneficiaryAddress", "signature", "ocr"]) {
    assert.ok(!ROOT.includes(forbidden) && !TAMBON.includes(forbidden), forbidden + " excluded from DTO schema");
    assert.ok(!setBody(edge, "ROOT_KEYS").includes(forbidden), forbidden + " excluded at Edge");
    assert.ok(!setBody(client, "ROOT_KEYS").includes(forbidden), forbidden + " excluded in browser");
  }
});
