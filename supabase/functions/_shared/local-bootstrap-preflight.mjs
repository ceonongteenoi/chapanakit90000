import { assertLocalSupabaseUrl } from "./local-supabase-url-guard.mjs";

const FORBIDDEN_ENV_KEY_PATTERNS = [
  /^SUPABASE_.*(?:ACCESS_TOKEN|SERVICE_ROLE(?:_KEY)?|SECRET(?:_KEY)?|DB_PASSWORD|DB_URL|PROJECT_REF|PROJECT_ID|ANON_KEY)$/i,
  /^(?:DATABASE_URL|DB_PASSWORD|POSTGRES_PASSWORD|PGPASSWORD)$/i,
];

const REMOTE_COMMAND_TOKENS = new Set([
  "link",
  "--remote",
  "--project-ref",
  "--db-url",
  "db",
  "functions",
  "secrets",
  "config",
  "deploy",
  "push",
]);

/**
 * Evaluate a declarative preflight contract only.
 * This function never reads process.env, the filesystem, or the network and
 * never starts a CLI, container, database, or local Supabase service.
 *
 * The network-isolation record is an external runner attestation contract,
 * not proof that this module itself can enforce network isolation.
 */
export function evaluateLocalBootstrapPreflight(input = {}) {
  const failures = [];

  if (input.cliPackage !== "supabase" || input.cliVersion !== "3.8.0") {
    failures.push("exact_supabase_cli_pin_required");
  }
  if (!Number.isInteger(input.nodeMajor) || input.nodeMajor < 20) {
    failures.push("node_20_or_newer_required");
  }
  if (input.lockfilePresent !== true) failures.push("project_lockfile_required");
  if (input.disposable !== true) failures.push("disposable_runner_required");
  if (input.syntheticDataOnly !== true) failures.push("synthetic_data_only_required");

  const env = input.environment;
  if (!env || typeof env !== "object" || Array.isArray(env)) {
    failures.push("explicit_environment_snapshot_required");
  } else {
    if (typeof env.SUPABASE_URL !== "string") {
      failures.push("local_supabase_url_required");
    } else {
      try {
        assertLocalSupabaseUrl(env.SUPABASE_URL);
      } catch {
        failures.push("hosted_or_invalid_supabase_url_rejected");
      }
    }
    for (const [key, value] of Object.entries(env)) {
      if (
        FORBIDDEN_ENV_KEY_PATTERNS.some((pattern) => pattern.test(key)) &&
        value !== undefined &&
        value !== ""
      ) {
        failures.push(`forbidden_credential_present:${key}`);
      }
    }
  }

  const files = Array.isArray(input.environmentFiles) ? input.environmentFiles : null;
  if (!files) {
    failures.push("environment_file_inventory_required");
  } else if (files.some((file) => typeof file === "string" && /^\.env(?:\.|$)/i.test(file) && file.toLowerCase() !== ".env.example")) {
    failures.push("environment_secret_file_detected");
  }

  const commands = Array.isArray(input.commands) ? input.commands : null;
  if (!commands) {
    failures.push("command_inventory_required");
  } else {
    for (const command of commands) {
      if (typeof command !== "string") {
        failures.push("invalid_command_entry");
        continue;
      }
      const tokens = command.trim().split(/\s+/);
      if (tokens.some((token) => REMOTE_COMMAND_TOKENS.has(token))) {
        failures.push("remote_or_mutating_supabase_command_prohibited");
      }
      if (tokens.some((token) => token === "start" || token === "init" || token === "migration")) {
        failures.push("bootstrap_and_migration_execution_prohibited");
      }
    }
    if (commands.length !== 0) failures.push("preflight_must_not_execute_commands");
  }

  const isolation = input.networkIsolation;
  if (
    !isolation ||
    isolation.enforcedByRunner !== true ||
    isolation.policy !== "deny-all-egress" ||
    typeof isolation.evidenceId !== "string" ||
    isolation.evidenceId.trim() === ""
  ) {
    failures.push("external_network_isolation_attestation_required");
  }

  return Object.freeze({
    version: "V104.60",
    passed: failures.length === 0,
    failures: Object.freeze(failures),
    executionAuthorized: false,
    note: "Preflight evaluation only; no CLI, Docker, network, database, or migration operation is performed.",
  });
}
