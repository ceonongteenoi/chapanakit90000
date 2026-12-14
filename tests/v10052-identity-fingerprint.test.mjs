import test from "node:test";
import assert from "node:assert/strict";
import {
  createIdentityFingerprint,
  verifyIdentityFingerprint,
} from "../src/applications/identity-fingerprint.mjs";

const syntheticId = "000-0000-00000-0";
const keyV1 = "synthetic-test-key-version-one-32-bytes";
const keyV2 = "synthetic-test-key-version-two-32-bytes";

test("creates deterministic versioned HMAC fingerprints without returning the source ID", async () => {
  const first = await createIdentityFingerprint({
    nationalId: syntheticId,
    secret: keyV1,
    keyVersion: 1,
  });
  const second = await createIdentityFingerprint({
    nationalId: "0000000000000",
    secret: keyV1,
    keyVersion: 1,
  });

  assert.equal(first, second);
  assert.match(first, /^hmac-sha256:v1:[a-f0-9]{64}$/);
  assert.equal(first.includes("0000000000000"), false);
});

test("normalizes separators but rejects malformed or non-ASCII identity input", async () => {
  for (const nationalId of ["123", "12345678901234", "๑๒๓๔๕๖๗๘๙๐๑๒๓", "", null]) {
    await assert.rejects(
      createIdentityFingerprint({ nationalId, secret: keyV1, keyVersion: 1 }),
      TypeError,
    );
  }
});

test("requires a strong server secret and a positive key version", async () => {
  await assert.rejects(
    createIdentityFingerprint({ nationalId: "0000000000000", secret: "short", keyVersion: 1 }),
    TypeError,
  );
  await assert.rejects(
    createIdentityFingerprint({ nationalId: "0000000000000", secret: keyV1, keyVersion: 0 }),
    TypeError,
  );
});

test("verifies a fingerprint with the matching key version only", async () => {
  const fingerprint = await createIdentityFingerprint({
    nationalId: "0000000000000",
    secret: keyV1,
    keyVersion: 1,
  });

  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint,
    keysByVersion: { 1: keyV1 },
  }), true);
  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint,
    keysByVersion: { 1: keyV2 },
  }), false);
  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint,
    keysByVersion: { 2: keyV1 },
  }), true === false);
});

test("supports controlled key rotation while rejecting malformed fingerprints", async () => {
  const oldFingerprint = await createIdentityFingerprint({
    nationalId: "0000000000000",
    secret: keyV1,
    keyVersion: 1,
  });
  const newFingerprint = await createIdentityFingerprint({
    nationalId: "0000000000000",
    secret: keyV2,
    keyVersion: 2,
  });
  const keyRing = { 1: keyV1, 2: keyV2 };

  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint: oldFingerprint,
    keysByVersion: keyRing,
  }), true);
  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint: newFingerprint,
    keysByVersion: keyRing,
  }), true);
  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint: "not-a-fingerprint",
    keysByVersion: keyRing,
  }), false);
  assert.equal(await verifyIdentityFingerprint({
    nationalId: "0000000000000",
    fingerprint: newFingerprint,
    keysByVersion: { 1: keyV1 },
  }), false);
});
