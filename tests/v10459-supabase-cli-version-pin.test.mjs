import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const pin = JSON.parse(readFileSync(
  new URL("./fixtures/v10459-supabase-cli-version-pin.json", import.meta.url),
  "utf8"
));

test("V104.59 records an exact stable Supabase CLI package pin", () => {
  assert.equal(pin.version, "V104.59");
  assert.equal(pin.supabase_cli_package, "supabase");
  assert.equal(pin.supabase_cli_version, "3.8.0");
  assert.equal(pin.release_channel, "stable_latest");
  assert.equal(pin.project_lockfile_required, true);
});

test("V104.59 keeps bootstrap and all hosted/Production actions disabled", () => {
  assert.equal(pin.local_stack_bootstrap_authorized, false);
  assert.equal(pin.migration_replay_authorized, false);
  assert.equal(pin.hosted_project_access, false);
  assert.equal(pin.production_access, false);
});

test("V104.59 retains official version and compatibility evidence", () => {
  assert.match(pin.evidence.npm_package, /^https:\/\/www\.npmjs\.com\//);
  assert.match(pin.evidence.supabase_cli_install_docs, /^https:\/\/supabase\.com\/docs\//);
  assert.match(pin.evidence.supabase_config_formats, /^https:\/\/supabase\.com\/docs\//);
  assert.equal(pin.minimum_node_version, "20");
});
