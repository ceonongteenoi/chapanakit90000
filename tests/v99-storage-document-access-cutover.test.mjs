import assert from "node:assert/strict";
import fs from "node:fs";

const access = fs.readFileSync(new URL("../supabase/functions/v67-document-access/index.ts", import.meta.url), "utf8");
const legacy = fs.readFileSync(new URL("../supabase/functions/v67-document-legacy-access/index.ts", import.meta.url), "utf8");
const plan = fs.readFileSync(new URL("../docs/v99-storage-document-access-cutover-plan.md", import.meta.url), "utf8");

// The body-size guard must accept ordinary decimal Content-Length values.
assert.match(access, /!\/^\\d\+\$\//);
assert.doesNotMatch(access, /!\/^\\\\d\+\$\//);

// Both handlers authenticate the caller and authorize the document row with the caller JWT.
for (const [name, source] of [["direct", access], ["legacy", legacy]]) {
  assert.match(source, /auth\.getUser\(/, name + ": caller JWT must be validated");
  assert.match(source, /from\("v67_documents"\)/, name + ": document row must be read");
  assert.match(source, /storage_bucket !== "docs"/, name + ": bucket must be constrained");
  assert.match(source, /safeStoragePath\(document\.storage_path\)/, name + ": DB path must be validated");
  assert.match(source, /createSignedUrl\(document\.storage_path, 120\)/, name + ": sign only the authorized row path");
  assert.doesNotMatch(source, /body\.storage_path/, name + ": never accept caller-supplied storage path");
  assert.match(source, /SUPABASE_SERVICE_ROLE_KEY/, name + ": privileged key must remain server-side");
}
assert.match(access, /global: \{ headers: \{ Authorization: "Bearer " \+ token \} \}/);
assert.match(legacy, /global: \{ headers: \{ Authorization: "Bearer " \+ accessToken \} \}/);
assert.match(legacy, /token_sha256/);
assert.match(legacy, /The mapping table never grants access/);

for (const phrase of [
  "PREVIEW ONLY",
  "does not mean they are deployed",
  "must not be removed or narrowed yet",
  "caller JWT",
  "signed URL",
  "Staging",
  "explicit approval",
  "No database rows or files are modified",
]) assert.ok(plan.includes(phrase), "missing cutover-plan safeguard: " + phrase);

console.log("V99 Storage document-access cutover contract: PASS");
