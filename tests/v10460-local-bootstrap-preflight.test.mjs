import test from "node:test";
import assert from "node:assert/strict";
import { evaluateLocalBootstrapPreflight } from "../supabase/functions/_shared/local-bootstrap-preflight.mjs";

const validInput = () => ({
  cliPackage: "supabase",
  cliVersion: "3.8.0",
  nodeMajor: 22,
  lockfilePresent: true,
  disposable: true,
  syntheticDataOnly: true,
  environment: {
    SUPABASE_URL: "http://127.0.0.1:54321",
    CI: "true",
  },
  environmentFiles: [],
  commands: [],
  networkIsolation: {
    enforcedByRunner: true,
    policy: "deny-all-egress",
    evidenceId: "runner-policy-attestation-test-001",
  },
});

test("V104.60 passes only a complete declarative isolated preflight", () => {
  const result = evaluateLocalBootstrapPreflight(validInput());
  assert.equal(result.passed, true);
  assert.deepEqual(result.failures, []);
  assert.equal(result.executionAuthorized, false);
});

test("V104.60 fails closed when external network isolation is absent", () => {
  const input = validInput();
  input.networkIsolation = {
    enforcedByRunner: false,
    policy: "deny-all-egress",
    evidenceId: "not-enforced",
  };
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("external_network_isolation_attestation_required"));
});

test("V104.60 rejects hosted Supabase URLs", () => {
  const input = validInput();
  input.environment.SUPABASE_URL = "https://example.supabase.co";
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("hosted_or_invalid_supabase_url_rejected"));
});

test("V104.60 rejects hosted credentials and environment secret files", () => {
  const input = validInput();
  input.environment.SUPABASE_ACCESS_TOKEN = "synthetic-placeholder";
  input.environmentFiles = [".env.local"];
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("forbidden_credential_present:SUPABASE_ACCESS_TOKEN"));
  assert.ok(result.failures.includes("environment_secret_file_detected"));
});

test("V104.61 detects credential aliases and case-insensitive secret env files", () => {
  const input = validInput();
  input.environment.SUPABASE_DB_URL = "postgres://synthetic.invalid/db";
  input.environment.DATABASE_URL = "postgres://synthetic.invalid/db";
  input.environment.POSTGRES_PASSWORD = "placeholder";
  input.environmentFiles = [".ENV.EXAMPLE", ".env.production"];
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("forbidden_credential_present:SUPABASE_DB_URL"));
  assert.ok(result.failures.includes("forbidden_credential_present:DATABASE_URL"));
  assert.ok(result.failures.includes("forbidden_credential_present:POSTGRES_PASSWORD"));
  assert.ok(result.failures.includes("environment_secret_file_detected"));
});

test("V104.61 ignores empty credential aliases but rejects populated Supabase secret variants", () => {
  const input = validInput();
  input.environment.SUPABASE_SECRET = "";
  input.environment.supabase_service_role_key = "placeholder";
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("forbidden_credential_present:supabase_service_role_key"));
  assert.equal(result.failures.some((failure) => failure.includes("SUPABASE_SECRET")), false);
});

test("V104.60 rejects wrong CLI pins, old Node, and non-synthetic runners", () => {
  const input = validInput();
  input.cliVersion = "3.9.0-beta.6";
  input.nodeMajor = 18;
  input.syntheticDataOnly = false;
  const result = evaluateLocalBootstrapPreflight(input);
  assert.equal(result.passed, false);
  assert.ok(result.failures.includes("exact_supabase_cli_pin_required"));
  assert.ok(result.failures.includes("node_20_or_newer_required"));
  assert.ok(result.failures.includes("synthetic_data_only_required"));
});

test("V104.60 prohibits every command during preflight, including remote operations", () => {
  for (const command of ["supabase link", "supabase db push --remote", "supabase start"]) {
    const input = validInput();
    input.commands = [command];
    const result = evaluateLocalBootstrapPreflight(input);
    assert.equal(result.passed, false, command);
    assert.ok(result.failures.includes("preflight_must_not_execute_commands"));
  }
});

test("V104.60 requires explicit inventories and remains execution-disabled", () => {
  const result = evaluateLocalBootstrapPreflight({});
  assert.equal(result.passed, false);
  assert.equal(result.executionAuthorized, false);
  assert.match(result.note, /no CLI, Docker, network, database, or migration operation/);
});
