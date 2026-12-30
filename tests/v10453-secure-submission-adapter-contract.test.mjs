import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { prepareSecureApplicationSubmission } from "../supabase/functions/_shared/secure-application-submit.mjs";
import { verifySubmissionEnvelopeSignature } from "../supabase/functions/_shared/application-submit-envelope.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const b64 = byte => Buffer.alloc(32, byte).toString("base64");
const keyring = () => ({
  signing: { activeVersion: "sign-v1" },
  encryption: { activeVersion: "enc-v1", keys: { "enc-v1": b64(0x11) } },
  lookup: { activeVersions: ["lookup-v1"], keys: { "lookup-v1": b64(0x22) } },
});
const input = () => ({
  applicantData: { first: "Synthetic", last: "Applicant", idc: "3700501101568", consent: true },
  actorId: "11111111-1111-4111-8111-111111111111",
  requestId: "22222222-2222-4222-8222-222222222222",
  tambonId: "33333333-3333-4333-8333-333333333333",
  fundIds: ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"],
  keyring: keyring(),
  signingKeyBase64: b64(0x33),
  nowSeconds: 1800000000,
});

test("V104.53 prepares the exact versioned payload contract without plaintext applicant ID", async () => {
  const args = input();
  const result = await prepareSecureApplicationSubmission(args);
  const payload = JSON.parse(result.canonicalPayload);
  assert.equal(payload.protocol, "chapanakit.application-submit.v1");
  assert.equal(payload.actorId, args.actorId);
  assert.equal(payload.requestId, args.requestId);
  assert.equal(payload.tambonId, args.tambonId);
  assert.deepEqual(payload.fundIds, args.fundIds);
  assert.equal(payload.signingKeyVersion, "sign-v1");
  assert.equal("idc" in payload.applicantData, false);
  assert.equal(result.canonicalPayload.includes(args.applicantData.idc), false);
  assert.equal(payload.applicantPii.encryptionKeyVersion, "enc-v1");
  assert.equal(payload.applicantPii.last4, "1568");
  assert.deepEqual(payload.lookupTokens.map(x => x.keyVersion), ["lookup-v1"]);
  assert.ok(result.canonicalPayload.length <= 131072);
  assert.equal(await verifySubmissionEnvelopeSignature(
    result.canonicalPayload, result.signatureHex, args.signingKeyBase64,
  ), true);
});

test("V104.53 rejects a tampered canonical payload and signing-key mismatch", async () => {
  const args = input();
  const result = await prepareSecureApplicationSubmission(args);
  const tampered = result.canonicalPayload.replace('"Synthetic"', '"Altered"');
  assert.equal(await verifySubmissionEnvelopeSignature(tampered, result.signatureHex, args.signingKeyBase64), false);
  assert.equal(await verifySubmissionEnvelopeSignature(
    result.canonicalPayload, result.signatureHex, b64(0x44),
  ), false);
});

test("V104.53 documents and preserves the fail-closed Edge Function boundary", () => {
  const edge = read("../supabase/functions/application-submit/index.ts");
  const sql = read("./postgres/v10449-signed-envelope-atomic-gate.sql");
  const doc = read("../docs/V104.53-SECURE-SUBMISSION-ADAPTER-CONTRACT.md");
  assert.match(edge, /secure_submission_unavailable/);
  assert.match(edge, /return reply\(503,/);
  assert.doesNotMatch(edge, /prepareSecureApplicationSubmission|createClient|\.rpc\(/);
  assert.match(sql, /actor uuid:=auth\.uid\(\)/);
  assert.match(sql, /verify_envelope\(p_payload,p_signature_hex,p_key_version,actor,p_test_now_seconds\)/);
  assert.match(doc, /must come from that verified user/);
  assert.match(doc, /No migration replay/);
});
