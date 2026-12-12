import assert from "node:assert/strict";
import fs from "node:fs";

const report = fs.readFileSync(new URL("../docs/v99-live-document-authorization-review.md", import.meta.url), "utf8");
const required = [
  "RLS is enabled on both",
  "documents.read=false",
  "docs_read",
  "same-tambon",
  "app_role()",
  "No document UPDATE policy",
  "Recommended staged remediation design — not applied",
  "auth_leaked_password_protection",
  "No RLS or Storage policy was changed",
  "runtime authorization",
];
for (const phrase of required) assert.ok(report.includes(phrase), `missing review item: ${phrase}`);
assert.match(report, /read-only catalog query/i);
assert.match(report, /No business rows, object names, document paths, tokens, or member data were read/i);
console.log("V99 live document authorization review contract: PASS");
