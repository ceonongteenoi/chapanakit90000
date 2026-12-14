/**
 * Confirmed business rule for duplicate application checks.
 * A status is active for same-fund duplicate blocking only when it appears here.
 */
export const ACTIVE_APPLICATION_STATUSES = Object.freeze([
  "submitted",
  "under_review",
  "approved",
]);

const REAPPLY_ALLOWED_STATUSES = new Set(["draft", "rejected", "cancelled"]);

export function canApplyAgainForSameFund(status) {
  if (typeof status !== "string") return false;
  return REAPPLY_ALLOWED_STATUSES.has(status);
}
