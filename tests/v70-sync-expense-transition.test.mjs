import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateExpenseTransition,
  EXPENSE_STATES,
} from "../supabase/functions/v70-sync/expense-transition.mjs";

test("expense transition guard allows only the proposed forward transitions", () => {
  assert.deepEqual(evaluateExpenseTransition("pending", "approved"), {
    allowed: true,
    code: "TRANSITION_ALLOWED",
  });
  assert.deepEqual(evaluateExpenseTransition("pending", "rejected"), {
    allowed: true,
    code: "TRANSITION_ALLOWED",
  });
  assert.deepEqual(evaluateExpenseTransition("approved", "paid"), {
    allowed: true,
    code: "TRANSITION_ALLOWED",
  });
});

test("expense transition guard blocks bypasses and reopening terminal states", () => {
  for (const [current, requested] of [
    ["pending", "paid"],
    ["approved", "rejected"],
    ["paid", "pending"],
    ["paid", "approved"],
    ["rejected", "pending"],
    ["rejected", "approved"],
    ["voided", "pending"],
    ["voided", "paid"],
  ]) {
    assert.equal(
      evaluateExpenseTransition(current, requested).allowed,
      false,
      `${current} -> ${requested} must be blocked`,
    );
  }
});

test("expense transition guard rejects invalid and no-op states", () => {
  assert.deepEqual(evaluateExpenseTransition("unknown", "paid"), {
    allowed: false,
    code: "INVALID_CURRENT_STATE",
  });
  assert.deepEqual(evaluateExpenseTransition("pending", "unknown"), {
    allowed: false,
    code: "INVALID_REQUESTED_STATE",
  });
  for (const state of EXPENSE_STATES) {
    assert.deepEqual(evaluateExpenseTransition(state, state), {
      allowed: false,
      code: "NO_STATE_CHANGE",
    });
  }
});
