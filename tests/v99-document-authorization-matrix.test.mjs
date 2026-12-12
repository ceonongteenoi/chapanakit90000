import assert from "node:assert/strict";
import fs from "node:fs";

const doc = fs.readFileSync(new URL("../docs/v99-document-authorization-matrix.md", import.meta.url), "utf8");
const roles = ["admin", "executive", "treasurer", "registrar", "collector", "auditor", "member"];
const sections = [
  "## Role and scope matrix",
  "## Mandatory negative and boundary cases",
  "## Current known deviations to resolve before Staging sign-off",
  "## Staging execution record",
];
for (const role of roles) assert.ok(doc.includes(`| ${role} |`), `matrix must include role: ${role}`);
for (const section of sections) assert.ok(doc.includes(section), `missing section: ${section}`);

const requiredCases = [
  "Inactive profile", "documents.read=false", "documents.read=true",
  "Same-tambon vs other-tambon", "Member ownership", "Parent linkage",
  "Missing document row and RLS-hidden document", "Wrong bucket",
  "Missing legacy mapping", "Signed URL", "Upload vs download", "Audit",
];
for (const item of requiredCases) assert.ok(doc.includes(item), `missing required test case: ${item}`);

assert.match(doc, /test specification only/i, "must not present this as proof that Production RLS passes");
assert.match(doc, /synthetic users, synthetic records, and synthetic Storage objects/i);
assert.match(doc, /do not deploy/i);
console.log("V99 document authorization matrix contract: PASS");
