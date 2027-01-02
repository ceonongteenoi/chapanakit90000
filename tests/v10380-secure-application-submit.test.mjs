import test from "node:test";
import assert from "node:assert/strict";
import { prepareSecureApplicationSubmission } from "../supabase/functions/_shared/secure-application-submit.mjs";
import { verifySubmissionEnvelopeSignature } from "../supabase/functions/_shared/application-submit-envelope.mjs";

const b64 = byte => Buffer.alloc(32, byte).toString("base64");
const keyring = () => ({
  signing: { activeVersion: "sign-v1" },
  encryption: { activeVersion: "enc-v1", keys: { "enc-v1": b64(0x11), "enc-old": b64(0x12) } },
  lookup: { activeVersions: ["lookup-v2", "lookup-v1"], keys: { "lookup-v1": b64(0x21), "lookup-v2": b64(0x22) } },
});
const args = () => ({
  applicantData: {
    first: "Synthetic", last: "Applicant", idc: "3700501101568",
    dob: "1970-01-01", consent: true, readAck: true,
    beneficiaries: [{ name: "Synthetic Beneficiary" }],
  },
  actorId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  tambonId: "33333333-3333-4333-8333-333333333333",
  fundIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
  keyring: keyring(),
  signingKeyBase64: b64(0x31),
  nowSeconds: 1800000000,
});

test("prepares a signed envelope without plaintext applicant ID", async () => {
  const input = args();
  const result = await prepareSecureApplicationSubmission(input);
  const payload = JSON.parse(result.canonicalPayload);
  assert.equal("idc" in payload.applicantData, false);
  assert.equal(result.canonicalPayload.includes(input.applicantData.idc), false);
  assert.equal(payload.applicantPii.last4, "1568");
  assert.deepEqual(payload.lookupTokens.map(item => item.keyVersion), ["lookup-v2", "lookup-v1"]);
  assert.equal(await verifySubmissionEnvelopeSignature(
    result.canonicalPayload, result.signatureHex, input.signingKeyBase64,
  ), true);
});

test("secure preparation rejects top-level and nested accessors without invoking them", async () => {
  let getterCalls = 0;
  const topLevel = args();
  Object.defineProperty(topLevel, "applicantData", {
    enumerable: true,
    get() { getterCalls++; return args().applicantData; },
  });
  await assert.rejects(() => prepareSecureApplicationSubmission(topLevel), /data properties/);
  assert.equal(getterCalls, 0);

  const nested = args();
  Object.defineProperty(nested.applicantData, "first", {
    enumerable: true,
    get() { getterCalls++; return "Synthetic"; },
  });
  await assert.rejects(() => prepareSecureApplicationSubmission(nested), /data properties/);
  assert.equal(getterCalls, 0);
});

test("secure preparation requires a JSON object at the root", async () => {
  await assert.rejects(
    () => prepareSecureApplicationSubmission(null),
    /JSON object/,
  );
  await assert.rejects(
    () => prepareSecureApplicationSubmission("not-an-object"),
    /must be a JSON object/,
  );
  await assert.rejects(
    () => prepareSecureApplicationSubmission([]),
    /must be a JSON object/,
  );
});

test("secure preparation applies the size cap to UTF-8 bytes", async () => {
  const input = args();
  input.applicantData.notes = "ก".repeat(44000);
  await assert.rejects(
    () => prepareSecureApplicationSubmission(input),
    /exceeds the 131072-byte envelope limit/,
  );
});

test("secure preparation rejects oversized input before keyring encryption", async () => {
  const input = args();
  input.applicantData.notes = "x".repeat(132000);
  input.keyring = null;
  await assert.rejects(
    () => prepareSecureApplicationSubmission(input),
    /exceeds the 131072-byte envelope limit/,
  );
});

test("fresh encryption uses a new nonce for repeated identical requests", async () => {
  const first = await prepareSecureApplicationSubmission(args());
  const second = await prepareSecureApplicationSubmission(args());
  assert.notEqual(first.applicantPii.nonceBase64, second.applicantPii.nonceBase64);
  assert.notEqual(first.applicantPii.ciphertextBase64, second.applicantPii.ciphertextBase64);
});

test("rejects beneficiary plaintext ID instead of silently persisting it", async () => {
  const input = args();
  input.applicantData.beneficiaries[0].idc = "not-a-real-id";
  await assert.rejects(() => prepareSecureApplicationSubmission(input), /Plaintext national ID/);
});

test("rejects negative submission clock values", async () => {
  const input = args();
  input.nowSeconds = -1;
  await assert.rejects(() => prepareSecureApplicationSubmission(input), /Invalid submission clock/);
});

test("rejects a submission clock that would overflow the envelope expiry", async () => {
  const input = args();
  input.nowSeconds = Number.MAX_SAFE_INTEGER - 119;
  await assert.rejects(() => prepareSecureApplicationSubmission(input), /Invalid submission clock/);
});

test("rejects non-string UUID identity and fund values", async () => {
  for (const field of ["actorId", "requestId", "tambonId"]) {
    const input = args();
    input[field] = { toString: "11111111-1111-4111-8111-111111111111" };
    await assert.rejects(() => prepareSecureApplicationSubmission(input), new RegExp("Invalid " + field));
  }

  const numericFund = args();
  numericFund.fundIds = [11111111];
  await assert.rejects(() => prepareSecureApplicationSubmission(numericFund), /canonical fund IDs/);

  const objectFund = args();
  objectFund.fundIds = [{ toString: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }];
  await assert.rejects(() => prepareSecureApplicationSubmission(objectFund), /canonical fund IDs/);
});

test("rejects signing key reuse with encryption or lookup keys", async () => {
  const input = args();
  input.signingKeyBase64 = b64(0x11);
  await assert.rejects(() => prepareSecureApplicationSubmission(input), /independent/);
});

test("rejects missing ID, malformed fund scope, and invalid request identity", async () => {
  const noId = args(); delete noId.applicantData.idc;
  await assert.rejects(() => prepareSecureApplicationSubmission(noId), /national ID is required/);
  const duplicateFunds = args(); duplicateFunds.fundIds.push(duplicateFunds.fundIds[0]);
  await assert.rejects(() => prepareSecureApplicationSubmission(duplicateFunds), /canonical fund IDs/);
  const badActor = args(); badActor.actorId = "invalid";
  await assert.rejects(() => prepareSecureApplicationSubmission(badActor), /actorId/);
});
