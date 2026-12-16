import assert from "node:assert/strict";
import test from "node:test";
import { classifyIdempotencyReplay } from "../supabase/functions/v70-sync/idempotency-contract.mjs";

const request = {
  userId: "user-1",
  operationKey: "request-key-0001",
  payloadHash: "a".repeat(64),
  entityType: "payment",
  operationType: "insert",
};

const existing = {
  user_id: request.userId,
  operation_key: request.operationKey,
  payload_hash: request.payloadHash,
  entity_type: request.entityType,
  operation_type: request.operationType,
  status: "completed",
  response: { id: "payment-1", receipt_no: "0001" },
  error_code: null,
  expires_at: "2000-01-01T00:00:00.000Z",
};

test("new key may be reserved", () => {
  assert.deepEqual(classifyIdempotencyReplay(null, request), {
    action: "reserve",
    code: "NEW_OPERATION",
  });
});

test("same actor, key, and payload replays the original response even after expires_at", () => {
  assert.deepEqual(classifyIdempotencyReplay(existing, request), {
    action: "replay",
    code: "ORIGINAL_RESULT",
    response: existing.response,
  });
});

test("same key with a different hash, entity, or operation conflicts", () => {
  assert.equal(
    classifyIdempotencyReplay(existing, { ...request, payloadHash: "b".repeat(64) }).code,
    "OPERATION_KEY_REUSED_WITH_DIFFERENT_PAYLOAD",
  );
  assert.equal(
    classifyIdempotencyReplay(existing, { ...request, entityType: "donation" }).action,
    "conflict",
  );
  assert.equal(
    classifyIdempotencyReplay(existing, { ...request, operationType: "update" }).action,
    "conflict",
  );
});

test("pending operation remains in progress and is not silently retried with a new key", () => {
  assert.deepEqual(classifyIdempotencyReplay({ ...existing, status: "pending" }, request), {
    action: "in_progress",
    code: "OPERATION_PENDING",
  });
});

test("failed operation is rejected with its stored failure code", () => {
  assert.deepEqual(
    classifyIdempotencyReplay({ ...existing, status: "failed", error_code: "RLS_DENIED" }, request),
    { action: "reject", code: "RLS_DENIED" },
  );
});

test("unknown status and mismatched ownership are rejected", () => {
  assert.equal(
    classifyIdempotencyReplay({ ...existing, user_id: "user-2" }, request).code,
    "IDEMPOTENCY_SCOPE_MISMATCH",
  );
  assert.equal(
    classifyIdempotencyReplay({ ...existing, status: "mystery" }, request).code,
    "UNKNOWN_OPERATION_STATE",
  );
});
