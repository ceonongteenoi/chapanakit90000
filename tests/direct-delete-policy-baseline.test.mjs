import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const memberFundsMigration = read("../supabase/migrations/20261201023222_v70_enforce_fund_and_levy_write_permissions.sql");
const beneficiariesMigration = read("../supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql");
const donationsMigration = read("../supabase/migrations/20261201024835_v70_prepare_donations_and_adapter_schema.sql");
const syncSource = read("../supabase/functions/v70-sync/index.ts");

// This test deliberately records the known direct-table DELETE policy baseline.
// It is not a claim that these policies are safe; see docs/direct-delete-policy-audit.md.
assert.match(
  memberFundsMigration,
  /create policy v67_member_funds_delete[\s\S]*?for delete to authenticated[\s\S]*?private\.v67_profile_role\(\) = 'admin'[\s\S]*?private\.v67_profile_role\(\) = 'treasurer'[\s\S]*?private\.v67_has_permission\('funds\.update'\)[\s\S]*?f\.is_central = false[\s\S]*?\);/,
  "The member-fund DELETE policy baseline must remain explicitly scoped; review any policy change.",
);

assert.match(
  beneficiariesMigration,
  /create policy v67_member_beneficiaries_delete[\s\S]*?for delete to authenticated[\s\S]*?using \(private\.v67_profile_role\(\) = 'admin'\)/,
  "The beneficiary DELETE policy baseline must remain visible for security review.",
);

assert.match(
  donationsMigration,
  /create policy v70_donations_delete[\s\S]*?for delete to authenticated[\s\S]*?using \(private\.v67_profile_role\(\) = 'admin'\)/,
  "The donation DELETE policy baseline must remain visible for financial-integrity review.",
);

assert.doesNotMatch(
  syncSource,
  /deleteAllowed:\s*true/,
  "The Sync allowlist must not enable permanent deletion.",
);

console.log("Direct-table DELETE policy source baseline checks passed.");
