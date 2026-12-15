import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const baseline = JSON.parse(await readFile(new URL("./fixtures/v10090-storage-baseline.json", import.meta.url), "utf8"));

test("docs bucket baseline is private and role-scoped", () => {
  assert.equal(baseline.bucket.id, "docs");
  assert.equal(baseline.bucket.public, false);
  assert.deepEqual(baseline.policies.map(p => p.name).sort(), ["docs_delete","docs_insert","docs_read","docs_update"]);
  assert.deepEqual(baseline.policies.find(p => p.command === "DELETE").allowed_app_roles, ["admin"]);
  assert.deepEqual(baseline.policies.find(p => p.command === "INSERT").allowed_app_roles, ["admin","treasurer","registrar"]);
  assert.deepEqual(baseline.policies.find(p => p.command === "SELECT").allowed_app_roles, ["admin","treasurer","registrar","auditor"]);
  assert.deepEqual(baseline.policies.find(p => p.command === "UPDATE").allowed_app_roles, ["admin","treasurer","registrar"]);
});

test("upload upsert remains supported by INSERT, SELECT, and UPDATE policy set", () => {
  for (const command of ["INSERT","SELECT","UPDATE"]) {
    assert.ok(baseline.policies.some(p => p.command === command), command + " policy required for x-upsert");
  }
  assert.match(html, /'x-upsert':'true'/);
});

test("Storage upload allows only JPEG, PNG, WebP, and PDF", () => {
  for (const mime of ["image/jpeg","image/png","image/webp","application/pdf"]) assert.ok(html.includes("'" + mime + "'"));
  assert.match(html, /if\(!SB_STORAGE_ALLOWED_MIME\.has\(mime\)\)/);
  assert.match(html, /accept="image\/jpeg,image\/png,image\/webp,application\/pdf"/);
  assert.doesNotMatch(html, /accept="image\/\*"/);
});

test("Storage upload rejects empty and over-10-MB payloads before network request", () => {
  assert.match(html, /SB_STORAGE_MAX_BYTES=10\*1024\*1024/);
  assert.match(html, /if\(bin\.byteLength>SB_STORAGE_MAX_BYTES\)/);
  assert.match(html, /if\(!bin\.byteLength\)/);
  const guard = html.indexOf("if(!SB_STORAGE_ALLOWED_MIME.has(mime))");
  const upload = html.indexOf("fetch(c.url+'\/storage\/v1\/object\/docs\/", guard);
  assert.ok(guard >= 0 && upload > guard, "validation must precede upload fetch");
});

test("payment proof input rejects unsupported image types and oversized images", () => {
  assert.match(html, /\['image\/jpeg','image\/png','image\/webp'\]\.includes\(f\.type\)/);
  assert.match(html, /if\(f\.size>10\*1024\*1024\)/);
});

test("audit snapshot does not contain object paths or member/payment values", () => {
  assert.equal(baseline.evidence_scope, "metadata-only; no object paths, file contents, member records, or payment records");
  assert.equal(baseline.app_role_function.security_definer, false);
  assert.equal(baseline.app_role_function.search_path, "");
  assert.equal(baseline.private_current_app_role.security_definer, true);
  assert.equal(baseline.private_current_app_role.search_path, "");
  assert.equal(baseline.private_current_app_role.requires_auth_uid, true);
  assert.equal(baseline.private_current_app_role.checks_app_active, true);
  assert.equal(baseline.private_current_app_role.anon_schema_usage, false);
  assert.equal(baseline.private_current_app_role.authenticated_schema_usage, true);
});
