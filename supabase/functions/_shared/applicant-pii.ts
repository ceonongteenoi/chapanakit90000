/**
 * V103.70 applicant national-ID cryptographic primitives.
 *
 * This module is deliberately not wired into application-submit until the
 * matching private SQL persistence/read contract and migration are reviewed.
 * Never log the returned values or the source ID.
 */

export type ApplicantPiiKeyConfig = {
  activeVersion: string;
  encryptionKeyBase64: string;
  hmacKeyBase64: string;
};

export type EncryptedApplicantId = {
  ciphertextBase64: string;
  nonceBase64: string;
  lookupHmacHex: string;
  keyVersion: string;
  last4: string;
};

const encoder = new TextEncoder();
const KEY_VERSION_RE = /^[A-Za-z0-9_-]{1,24}$/;
const BASE64_RE = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function decodeKey(value: string, label: string): Uint8Array {
  if (!value || !BASE64_RE.test(value)) {
    throw new Error(`${label} is missing or is not valid base64`);
  }
  const bytes = Uint8Array.from(atob(value), char => char.charCodeAt(0));
  if (bytes.byteLength !== 32) {
    throw new Error(`${label} must decode to exactly 32 bytes`);
  }
  return bytes;
}

function normalizeThaiNationalId(value: string): string {
  const normalized = value.replace(/[^0-9]/g, "");
  if (!/^\d{13}$/.test(normalized)) {
    throw new Error("Applicant national ID must contain exactly 13 digits");
  }
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(normalized[i]) * (13 - i);
  if ((11 - (sum % 11)) % 10 !== Number(normalized[12])) {
    throw new Error("Applicant national ID checksum is invalid");
  }
  return normalized;
}

function aadFor(version: string, requestId: string): Uint8Array {
  if (!KEY_VERSION_RE.test(version)) throw new Error("Invalid applicant PII key version");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new Error("Invalid request ID for applicant PII encryption");
  }
  return encoder.encode(`chapanakit:applicant-id:v1:${version}:${requestId.toLowerCase()}`);
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function encryptApplicantNationalId(
  rawId: string,
  requestId: string,
  config: ApplicantPiiKeyConfig,
): Promise<EncryptedApplicantId> {
  if (!config || !config.activeVersion) throw new Error("Applicant PII key configuration is incomplete");
  const version = config.activeVersion;
  const aad = aadFor(version, requestId);
  const normalized = normalizeThaiNationalId(rawId);
  const encryptionKeyBytes = decodeKey(config.encryptionKeyBase64, "Applicant ID encryption key");
  const hmacKeyBytes = decodeKey(config.hmacKeyBase64, "Applicant ID lookup HMAC key");

  const encryptionKey = await crypto.subtle.importKey(
    "raw", encryptionKeyBytes, { name: "AES-GCM" }, false, ["encrypt"],
  );
  const hmacKey = await crypto.subtle.importKey(
    "raw", hmacKeyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );

  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad, tagLength: 128 },
    encryptionKey,
    encoder.encode(normalized),
  );
  const hmac = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(normalized)));

  return {
    ciphertextBase64: toBase64(new Uint8Array(ciphertext)),
    nonceBase64: toBase64(nonce),
    lookupHmacHex: Array.from(hmac, byte => byte.toString(16).padStart(2, "0")).join(""),
    keyVersion: version,
    last4: normalized.slice(-4),
  };
}
