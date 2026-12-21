import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const report = readFileSync(new URL("../docs/V10322-production-edge-function-drift-audit.md", import.meta.url), "utf8");

test("report records all five live Edge Functions and the missing deployed application-read endpoint", () => {
  for (const name of ["admin-users", "staff-admin", "v67-user-admin", "v70-sync", "member-portal"]) assert.ok(report.includes(name));
  assert.match(report, /admin-users.*\| 5 \| false/);
  assert.match(report, /member-portal.*\| 8 \| false/);
  assert.match(report, /no active deployed.*application-read/i);
});

test("report captures split Admin authority and aggregate-only current state", () => {
  assert.match(report, /v67-user-admin/);
  assert.match(report, /app_metadata\.app_role/);
  assert.match(report, /latent privilege-escalation path/i);
  assert.match(report, /0 active non-Admin profiles whose Auth metadata still says active Admin/);
});

test("report keeps member portal staged rollout separate from deployed v8", () => {
  assert.match(report, /Production.*member-portal.*v8/);
  assert.match(report, /national ID \+ a staff-issued 6-digit PIN/);
  assert.match(report, /source-only-migrations/);
  assert.match(report, /do not assume the new source-only RPCs exist in Production/i);
});

test("report documents the SECURITY DEFINER advisor warning without blindly revoking access", () => {
  assert.match(report, /authenticated-only public RPC/i);
  assert.match(report, /Do not blindly revoke authenticated EXECUTE/i);
  assert.match(report, /empty.*search_path/);
});

test("report states no Production mutations or release actions occurred", () => {
  assert.match(report, /No Production code\/configuration was changed/i);
  assert.match(report, /No PR, Vercel Preview, Merge, or Deploy occurred/i);
});
