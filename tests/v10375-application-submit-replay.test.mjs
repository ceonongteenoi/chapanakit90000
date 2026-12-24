import test from "node:test";
import assert from "node:assert/strict";
import {
  fingerprintVerifiedEnvelope,
  createReplayReservation,
  classifyReplay,
  completeReplayReservation,
} from "../supabase/functions/_shared/application-submit-replay.mjs";

const now = 1_800_000_000;
const actorId = "11111111-1111-4111-8111-111111111111";
const requestId = "22222222-2222-4222-8222-222222222222";
const applicationId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const b64 = byte => Buffer.alloc(32, byte).toString("base64");

function makeEnvelope(overrides = {}) {
  const payload = {
    protocol: "chapanakit.application-submit.v1",
    signingKeyVersion: "sign-v1",
    actorId,
    requestId,
    issuedAt: now - 5,
    expiresAt: now + 120,
    tambonId: "33333333-3333-4333-8333-333333333333",
    fundIds: ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],
    applicantData: { first: "Synthetic", consent: true, readAck: true },
    applicantPii: {
      ciphertextBase64: "AAECAwQFBgcICQoLDA0ODw==",
      nonceBase64: "AAECAwQFBgcICQoL",
      encryptionKeyVersion: "enc-v1",
      last4: "1568",
    },
    lookupTokens: [{ keyVersion: "lookup-v1", tokenHex: "c".repeat(64) }],
    ...overrides,
  };
  const canonical = JSON.stringify(payload, Object.keys(payload).sort());
  // Use a stable recursive canonical representation for nested values too.
  const sort = value => Array.isArray(value) ? value.map(sort) :
    value && typeof value === "object" ? Object.fromEntries(Object.keys(value).sort().map(k => [k, sort(value[k])])) : value;
  return JSON.stringify(sort(payload));
}

async function fingerprint(overrides = {}) {
  return fingerprintVerifiedEnvelope(makeEnvelope(overrides), "d".repeat(64), now);
}

test("fingerprints only canonical verified-envelope identity and payload digest", async () => {
  const value = await fingerprint();
  assert.deepEqual(
    { requestId: value.requestId, actorId: value.actorId },
    { requestId, actorId },
  );
  assert.match(value.payloadSha256, /^[a-f0-9]{64}$/);
  assert.equal(Object.hasOwn(value, "applicantData"), false);
  assert.equal(Object.hasOwn(value, "nationalId"), false);
});

test("same actor, request and payload returns the original completed application", async () => {
  const fp = await fingerprint();
  const reservation = createReplayReservation(fp);
  const completed = completeReplayReservation(reservation, fp, applicationId);
  assert.deepEqual(classifyReplay(completed, fp), {
    decision: "return_existing",
    applicationId,
  });
});

test("first submission is classified for atomic reservation", async () => {
  const fp = await fingerprint();
  assert.deepEqual(classifyReplay(null, fp), { decision: "reserve" });
  assert.deepEqual(createReplayReservation(fp), {
    requestId, actorId, payloadSha256: fp.payloadSha256,
    status: "reserved", applicationId: null,
  });
});

test("same request ID with a changed signed payload is rejected", async () => {
  const fp = await fingerprint();
  const changed = await fingerprint({ applicantData: { first: "Changed", consent: true, readAck: true } });
  const completed = completeReplayReservation(createReplayReservation(fp), fp, applicationId);
  assert.throws(() => classifyReplay(completed, changed), error => error.code === "REPLAY_CONFLICT");
});

test("same request ID cannot be replayed by another actor", async () => {
  const fp = await fingerprint();
  const otherActor = await fingerprint({ actorId: "44444444-4444-4444-8444-444444444444" });
  const completed = completeReplayReservation(createReplayReservation(fp), fp, applicationId);
  assert.throws(() => classifyReplay(completed, otherActor), error => error.code === "REPLAY_CONFLICT");
});

test("durably visible reserved rows fail closed as an invariant violation", async () => {
  const fp = await fingerprint();
  const reserved = createReplayReservation(fp);
  assert.throws(() => classifyReplay(reserved, fp), error => error.code === "REPLAY_INCOMPLETE");
});

test("malformed, noncanonical, expired or invalid envelopes are rejected", async () => {
  assert.rejects(
    fingerprintVerifiedEnvelope("{ \"x\": 1 }", "d".repeat(64), now),
    error => error.code === "INVALID_VERIFIED_ENVELOPE",
  );
  const expired = makeEnvelope({ expiresAt: now - 1 });
  await assert.rejects(
    fingerprintVerifiedEnvelope(expired, "d".repeat(64), now),
    error => error.code === "INVALID_VERIFIED_ENVELOPE",
  );
  assert.throws(() => createReplayReservation({ requestId, actorId, payloadSha256: "bad" }),
    error => error.code === "INVALID_REPLAY_FINGERPRINT");
});

test("completion rejects invalid application IDs and non-reservation state", async () => {
  const fp = await fingerprint();
  const reservation = createReplayReservation(fp);
  assert.throws(() => completeReplayReservation(reservation, fp, "not-a-uuid"),
    error => error.code === "INVALID_REPLAY_COMPLETION");
  assert.throws(() => completeReplayReservation({ ...reservation, status: "completed" }, fp, applicationId),
    error => error.code === "INVALID_REPLAY_COMPLETION");
});
