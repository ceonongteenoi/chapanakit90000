import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = await readFile(new URL("../.github/workflows/v101-postgres-rls-runtime.yml", import.meta.url), "utf8");

test("disposable PostgreSQL RLS runtime matches Supabase Production major version 17", () => {
  assert.match(workflow, /image: postgres:17\b/);
  assert.match(workflow, /postgresql-contrib-17/);
  assert.doesNotMatch(workflow, /postgres:16\b|postgresql-contrib-16/);
});

test("runtime test remains isolated and does not use Production credentials", () => {
  assert.match(workflow, /POSTGRES_DB: app_test/);
  assert.match(workflow, /POSTGRES_PASSWORD: postgres/);
  assert.doesNotMatch(workflow, /SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY|DB_PASSWORD/);
});
