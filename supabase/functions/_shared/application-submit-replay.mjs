/**
 * V103.75 isolated replay/idempotency helper.
 *
 * Call only after JWT identity and the signed envelope have been independently
 * verified. This module computes a payload fingerprint and classifies a prior
 * committed result; it does not reserve rows or authorize an application write.
 *
 * Production must reserve request_id, insert the application, and mark the
 * replay row completed in ONE database transaction.
 */
import {
  canonicalizeSubmissionJson,
  validateSubmissionEnvelopePayload,
} from "./application-submit-envelope.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const HEX_64_RE = /^[a-f0-9]{64}$/;

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function constantTimeHexEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" ||
      !HEX_64_RE.test(left) || !HEX_64_RE.test(right)) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function replayError(code) {
  const error = new Error(code);
  error.code = code;
  return error;
}

/**
 * Fingerprint canonical envelope bytes after the caller has verified its HMAC
 * and Supabase JWT. No applicant PII or full payload is returned or persisted.
 */
export async function fingerprintVerifiedEnvelope(
  canonicalPayload,
  signatureHex,
  nowSeconds = Math.floor(Date.now() / 1000),
) {
  if (typeof canonicalPayload !== "string" || !HEX_64_RE.test(signatureHex || "")) {
    throw replayError("INVALID_VERIFIED_ENVELOPE");
  }

  let payload;
  try {
    payload = JSON.parse(canonicalPayload);
    if (!isPlainObject(payload) || canonicalizeSubmissionJson(payload) !== canonicalPayload) {
      throw new Error("noncanonical");
    }
    validateSubmissionEnvelopePayload(payload, nowSeconds);
  } catch {
    throw replayError("INVALID_VERIFIED_ENVELOPE");
  }

  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalPayload));
  const payloadSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");

  return {
    requestId: payload.requestId.toLowerCase(),
    actorId: payload.actorId.toLowerCase(),
    payloadSha256,
  };
}

/** Create a minimal reservation row. Never include applicant data or PII here. */
export function createReplayReservation(fingerprint) {
  if (!isPlainObject(fingerprint) ||
      !UUID_RE.test(fingerprint.requestId || "") ||
      !UUID_RE.test(fingerprint.actorId || "") ||
      !HEX_64_RE.test(fingerprint.payloadSha256 || "")) {
    throw replayError("INVALID_REPLAY_FINGERPRINT");
  }
  return {
    requestId: fingerprint.requestId.toLowerCase(),
    actorId: fingerprint.actorId.toLowerCase(),
    payloadSha256: fingerprint.payloadSha256,
    status: "reserved",
    applicationId: null,
  };
}

/**
 * Classify an existing row selected after a unique-key conflict.
 * Exact completed retries return the original result. Actor/payload mismatch
 * and any durable incomplete row fail closed without revealing which differed.
 */
export function classifyReplay(existing, incoming) {
  if (existing == null) return { decision: "reserve" };
  if (!isPlainObject(existing) || !isPlainObject(incoming)) {
    throw replayError("REPLAY_CONFLICT");
  }

  const sameRequest = UUID_RE.test(existing.requestId || "") &&
    UUID_RE.test(incoming.requestId || "") &&
    existing.requestId.toLowerCase() === incoming.requestId.toLowerCase();
  const sameActor = UUID_RE.test(existing.actorId || "") &&
    UUID_RE.test(incoming.actorId || "") &&
    existing.actorId.toLowerCase() === incoming.actorId.toLowerCase();
  const samePayload = constantTimeHexEqual(existing.payloadSha256, incoming.payloadSha256);

  if (!sameRequest || !sameActor || !samePayload) {
    throw replayError("REPLAY_CONFLICT");
  }

  if (existing.status === "completed" && UUID_RE.test(existing.applicationId || "")) {
    return { decision: "return_existing", applicationId: existing.applicationId.toLowerCase() };
  }

  // A committed "reserved" row violates the single-transaction invariant.
  throw replayError("REPLAY_INCOMPLETE");
}

/** Transition only an in-transaction reservation to a completed result. */
export function completeReplayReservation(reservation, fingerprint, applicationId) {
  if (!isPlainObject(reservation) || !isPlainObject(fingerprint) ||
      reservation.status !== "reserved" || reservation.applicationId !== null ||
      !UUID_RE.test(applicationId || "")) {
    throw replayError("INVALID_REPLAY_COMPLETION");
  }
  const sameIdentity = reservation.requestId === fingerprint.requestId &&
    reservation.actorId === fingerprint.actorId &&
    constantTimeHexEqual(reservation.payloadSha256, fingerprint.payloadSha256);
  if (!sameIdentity) throw replayError("INVALID_REPLAY_COMPLETION");
  return { ...reservation, status: "completed", applicationId: applicationId.toLowerCase() };
}
