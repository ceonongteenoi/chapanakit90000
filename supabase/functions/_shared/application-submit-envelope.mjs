/**
 * V103.73 isolated prototype: canonical signed application submission envelope.
 *
 * Server-only. The signing secret must never be shipped to a browser.
 * This module does not call Supabase or persist applicant data.
 */
const encoder = new TextEncoder();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VERSION_RE = /^[A-Za-z0-9_-]{1,24}$/;
const HEX_64_RE = /^[a-f0-9]{64}$/;
const DOMAIN = "chapanakit:application-submit:signature:v1:";
const MAX_CANONICAL_PAYLOAD_BYTES = 131072;
const isCanonicalUuid = value => typeof value === "string" && UUID_RE.test(value);

function decodeSigningKey(value) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Submission signing key must be valid base64");
  }
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("Submission signing key must be exactly 32 bytes");
  return bytes;
}

function isPlainObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function decodeCanonicalBase64(value, label) {
  if (typeof value !== "string" ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(label + " must be valid base64");
  }
  const bytes = Uint8Array.from(atob(value), character => character.charCodeAt(0));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  if (btoa(binary) !== value) throw new Error(label + " must use canonical base64 encoding");
  return bytes;
}

function assertWellFormedUnicode(value) {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) {
        throw new Error("Submission envelope strings must contain well-formed Unicode");
      }
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      throw new Error("Submission envelope strings must contain well-formed Unicode");
    }
  }
}

/**
 * RFC-8785-style canonical JSON for parsed JSON data only.
 * Callers must pass values produced by JSON.parse (not arbitrary objects or proxies).
 * The descriptor checks below reject accessors and properties JSON cannot represent.
 */
export function canonicalizeSubmissionJson(value, depth = 0) {
  if (depth > 32) throw new Error("Submission envelope nesting exceeds the limit");
  if (value === null || typeof value === "boolean") {
    return JSON.stringify(value);
  }
  if (typeof value === "string") {
    assertWellFormedUnicode(value);
    return JSON.stringify(value);
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value) || !Number.isSafeInteger(value)) {
      throw new Error("Submission envelope numbers must be finite safe integers");
    }
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.some(key => {
      if (key === "length") return false;
      if (typeof key !== "string" || !/^(0|[1-9]\d*)$/.test(key)) return true;
      const index = Number(key);
      return !Number.isSafeInteger(index) || index > 0xfffffffe ||
        index >= value.length || String(index) !== key;
    })) {
      throw new Error("Submission envelope arrays must not contain extra properties");
    }
    const items = [];
    for (let i = 0; i < value.length; i++) {
      const descriptor = Object.getOwnPropertyDescriptor(value, String(i));
      if (!descriptor) {
        throw new Error("Submission envelope arrays must not contain sparse elements");
      }
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new Error("Submission envelope arrays must contain only data properties");
      }
      items.push(canonicalizeSubmissionJson(descriptor.value, depth + 1));
    }
    return "[" + items.join(",") + "]";
  }
  if (!isPlainObject(value)) throw new Error("Submission envelope must contain only plain JSON objects");
  const ownKeys = Reflect.ownKeys(value);
  if (ownKeys.some(key => typeof key !== "string")) {
    throw new Error("Submission envelope objects must not contain symbol properties");
  }
  for (const key of ownKeys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
      throw new Error("Submission envelope objects must contain only enumerable data properties");
    }
  }
  // PostgreSQL's C collation compares UTF-8 bytes; use the same ordering here.
  // This avoids UTF-16-vs-UTF-8 ordering drift for supplementary Unicode keys.
  const compareUtf8Keys = (left, right) => {
    const a = encoder.encode(left);
    const b = encoder.encode(right);
    const length = Math.min(a.length, b.length);
    for (let i = 0; i < length; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return a.length - b.length;
  };
  const keys = Object.keys(value);
  for (const key of keys) assertWellFormedUnicode(key);
  keys.sort(compareUtf8Keys);
  return "{" + keys.map(key =>
    JSON.stringify(key) + ":" + canonicalizeSubmissionJson(Object.getOwnPropertyDescriptor(value, key).value, depth + 1)
  ).join(",") + "}";
}

function assertNoPlaintextNationalId(value, depth = 0) {
  if (depth > 32) throw new Error("Submission envelope nesting exceeds the limit");
  if (Array.isArray(value)) {
    for (const item of value) assertNoPlaintextNationalId(item, depth + 1);
    return;
  }
  if (isPlainObject(value)) {
    for (const [key, child] of Object.entries(value)) {
      if (["idc", "national_id", "nationalId", "id_card", "idCard"].includes(key)) {
        throw new Error("Plaintext national ID fields are forbidden in the signed submission payload");
      }
      assertNoPlaintextNationalId(child, depth + 1);
    }
  }
}

