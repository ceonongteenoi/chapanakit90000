import assert from "node:assert/strict";
import fs from "node:fs";

const sql = fs.readFileSync(new URL("../docs/v99-document-authorization-inspection.sql", import.meta.url), "utf8");
const normalized = sql.toLowerCase();
assert.match(normalized, /from pg_policies/, "must inspect RLS policies");
assert.match(normalized, /from information_schema\.role_table_grants/, "must inspect table grants");
assert.match(normalized, /pg_class/, "must inspect RLS flags");
assert.match(normalized, /'v67_documents'/, "must inspect document metadata table");
assert.match(normalized, /'objects'/, "must inspect Storage objects policies");
assert.match(normalized, /p\.qual/, "must include USING expressions");
assert.match(normalized, /p\.with_check/, "must include WITH CHECK expressions");
assert.match(normalized, /catalog_only/, "must identify catalog-only output");
assert.doesNotMatch(normalized, /\b(insert|update|delete|truncate|alter|drop|create|grant|revoke)\s+/,
  "inspection query must not mutate schema, data, or privileges");
assert.doesNotMatch(normalized, /select\s+\*\s+from\s+(public\.)?(v67_members|v67_documents|storage\.objects)/,
  "must not scan document/member/object business rows");
console.log("V99 document authorization inspection SQL contract: PASS");
