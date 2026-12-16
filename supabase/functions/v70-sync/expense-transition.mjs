/**
 * Proposed expense-state guard for v70-sync remediation.
 *
 * This is deliberately pure and NOT wired to the Production Edge Function.
 * It encodes only the proposed state graph; authorization, approval permissions,
 * separation of duties, audit attribution, and transactionality must be enforced
 * by the eventual database transaction after policy mapping.
 */
const EXPENSE_TRANSITIONS = Object.freeze({
  pending: Object.freeze(["approved", "rejected"]),
  approved: Object.freeze(["paid"]),
  paid: Object.freeze([]),
  rejected: Object.freeze([]),
  voided: Object.freeze([]),
});

const EXPENSE_STATES = Object.freeze(Object.keys(EXPENSE_TRANSITIONS));

export function evaluateExpenseTransition(current, requested) {
  if (!EXPENSE_STATES.includes(current)) {
    return { allowed: false, code: "INVALID_CURRENT_STATE" };
  }
  if (!EXPENSE_STATES.includes(requested)) {
    return { allowed: false, code: "INVALID_REQUESTED_STATE" };
  }
  if (current === requested) {
    return { allowed: false, code: "NO_STATE_CHANGE" };
  }
  if (!EXPENSE_TRANSITIONS[current].includes(requested)) {
    return { allowed: false, code: "TRANSITION_NOT_ALLOWED" };
  }
  return { allowed: true, code: "TRANSITION_ALLOWED" };
}

export { EXPENSE_STATES, EXPENSE_TRANSITIONS };
