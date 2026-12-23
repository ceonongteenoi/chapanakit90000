import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/application-document-upload/index.ts", import.meta.url),
  "utf8",
);

test("authenticates the caller and resolves an active v67 profile from the database", () => {
  assert.match(source, /Authorization/);
  assert.match(source, /admin\.auth\.getUser\(token\)/);
  assert.match(source, /from\("v67_profiles"\)/);
  assert.match(source, /profile\.is_active !== true/);
  assert.match(source, /profile\.user_id !== caller\.id/);
});

test("requires Admin or Registrar with both application-create and document-create capability", () => {
  assert.match(source, /\["admin", "registrar"\]\.includes\(profile\.app_role\)/);
  assert.match(source, /hasPermission\(profile, "applications\.create"\)/);
  assert.match(source, /hasPermission\(profile, "documents\.create"\)/);
  assert.match(source, /permission_overrides/);
});

test("resolves a persisted application and enforces Registrar tambon scope", () => {
  assert.match(source, /from\("v67_applications"\)/);
  assert.match(source, /\.eq\("id", applicationId\)/);
  assert.match(source, /ALLOWED_STATUSES\.has\(application\.status\)/);
  assert.match(source, /application\.tambon_id !== profile\.tambon_id/);
});

test("requires exact linked active application-eligible funds", () => {
  assert.match(source, /from\("v67_application_funds"\)/);
  assert.match(source, /from\("v67_funds"\)/);
  assert.match(source, /fund\.is_active !== true/);
  assert.match(source, /fund\.accepts_applications !== true/);
  assert.match(source, /fund\.tambon_id !== application\.tambon_id/);
});

test("sniffs actual bytes and rejects empty, unsupported, mismatched, or oversized files", () => {
  for (const signature of ["%PDF-", "0xff, 0xd8, 0xff", "0x89, 0x50, 0x4e, 0x47", "GIF87a", "WEBP", "ftyp"]) {
    assert.ok(source.includes(signature), \`missing file signature check: \${signature}\`);
  }
  assert.match(source, /file\.size <= 0/);
  assert.match(source, /file\.size > configuredLimit/);
  assert.match(source, /claimedMime !== mimeType/);
  assert.match(source, /APPLICATION_DOCUMENT_MAX_BYTES/);
});

test("generates the Storage path server-side and never accepts caller bucket or path", () => {
  assert.match(source, /const storagePath = \`applications\/\$\{applicationId\}\/\$\{documentType\}\/\$\{digest\}-\$\{fileName\}\`/);
  assert.doesNotMatch(source, /form\.get\(["'](?:storage_path|bucket|path)["']\)/);
  assert.match(source, /\.from\("docs"\)/);
  assert.match(source, /upsert: false/);
});

test("uses a content hash for idempotency and verifies the object still exists", () => {
  assert.match(source, /crypto\.subtle\.digest\("SHA-256"/);
  assert.match(source, /\.list\(prefix, \{ limit: 5, search: objectName \}\)/);
  assert.match(source, /idempotent: true/);
});

test("registers application-only metadata after upload and compensates on metadata failure", () => {
  const uploadAt = source.indexOf(".upload(storagePath");
  const insertAt = source.indexOf('.from("v67_documents")\n      .insert({');
  const cleanupAt = source.indexOf('.from("docs").remove([storagePath])');
  assert.ok(uploadAt >= 0 && insertAt > uploadAt);
  assert.ok(cleanupAt > insertAt);
  assert.match(source, /application_id: applicationId/);
  assert.match(source, /uploaded_by: caller\.id/);
  assert.doesNotMatch(source, /member_id:|claim_id:/);
});

test("keeps payment proofs and the legacy b/hash namespace outside this endpoint", () => {
  assert.doesNotMatch(source, /pProof|payment_proof|v67_payments|@@b:|b\//);
});

test("enforces the existing five-document UI limit but records that this count is not a transaction lock", () => {
  assert.match(source, /\.select\("id", \{ count: "exact", head: true \}\)/);
  assert.match(source, /\(count \|\| 0\) >= 5/);
});
