import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = path => readFile(new URL(path, root), "utf8");

function keysFromSet(source, name) {
  const match = source.match(new RegExp(String.raw`const ${name} = new Set\\(\\[([\\s\\S]*?)\\]\\)`));
  assert.ok(match, `missing allowlist ${name}`);
  return [...match[1].matchAll(/["']([^"']+)["']/g)].map(item => item[1]).sort();
}
function keysFromSqlObject(source) {
  return [...source.matchAll(/'([^']+)'\\s*,/g)].map(item => item[1]).sort();
}
function sameKeys(actual, expected, label) {
  assert.deepEqual(actual, [...expected].sort(), label);
}

test("V104.00 SQL review DTO keys match V104.01 Edge and V104.02 browser allowlists", async () => {
  const sql = await read("supabase/migrations/20261228120000_v10400_audited_application_review_rpc.sql");
  const edge = await read("supabase/functions/application-review-v10401/handler.mjs");
  const browser = await read("supabase/functions/_shared/application-review-client.mjs");

  const main = sql.match(/v_result\\s*:=\\s*jsonb_build_object\\(([\\s\\S]*?)\\n\\s*\\);/i)?.[1];
  assert.ok(main, "SQL must construct a minimized review DTO");
  const mainWithoutApplicant = main.replace(/'applicant'\\s*,\\s*jsonb_build_object\\([\\s\\S]*?\\)\\s*,\\s*'funds'/i, "'applicant', null, 'funds'");
  const sqlApplicationKeys = keysFromSqlObject(mainWithoutApplicant);
  const edgeApplicationKeys = keysFromSet(edge, "ROOT_KEYS");
  const browserApplicationKeys = keysFromSet(browser, "APP_KEYS");
  sameKeys(sqlApplicationKeys, edgeApplicationKeys, "Edge application allowlist must match SQL DTO keys");
  sameKeys(sqlApplicationKeys, browserApplicationKeys, "Browser application allowlist must match SQL DTO keys");

  const applicant = sql.match(/'applicant'\\s*,\\s*jsonb_build_object\\(([\\s\\S]*?)\\)\\s*,\\s*'funds'/i)?.[1];
  assert.ok(applicant, "SQL must construct an explicit applicant DTO");
  const sqlApplicantKeys = keysFromSqlObject(applicant);
  sameKeys(sqlApplicantKeys, keysFromSet(edge, "APPLICANT_KEYS"), "Edge applicant allowlist must match SQL");
  sameKeys(sqlApplicantKeys, keysFromSet(browser, "APPLICANT_KEYS"), "Browser applicant allowlist must match SQL");

  const funds = sql.match(/jsonb_build_object\\(\\s*'id'\\s*,[\\s\\S]*?'name'\\s*,[\\s\\S]*?\\)/i)?.[0];
  assert.ok(funds, "SQL fund DTO must be explicit");
  sameKeys(keysFromSqlObject(funds), ["id", "name"], "fund DTO must remain minimized");

  const beneficiary = sql.match(/jsonb_build_object\\(\\s*'position'\\s*,[\\s\\S]*?'age'\\s*,[\\s\\S]*?\\)/i)?.[0];
  assert.ok(beneficiary, "SQL beneficiary DTO must be explicit");
  sameKeys(keysFromSqlObject(beneficiary), ["position", "name", "relationship", "age"], "beneficiary DTO must remain minimized");
});

test("SQL, Edge and browser client agree on RPC envelope and route", async () => {
  const sql = await read("supabase/migrations/20261228120000_v10400_audited_application_review_rpc.sql");
  const edge = await read("supabase/functions/application-review-v10401/handler.mjs");
  const browser = await read("supabase/functions/_shared/application-review-client.mjs");
  assert.match(sql, /return\\s+jsonb_build_object\\('ok',\\s*true,\\s*'application',\\s*v_result\\)/i);
  assert.match(edge, /rpc\\("v10400_read_application_review"/);
  assert.match(edge, /p_purpose:\\s*"application_review"/);
  assert.match(browser, /functions\\/v1\\/application-review-v10401/);
  sameKeys(keysFromSet(browser, "ROOT_KEYS"), ["application"], "browser expects only the Edge application envelope");
});

test("review RPC keeps server-side authorization, locking and private audit boundary", async () => {
  const sql = await read("supabase/migrations/20261228120000_v10400_audited_application_review_rpc.sql");
  assert.match(sql, /auth\\.uid\\(\\)/);
  assert.match(sql, /for\\s+share/i);
  assert.match(sql, /private\\.v67_has_permission\\('applications\\.read'\\)/);
  assert.match(sql, /private\\.v10400_application_review_audit/);
  assert.match(sql, /outcome,\\s*reason_code/);
  assert.match(sql, /revoke\\s+all\\s+on\\s+function\\s+public\\.v10400_read_application_review/i);
  assert.match(sql, /grant\\s+execute\\s+on\\s+function\\s+public\\.v10400_read_application_review[\\s\\S]*?to\\s+authenticated/i);
});

test("review DTO never adds raw or high-risk fields to its output contract", async () => {
  const sql = await read("supabase/migrations/20261228120000_v10400_audited_application_review_rpc.sql");
  const edge = await read("supabase/functions/application-review-v10401/handler.mjs");
  const browser = await read("supabase/functions/_shared/application-review-client.mjs");
  const forbidden = ["idc", "applicant_data", "health", "card", "signature", "ocr", "beneficiaryId", "beneficiaryPhone"];
  const sqlDto = sql.match(/v_result\\s*:=\\s*jsonb_build_object\\(([\\s\\S]*?)\\n\\s*\\);/i)?.[1] || "";
  const allOutputKeys = keysFromSqlObject(sqlDto);
  for (const key of forbidden) {
    assert.equal(allOutputKeys.includes(key), false, `SQL output must not expose ${key}`);
    assert.equal(edge.includes(`"${key}"`), false, `Edge allowlist must not admit ${key}`);
    assert.equal(browser.includes(`"${key}"`), false, `Browser allowlist must not admit ${key}`);
  }
  assert.match(sqlDto, /'idLast4'/);
});
