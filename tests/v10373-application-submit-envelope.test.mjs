import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalizeSubmissionJson,
  signSubmissionEnvelope,
  validateSubmissionEnvelopePayload,
  verifySubmissionEnvelopeSignature,
} from "../supabase/functions/_shared/application-submit-envelope.mjs";

const key = Buffer.alloc(32, 0x5a).toString("base64");
const now = 1_800_000_000;
const base = () => ({
  protocol: "chapanakit.application-submit.v1",
  signingKeyVersion: "sign-v1",
  actorId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  issuedAt: now - 5,
  expiresAt: now + 120,
  tambonId: "33333333-3333-4333-8333-333333333333",
  fundIds: [
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  ],
  applicantData: {
    first: "Synthetic",
    last: "Applicant",
    dob: "1970-01-01",
    beneficiaries: [{ name: "Synthetic Beneficiary" }],
    consent: true,
    readAck: true,
  },
  applicantPii: {
    ciphertextBase64: "AAECAwQFBgcICQoLDA0ODw==",
    nonceBase64: "AAECAwQFBgcICQoL",
    encryptionKeyVersion: "enc-v1",
    last4: "1568",
  },
  lookupTokens: [{ keyVersion: "lookup-v1", tokenHex: "a".repeat(64) }],
});

test("canonical JSON sorts object keys recursively and preserves array order", () => {
  assert.equal(
    canonicalizeSubmissionJson({ z: 1, a: { y: true, b: "x" }, list: [2, 1] }),
    '{"a":{"b":"x","y":true},"list":[2,1],"z":1}',
  );
});

test("canonical JSON string escaping matches JSON.stringify for quotes, slashes, backslashes, and controls", () => {
  const value = 'quote" slash/ backslash\\ newline\n tab\t ctrl\u0001';
  assert.equal(canonicalizeSubmissionJson({ value }), JSON.stringify({ value }));
});
test("canonical JSON rejects sparse arrays instead of emitting invalid JSON", () => {
  const sparse = [];
  sparse.length = 2;
  sparse[1] = "present";
  assert.throws(
    () => canonicalizeSubmissionJson(sparse),
    /arrays must not contain sparse elements/,
  );
});

test("envelope validation rejects nested accessors before reading or normalizing fields", async () => {
  let getterCalls = 0;
  const malicious = base();
  Object.defineProperty(malicious.applicantData, "first", {
    enumerable: true,
    get() { getterCalls++; return "Synthetic"; },
  });
  assert.throws(() => validateSubmissionEnvelopePayload(malicious, now), /data properties/);
  assert.equal(getterCalls, 0);
  await assert.rejects(
    signSubmissionEnvelope(malicious, key, now),
    /data properties/,
  );
  assert.equal(getterCalls, 0);
});

test("canonical JSON rejects getters, symbol keys, hidden properties, and array extras", () => {
  let getterCalls = 0;
  const getterObject = {};
  Object.defineProperty(getterObject, "value", {
    enumerable: true,
    get() { getterCalls++; return "mutable"; },
  });
  assert.throws(() => canonicalizeSubmissionJson(getterObject), /data properties/);
  assert.equal(getterCalls, 0);

  const symbolObject = { value: 1 };
  symbolObject[Symbol("hidden")] = 2;
  assert.throws(() => canonicalizeSubmissionJson(symbolObject), /symbol properties/);

  const hiddenObject = { value: 1 };
  Object.defineProperty(hiddenObject, "hidden", { value: 2, enumerable: false });
  assert.throws(() => canonicalizeSubmissionJson(hiddenObject), /data properties/);

  const extraArray = [1, 2];
  extraArray.note = "not JSON";
  assert.throws(() => canonicalizeSubmissionJson(extraArray), /extra properties/);

  const nonIndexArray = [1];
  nonIndexArray["4294967295"] = "not an array index";
  assert.throws(() => canonicalizeSubmissionJson(nonIndexArray), /extra properties/);

  const accessorArray = [1];
  Object.defineProperty(accessorArray, "0", { enumerable: true, get() { return 1; } });
  assert.throws(() => canonicalizeSubmissionJson(accessorArray), /data properties/);
});

test("canonical JSON normalizes safe integer representations consistently", () => {
  assert.equal(
    canonicalizeSubmissionJson({
      max: Number.MAX_SAFE_INTEGER,
      negativeZero: -0,
      positiveExponent: 1e3,
    }),
    '{"max":9007199254740991,"negativeZero":0,"positiveExponent":1000}',
  );
  assert.throws(() => canonicalizeSubmissionJson(1.5), /safe integers/);
  assert.throws(() => canonicalizeSubmissionJson(Number.MAX_SAFE_INTEGER + 1), /safe integers/);
});

test("canonical JSON rejects unpaired UTF-16 surrogates in values and object keys", () => {
  assert.throws(() => canonicalizeSubmissionJson("\uD800"), /well-formed Unicode/);
  assert.throws(() => canonicalizeSubmissionJson("\uDC00"), /well-formed Unicode/);
  assert.throws(() => canonicalizeSubmissionJson({ ["\uD800"]: "valid" }), /well-formed Unicode/);
  assert.throws(() => canonicalizeSubmissionJson({ value: "\uDC00" }), /well-formed Unicode/);
});

test("canonical JSON key ordering matches PostgreSQL C collation for supplementary Unicode", () => {
  const supplementary = "\u{10000}";
  const bmpPrivateUse = "\uE000";
  assert.equal(
    canonicalizeSubmissionJson({ [supplementary]: 2, [bmpPrivateUse]: 1 }),
    `{"\uE000":1,"\u{10000}":2}`,
  );
});