export function validateSubmissionEnvelopePayload(payload, nowSeconds = Math.floor(Date.now() / 1000)) {
  // Validate the complete input as JSON data before reading or normalizing fields.
  // This also deep-clones it, so validation never invokes caller-defined accessors.
  payload = JSON.parse(canonicalizeSubmissionJson(payload));
  if (!isPlainObject(payload)) throw new Error("Submission payload must be a JSON object");
  if (!Number.isSafeInteger(nowSeconds) || nowSeconds < 0) {
    throw new Error("Submission validation clock must be a non-negative safe integer");
  }
  if (payload.protocol !== "chapanakit.application-submit.v1") throw new Error("Unsupported submission protocol");
  if (!VERSION_RE.test(payload.signingKeyVersion || "")) throw new Error("Invalid signing key version");
  for (const field of ["actorId", "requestId", "tambonId"]) {
    if (!isCanonicalUuid(payload[field])) throw new Error(`Invalid ${field}`);
    payload[field] = payload[field].toLowerCase();
  }
  if (!Number.isSafeInteger(payload.issuedAt) || !Number.isSafeInteger(payload.expiresAt) ||
      payload.expiresAt <= payload.issuedAt || payload.expiresAt - payload.issuedAt > 300 ||
      payload.issuedAt > nowSeconds + 30 || payload.expiresAt < nowSeconds) {
    throw new Error("Submission signature timestamps are invalid or expired");
  }
  if (!Array.isArray(payload.fundIds) || payload.fundIds.length < 1 || payload.fundIds.length > 10) {
    throw new Error("Submission must contain one to ten canonical fund IDs");
  }
  const funds = payload.fundIds.map(id => {
    if (!isCanonicalUuid(id)) throw new Error("Invalid canonical fund ID");
    return id.toLowerCase();
  });
  if (new Set(funds).size !== funds.length) throw new Error("Duplicate canonical fund IDs are not allowed");
  payload.fundIds = funds.sort();

  if (!isPlainObject(payload.applicantData)) throw new Error("Applicant data must be a JSON object");
  if (!isPlainObject(payload.applicantPii)) throw new Error("Encrypted applicant PII envelope is required");
  const ciphertext = decodeCanonicalBase64(payload.applicantPii.ciphertextBase64, "Applicant ciphertext");
  const nonce = decodeCanonicalBase64(payload.applicantPii.nonceBase64, "Applicant nonce");
  if (nonce.length !== 12 || ciphertext.length < 16 ||
      !VERSION_RE.test(payload.applicantPii.encryptionKeyVersion || "") ||
      !/^\d{4}$/.test(payload.applicantPii.last4 || "")) {
    throw new Error("Encrypted applicant PII envelope is malformed");
  }
  if (!Array.isArray(payload.lookupTokens) || payload.lookupTokens.length < 1 ||
      payload.lookupTokens.length > 5) {
    throw new Error("At least one versioned lookup token is required");
  }
  const tokenVersions = new Set();
  for (const item of payload.lookupTokens) {
    if (!isPlainObject(item) || !VERSION_RE.test(item.keyVersion || "") ||
        !HEX_64_RE.test(item.tokenHex || "") || tokenVersions.has(item.keyVersion)) {
      throw new Error("Versioned applicant lookup tokens are malformed or duplicated");
    }
    tokenVersions.add(item.keyVersion);
  }
  assertNoPlaintextNationalId(payload.applicantData);
  return payload;
}

async function hmacSignature(canonicalPayload, keyBytes) {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC", key, encoder.encode(DOMAIN + canonicalPayload),
  );
  return Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Build canonical bytes and HMAC signature. Call only in a trusted server runtime. */
export async function signSubmissionEnvelope(payload, signingKeyBase64, nowSeconds = Math.floor(Date.now() / 1000)) {
  const normalized = validateSubmissionEnvelopePayload(payload, nowSeconds);
  const canonicalPayload = canonicalizeSubmissionJson(normalized);
  if (encoder.encode(canonicalPayload).byteLength > MAX_CANONICAL_PAYLOAD_BYTES) {
    throw new Error("Submission envelope exceeds the 131072-byte limit");
  }
  const signatureHex = await hmacSignature(canonicalPayload, decodeSigningKey(signingKeyBase64));
  return { canonicalPayload, signatureHex, signingKeyVersion: normalized.signingKeyVersion };
}

/** Verify helper for local tests and trusted server code; SQL must independently verify in production. */
export async function verifySubmissionEnvelopeSignature(
  canonicalPayload, signatureHex, signingKeyBase64,
) {
  if (typeof canonicalPayload !== "string" || !HEX_64_RE.test(signatureHex || "") ||
      encoder.encode(canonicalPayload).byteLength > MAX_CANONICAL_PAYLOAD_BYTES) return false;
  const key = decodeSigningKey(signingKeyBase64);
  const expected = await hmacSignature(canonicalPayload, key);
  // Fixed-length hex comparison; this helper is not the database authorization boundary.
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signatureHex.charCodeAt(i);
  return diff === 0;
}
