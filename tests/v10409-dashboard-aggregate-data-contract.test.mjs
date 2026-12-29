import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
const listSql = await readFile(new URL("../supabase/migrations/20261228100000_v10396_audited_application_list_rpc.sql", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10409-dashboard-aggregate-data-contract.md", import.meta.url), "utf8");

test("V104.09 pins the canonical application sources and legacy channel mapping", () => {
  assert.match(source, /v67_applications:'id,legacy_id,application_no,applicant_member_id,applicant_data,tambon_id,status,submitted_at,decided_at,decision_note,created_at,updated_at'/);
  assert.match(source, /channel:\(a\.applicant_data\|\|\{\}\)\.channel\|\|'paper'/);
  assert.match(source, /under_review:'returned',submitted:'pending',cancelled:'withdrawn'/);
  assert.match(listSql, /a\.created_at desc/);
  assert.match(listSql, /a\.tambon_id/);
  assert.match(listSql, /p_status_filter not in \('draft','submitted','under_review','approved','rejected','cancelled'\)/);
});

test("V104.09 contract prohibits unsafe channel and applicant-data aggregation", () => {
  const d = doc.toLowerCase();
  for (const phrase of [
    "no `channel` column",
    "must not return or expose the json object",
    "not in the v103.96 canonical status allowlist",
    "half-open timestamp range",
    "canonical `tambon_id`",
    "normalized `source_channel` column",
    "no per-application identifiers",
    "no live supabase objects",
  ]) assert.ok(d.includes(phrase.toLowerCase()), "missing aggregate contract: " + phrase);
});

test("V104.09 keeps aggregate totals independent from paginated list items", () => {
  assert.match(listSql, /limit v_limit offset v_offset/);
  assert.match(doc, /cannot be used to calculate complete dashboard totals/);
  assert.match(doc, /Do not merge draft into pending/);
});