test("signs a canonical envelope and verifies with the matching server key", async () => {
  const signed = await signSubmissionEnvelope(base(), key, now);
  assert.equal(await verifySubmissionEnvelopeSignature(signed.canonicalPayload, signed.signatureHex, key), true);
  assert.equal(signed.signingKeyVersion, "sign-v1");
  const parsed = JSON.parse(signed.canonicalPayload);
  assert.deepEqual(parsed.fundIds, [
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  ]);
  assert.equal(signed.canonicalPayload.includes("3700501101568"), false);
});

test("tampering with signature or any signed payload field fails verification", async () => {
  const signed = await signSubmissionEnvelope(base(), key, now);
  const altered = signed.canonicalPayload.replace("Synthetic", "Forged___");
  assert.equal(await verifySubmissionEnvelopeSignature(altered, signed.signatureHex, key), false);
  const changedSig = (signed.signatureHex[0] === "0" ? "1" : "0") + signed.signatureHex.slice(1);
  assert.equal(await verifySubmissionEnvelopeSignature(signed.canonicalPayload, changedSig, key), false);
});

test("rejects actor, request, fund, and tambon substitution after signing", async () => {
  for (const field of ["actorId", "requestId", "tambonId"]) {
    const payload = base();
    payload[field] = "44444444-4444-4444-8444-444444444444";
    const signed = await signSubmissionEnvelope(payload, key, now);
    const altered = JSON.parse(signed.canonicalPayload);
    altered[field] = base()[field];
    assert.equal(await verifySubmissionEnvelopeSignature(
      canonicalizeSubmissionJson(altered), signed.signatureHex, key,
    ), false);
  }
  const payload = base();
  const signed = await signSubmissionEnvelope(payload, key, now);
  const altered = JSON.parse(signed.canonicalPayload);
  altered.fundIds.reverse();
  assert.equal(await verifySubmissionEnvelopeSignature(
    canonicalizeSubmissionJson(altered), signed.signatureHex, key,
  ), false);
});

test("envelope validator rejects non-string UUIDs and invalid validation clocks", () => {
  for (const field of ["actorId", "requestId", "tambonId"]) {
    const payload = base();
    payload[field] = 11111111;
    assert.throws(() => validateSubmissionEnvelopePayload(payload, now), new RegExp("Invalid " + field));
  }

  const numericFund = base();
  numericFund.fundIds = [123456];
  assert.throws(() => validateSubmissionEnvelopePayload(numericFund, now), /Invalid canonical fund ID/);

  for (const invalidClock of [-1, 1.5, Number.MAX_SAFE_INTEGER + 1, "1800000000", null]) {
    assert.throws(
      () => validateSubmissionEnvelopePayload(base(), invalidClock),
      /non-negative safe integer/,
    );
  }
});

test("fails closed for expired, overlong, future, duplicate-fund, and plaintext-ID payloads", async () => {
  const expired = base(); expired.expiresAt = now - 1;
  assert.throws(() => validateSubmissionEnvelopePayload(expired, now), /timestamps/);
  const overlong = base(); overlong.expiresAt = now + 301;
  assert.throws(() => validateSubmissionEnvelopePayload(overlong, now), /timestamps/);
  const future = base(); future.issuedAt = now + 31; future.expiresAt = now + 100;
  assert.throws(() => validateSubmissionEnvelopePayload(future, now), /timestamps/);
  const duplicate = base(); duplicate.fundIds.push(duplicate.fundIds[0]);
  assert.throws(() => validateSubmissionEnvelopePayload(duplicate, now), /Duplicate canonical fund/);
  const plaintext = base(); plaintext.applicantData.idc = "3700501101568";
  assert.throws(() => validateSubmissionEnvelopePayload(plaintext, now), /Plaintext national ID/);
});

test("rejects malformed keys, signatures, and duplicate lookup versions", async () => {
  await assert.rejects(() => signSubmissionEnvelope(base(), Buffer.alloc(16, 1).toString("base64"), now), /32 bytes/);
  assert.equal(await verifySubmissionEnvelopeSignature("{}", "bad", key), false);
  const duplicate = base();
  duplicate.lookupTokens.push({ keyVersion: "lookup-v1", tokenHex: "b".repeat(64) });
  assert.throws(() => validateSubmissionEnvelopePayload(duplicate, now), /malformed or duplicated/);
});

test("rejects malformed encrypted PII base64 and invalid AES-GCM lengths", () => {
  const badCiphertext = base();
  badCiphertext.applicantPii.ciphertextBase64 = "not-base64?";
  assert.throws(() => validateSubmissionEnvelopePayload(badCiphertext, now), /valid base64/);

  const shortCiphertext = base();
  shortCiphertext.applicantPii.ciphertextBase64 = "AA==";
  assert.throws(() => validateSubmissionEnvelopePayload(shortCiphertext, now), /malformed/);

  const shortNonce = base();
  shortNonce.applicantPii.nonceBase64 = "AAECAwQFBgcICQo=";
  assert.throws(() => validateSubmissionEnvelopePayload(shortNonce, now), /malformed/);
});

test("enforces the database-aligned 131072-byte canonical envelope limit", async () => {
  const oversized = base();
  oversized.applicantData.notes = "x".repeat(131073);
  await assert.rejects(
    () => signSubmissionEnvelope(oversized, key, now),
    /131072-byte limit/,
  );
  assert.equal(
    await verifySubmissionEnvelopeSignature("x".repeat(131073), "a".repeat(64), key),
    false,
  );
});
