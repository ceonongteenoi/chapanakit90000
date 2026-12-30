import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const policy = JSON.parse(readFileSync(
  new URL("./fixtures/v10458-network-isolation-policy.json", import.meta.url),
  "utf8"
));

test("V104.58 keeps local Supabase bootstrap disabled until isolation evidence exists", () => {
  assert.equal(policy.version, "V104.58");
  assert.equal(policy.status, "blocked_specification_only");
  assert.equal(policy.runner_enabled, false);
  assert.equal(policy.local_supabase_bootstrap_authorized, false);
  assert.equal(policy.hosted_project_access, false);
  assert.equal(policy.production_access, false);
  assert.equal(policy.migration_replay_authorized, false);
});

test("V104.58 requires machine-enforced network isolation and loopback verification", () => {
  assert.equal(policy.outbound_network, "deny");
  assert.equal(policy.loopback_service_access, "allow_only_after_isolated_network_is_proven");
  assert.equal(policy.endpoint_guard, "V104.57");
  assert.ok(policy.required_evidence.includes("machine_enforced_outbound_network_denial"));
  assert.ok(policy.required_evidence.includes("loopback_endpoint_resolution_and_connection_verification"));
});

test("V104.58 forbids hosted credentials and requires disposable synthetic data", () => {
  assert.equal(policy.credential_policy, "ephemeral_local_only_no_hosted_credentials");
  assert.equal(policy.secret_storage, "runtime_generated_never_committed_or_logged");
  assert.equal(policy.data_policy, "synthetic_only");
  assert.equal(policy.cleanup_required, true);
  assert.equal(policy.platform_version_pin, null);
});
