import test from "node:test";
import assert from "node:assert/strict";
import { checkSameFundDuplicate, checkFundAccess, planModelBSubmission } from "../src/v10073-transaction-policy.mjs";

const actor = {
  isActive: true,
  canCreateApplications: true,
  trustedTambonId: "TAMBON_A",
  fundGrants: ["CENTRAL"],
};
const fundsById = {
  LOCAL_A: { active: true, scope: "local", tambonId: "TAMBON_A" },
  LOCAL_B: { active: true, scope: "local", tambonId: "TAMBON_B" },
  CENTRAL: { active: true, scope: "central" },
  LAD_BUA_KHAO: { active: true, scope: "central" },
  BAN_LAO: { active: true, scope: "local", tambonId: "TAMBON_A" },
  NONG_BUA: { active: true, scope: "local", tambonId: "TAMBON_A" },
  PA_FAEK: { active: false, scope: "local", tambonId: "TAMBON_A" },
};

test("blocks same-fund submitted, under-review, and approved applications", () => {
  for (const status of ["submitted", "under_review", "approved"]) {
    assert.equal(checkSameFundDuplicate([status]).allowed, false);
  }
});

test("allows reapplication after draft, rejected, or cancelled", () => {
  for (const status of ["draft", "rejected", "cancelled"]) {
    assert.equal(checkSameFundDuplicate([status]).allowed, true);
  }
});

test("fails closed for missing, malformed, and unknown legacy statuses", () => {
  assert.equal(checkSameFundDuplicate([null]).allowed, false);
  assert.equal(checkSameFundDuplicate([{}]).allowed, false);
  assert.equal(checkSameFundDuplicate(["legacy_pending"]).allowed, false);
  assert.equal(checkSameFundDuplicate(null).allowed, false);
});

test("same identity in a different fund produces a warning but does not block", () => {
  const result = planModelBSubmission({
    fundIds: ["LOCAL_A"],
    actor,
    fundsById,
    crossFundMatches: ["LOCAL_B"],
    mode: "all_or_nothing",
  });
  assert.deepEqual(result.committedFundIds, ["LOCAL_A"]);
  assert.equal(result.warnings[0].type, "cross_fund_identity_match");
});

test("local fund requires trusted tambon match", () => {
  assert.equal(checkFundAccess("LOCAL_A", actor, fundsById.LOCAL_A).allowed, true);
  assert.equal(checkFundAccess("LOCAL_B", actor, fundsById.LOCAL_B).reason, "tambon_scope_mismatch");
});

test("CENTRAL requires explicit per-account grant", () => {
  assert.equal(checkFundAccess("CENTRAL", actor, fundsById.CENTRAL).allowed, true);
  assert.equal(checkFundAccess("CENTRAL", { ...actor, fundGrants: [] }, fundsById.CENTRAL).reason, "explicit_grant_required");
});

test("LAD_BUA_KHAO also requires an explicit grant", () => {
  assert.equal(checkFundAccess("LAD_BUA_KHAO", actor, fundsById.LAD_BUA_KHAO).reason, "explicit_grant_required");
});

test("BAN_LAO, NONG_BUA, and PA_FAEK are unavailable for new applications", () => {
  for (const id of ["BAN_LAO", "NONG_BUA", "PA_FAEK"]) {
    assert.equal(checkFundAccess(id, actor, fundsById[id]).allowed, false);
  }
});

test("inactive actors and actors without application permission are rejected", () => {
  assert.equal(checkFundAccess("LOCAL_A", { ...actor, isActive: false }, fundsById.LOCAL_A).reason, "actor_not_authorized");
  assert.equal(checkFundAccess("LOCAL_A", { ...actor, canCreateApplications: false }, fundsById.LOCAL_A).reason, "actor_not_authorized");
});

test("all-or-nothing rejects all children when any selected fund is ineligible", () => {
  const result = planModelBSubmission({
    fundIds: ["LOCAL_A", "LOCAL_B"],
    actor,
    fundsById,
    mode: "all_or_nothing",
  });
  assert.deepEqual(result.committedFundIds, []);
  assert.equal(result.rolledBack, true);
  assert.equal(result.rejected[0].reason, "tambon_scope_mismatch");
});

test("partial success keeps eligible children and reports blocked funds", () => {
  const result = planModelBSubmission({
    fundIds: ["LOCAL_A", "LOCAL_B"],
    actor,
    fundsById,
    mode: "partial_success",
  });
  assert.deepEqual(result.committedFundIds, ["LOCAL_A"]);
  assert.equal(result.rejected[0].fundId, "LOCAL_B");
});

test("all-or-nothing simulated database failure rolls back every child", () => {
  const result = planModelBSubmission({
    fundIds: ["LOCAL_A", "CENTRAL"],
    actor,
    fundsById,
    mode: "all_or_nothing",
    simulatedWriteFailures: ["CENTRAL"],
  });
  assert.deepEqual(result.committedFundIds, []);
  assert.equal(result.rolledBack, true);
});

test("partial success simulated database failure affects only the failed fund", () => {
  const result = planModelBSubmission({
    fundIds: ["LOCAL_A", "CENTRAL"],
    actor,
    fundsById,
    mode: "partial_success",
    simulatedWriteFailures: ["CENTRAL"],
  });
  assert.deepEqual(result.committedFundIds, ["LOCAL_A"]);
  assert.equal(result.rejected[0].reason, "simulated_database_failure");
});

test("duplicate fund IDs and empty selection are rejected", () => {
  const duplicate = planModelBSubmission({ fundIds: ["LOCAL_A", "LOCAL_A"], actor, fundsById, mode: "partial_success" });
  assert.equal(duplicate.rejected[0].reason, "duplicate_fund_selection");
  const empty = planModelBSubmission({ fundIds: [], actor, fundsById, mode: "partial_success" });
  assert.equal(empty.rejected[0].reason, "invalid_fund_selection");
});

test("mode must be explicitly selected; the simulator has no silent default", () => {
  assert.throws(() => planModelBSubmission({ fundIds: ["LOCAL_A"], actor, fundsById }), /mode must be explicitly selected/);
});
