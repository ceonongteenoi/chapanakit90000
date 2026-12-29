import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("audited application page is a read-only UI and uses DOM text nodes", async () => {
  const source = await readFile(new URL("../supabase/functions/_shared/audited-applications-page.mjs", import.meta.url), "utf8");
  assert.match(source, /integration\.list\(/);
  assert.match(source, /integration\.review\(/);
  assert.match(source, /textContent/);\n  assert.match(source, /const a = record, p = a\\.applicant;/);
  assert.doesNotMatch(source, /innerHTML|localStorage|sessionStorage|applicant_data|\/rest\/v1\/kv|service_role|sb_secret_/);
  assert.doesNotMatch(source, /async\s+(?:approve|update|delete|submit|write|export|print)\s*\(/i);
  assert.match(source, /ACCESS_DENIED/);
  assert.match(source, /root\.isConnected/);
});

test("index application route mounts audited page and no longer renders legacy queue/archive UI", async () => {
  const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const route = source.match(/V\.applications=function\(\)\{[\s\S]*?\n\};/);
  assert.ok(route, "application route exists");
  assert.match(route[0], /auditedApplicationsRoot/);
  assert.doesNotMatch(route[0], /apBody\(\)|queueView\(\)|archiveView\(\)|appsExport/);
  assert.match(source, /mountAuditedApplicationsPage/);
  assert.match(source, /createSupabaseApplicationReadIntegration/);
  assert.match(source, /getAccessToken:\s*async\s*\(\)\s*=>\s*\{\s*await sbAuth\(\);\s*return SB\.cfg\.sess\.at;/);
});

test("legacy application drawer action routes to audited review instead of raw local drawer", async () => {
  const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
  assert.match(source, /A\.appView=d=>\{[\s\S]*?window\.__auditedApplicationOpenId/);
  assert.match(source, /A\.appTab=d=>\{if\(APP_IS_PRODUCTION\)return;/);
});
