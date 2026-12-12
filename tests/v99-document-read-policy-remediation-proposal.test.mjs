import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../docs/v99-document-read-policy-remediation-proposal.sql", import.meta.url), "utf8");
const required = [
  "NOT APPROVED / DO NOT RUN",
  "private.v67_has_permission('documents.read')",
  "permission_overrides",
  "private.v67_profile_role() IN ('admin', 'executive', 'auditor')",
  "private.v67_profile_role() = 'member'",
  "private.v67_profile_member() IS NOT NULL",
  "private.v67_profile_role() IN ('registrar', 'treasurer', 'collector')",
  "private.v67_profile_tambon()",
  "public.v67_members",
  "public.v67_applications",
  "public.v67_claims",
  "explicit documents.read=false",
  "Storage object policies are deliberately",
  "isolated Staging only",
  "No statements in this file have been applied",
];
for (const phrase of required) assert.ok(sql.includes(phrase), `missing policy proposal requirement: ${phrase}`);
assert.match(sql, /DROP POLICY IF EXISTS v67_documents_read/i);
assert.match(sql, /CREATE POLICY v67_documents_read/i);
assert.match(sql, /FOR SELECT\s+TO authenticated/i);
assert.match(sql, /same-tambon parent linkage scope/i);
assert.match(sql, /fail closed/i);
console.log("V99 document read policy remediation proposal contract: PASS");
