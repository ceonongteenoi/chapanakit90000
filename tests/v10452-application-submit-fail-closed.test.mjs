import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const edge = readFileSync(new URL("../supabase/functions/application-submit/index.ts", import.meta.url), "utf8");
const legacyMigration = readFileSync(new URL("../supabase/migrations/20261224120000_v10369_application_submit_api.sql", import.meta.url), "utf8");

test("V104.52 returns 503 for every POST before parsing or processing applicant data", () => {
  assert.match(edge, /req\.method !== "POST"/);
  assert.match(edge, /secure_submission_unavailable/);
  assert.match(edge, /return reply\(503,/);
  assert.doesNotMatch(edge, /await req\.text\(|JSON\.parse|applicant_data/);
});

test("V104.52 removes the legacy RPC and Supabase client from the Edge Function", () => {
  assert.doesNotMatch(edge, /createClient|auth\.getUser|\.rpc\(/);
  assert.doesNotMatch(edge, /SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/);
  assert.match(legacyMigration, /create or replace function public\.v67_submit_application_by_legacy_keys/);
  assert.match(edge, /must not accept or process submissions/);
});

test("V104.52 preserves safe preflight, method handling, and no-store response", () => {
  assert.match(edge, /status: 204/);
  assert.match(edge, /reply\\(405,/);
  assert.match(edge, /"Cache-Control": "no-store"/);
});
