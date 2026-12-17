/**
 * Idempotency replay contract for v70-sync.
 *
 * This is a pure decision helper for tests/design validation only. It does not
 * reserve keys, open transactions, or write to Supabase. The database UNIQUE
 * (user_id, operation_key) constraint remains the authority.
 *
 * Expiry is deliberately not used to permit key reuse: the current Production
 * ledger keeps a permanent unique key unless a row is physically deleted.
 */
export function classifyIdempotencyReplay(existing, request) {
  if (!existing) {
    return { action: "reserve", code: "NEW_OPERATION" };
  }

  if (existing.user_id !== request.userId || existing.operation_key !== request.operationKey) {
    return { action: "conflict", code: "IDEMPOTENCY_SCOPE_MISMATCH" };
  }

  const sameRequest =
    existing.payload_hash === request.payloadHash &&
    existing.entity_type === request.entityType &&
    existing.operation_type === request.operationType;

  if (!sameRequest) {
    return { action: "conflict", code: "OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD" };
  }

  if (existing.status === "completed") {
    return {
      action: "replay",
      code: "ORIGINAL_RESULT",
      response: existing.response ?? null,
    };
  }

  if (existing.status === "failed") {
    return {
      action: "reject",
      code: existing.error_code || "PREVIOUS_FAILURE",
    };
  }

  if (existing.status === "pending") {
    return { action: "in_progress", code: "OPERATION_PENDING" };
  }

  return { action: "reject", code: "UNKNOWN_OPERATION_STATE" };
}
