/**
 * V103.80: server-only composition of applicant PII encryption and signed submission.
 * Preparation only: this module does not call Supabase or persist data.
 */
import { encryptApplicantPiiWithKeyring } from "./applicant-pii-keyring.mjs";
import { canonicalizeSubmissionJson, signSubmissionEnvelope } from "./application-submit-envelope.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION_RE = /^[A-Za-z0-9_-]{1,24}$/;
const isCanonicalUuid = value => typeof value === "string" && UUID_RE.test(value);

function decode32(value, label) {
  if (typeof value !== "string" ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(label + " must be valid base64");
  }
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  if (bytes.length !== 32) throw new Error(label + " must be exactly 32 bytes");
  return bytes;
}

function sameBytes(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

function assertIndependentSigningKey(signingKeyBase64, keyring) {
  const signingBytes = decode32(signingKeyBase64, "Submission signing key");
  const allPiiKeys = [
    ...Object.values(keyring?.encryption?.keys || {}),
    ...Object.values(keyring?.lookup?.keys || {}),
  ];
  for (const encoded of allPiiKeys) {
    if (sameBytes(signingBytes, decode32(encoded, "Applicant PII key"))) {
      throw new Error("Submission signing key must be independent from every applicant PII key");
    }
  }
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

/**
 * Consume applicantData.idc, encrypt it with AES-256-GCM, derive versioned
 * HMAC lookup tokens, and sign a canonical envelope with a separate key.
 * Beneficiary identity fields are rejected until their own encrypted path exists.
 */
export async function prepareSecureApplicationSubmission(input) {
  // Validate and clone the entire caller input before destructuring any fields.
  // This prevents top-level or nested accessors from running before validation.
  const canonicalInput = canonicalizeSubmissionJson(input);
  const canonicalInputBytes = new TextEncoder().encode(canonicalInput).byteLength;
  if (canonicalInputBytes > 131072) {
    throw new Error("Secure preparation input exceeds the 131072-byte envelope limit");
  }
  input = JSON.parse(canonicalInput);
  if (!isObject(input)) throw new Error("Secure preparation input must be a JSON object");
  const {
    applicantData, actorId, requestId, tambonId, fundIds, keyring,
    signingKeyBase64, nowSeconds = Math.floor(Date.now() / 1000),
  } = input;
  if (!isObject(applicantData)) throw new Error("Applicant data must be an object");
  if (typeof applicantData.idc !== "string" || !applicantData.idc.trim()) {
    throw new Error("Applicant national ID is required for secure processing");
  }
  for (const [label, value] of [["actorId", actorId], ["requestId", requestId], ["tambonId", tambonId]]) {
    if (!isCanonicalUuid(value)) throw new Error("Invalid " + label);
  }
  if (!Array.isArray(fundIds) || fundIds.length < 1 || fundIds.length > 10 ||
      fundIds.some(id => !isCanonicalUuid(id)) || new Set(fundIds).size !== fundIds.length) {
    throw new Error("One to ten unique canonical fund IDs are required");
  }
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0 || nowSeconds > Number.MAX_SAFE_INTEGER - 120) {
    throw new Error("Invalid submission clock");
  }

  assertIndependentSigningKey(signingKeyBase64, keyring);
  const { idc, ...publicApplicantData } = applicantData;
  const applicantPii = await encryptApplicantPiiWithKeyring(idc, requestId, keyring);
  const payload = {
    protocol: "chapanakit.application-submit.v1",
    signingKeyVersion: keyring.signing?.activeVersion,
    actorId: actorId.toLowerCase(),
    requestId: requestId.toLowerCase(),
    issuedAt: nowSeconds,
    expiresAt: nowSeconds + 120,
    tambonId: tambonId.toLowerCase(),
    fundIds: fundIds.map(id => id.toLowerCase()).sort(),
    applicantData: publicApplicantData,
    applicantPii: {
      ciphertextBase64: applicantPii.ciphertextBase64,
      nonceBase64: applicantPii.nonceBase64,
      encryptionKeyVersion: applicantPii.encryptionKeyVersion,
      last4: applicantPii.last4,
    },
    lookupTokens: applicantPii.lookupTokens,
  };
  if (!VERSION_RE.test(payload.signingKeyVersion || "")) {
    throw new Error("Active submission signing key version is missing or invalid");
  }
  const signed = await signSubmissionEnvelope(payload, signingKeyBase64, nowSeconds);
  return {
    canonicalPayload: signed.canonicalPayload,
    signatureHex: signed.signatureHex,
    signingKeyVersion: signed.signingKeyVersion,
    requestId: payload.requestId,
    actorId: payload.actorId,
    applicantPii: payload.applicantPii,
    lookupTokens: payload.lookupTokens,
  };
}
