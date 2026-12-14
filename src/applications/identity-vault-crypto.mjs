const ENVELOPE_FORMAT = "chapanakit-identity-vault";
const ENVELOPE_VERSION = 1;
const ALGORITHM = "AES-256-GCM";
const AAD_PREFIX = "chapanakit-identity-vault:v1:key:";
const ENVELOPE_KEYS = [
  "format", "formatVersion", "algorithm", "keyVersion", "nonceHex", "ciphertextHex",
];

function fail(message) {
  throw new TypeError(message);
}

function isPlainRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasExactKeys(value, expected) {
  const actual = Object.keys(value).sort();
  const wanted = [...expected].sort();
  return actual.length === wanted.length && actual.every((key, index) => key === wanted[index]);
}

function validateKeyHex(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/i.test(value)) {
    fail("Identity encryption key must be exactly 32 bytes encoded as 64 hexadecimal characters.");
  }
  return Uint8Array.from(value.match(/.{2}/g), (part) => Number.parseInt(part, 16));
}

function validateKeyVersion(value) {
  if (!Number.isSafeInteger(value) || value < 1) {
    fail("Identity encryption key version must be a positive safe integer.");
  }
  return value;
}

function validateIdentityPayload(payload) {
  if (!isPlainRecord(payload) || !hasExactKeys(payload, ["applicantId", "beneficiaries"])) {
    fail("Private identity payload must contain only applicantId and beneficiaries.");
  }
  if (payload.applicantId !== null &&
      (typeof payload.applicantId !== "string" || !/^\\d{13}$/.test(payload.applicantId))) {
    fail("Applicant identity must be a normalized 13-digit string or null.");
  }
  if (!Array.isArray(payload.beneficiaries)) {
    fail("Beneficiary identity collection must be an array.");
  }
  const seenIndexes = new Set();
  for (const entry of payload.beneficiaries) {
    if (!isPlainRecord(entry) || !hasExactKeys(entry, ["index", "nationalId"]) ||
        !Number.isSafeInteger(entry.index) || entry.index < 0 ||
        seenIndexes.has(entry.index) ||
        (entry.nationalId !== null &&
          (typeof entry.nationalId !== "string" || !/^\\d{13}$/.test(entry.nationalId)))) {
      fail("Beneficiary identity entry must contain a unique index and a normalized 13-digit ID or null.");
    }
    seenIndexes.add(entry.index);
  }
  return payload;
}

function toHex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function fromHex(value, expectedBytes, label) {
  if (typeof value !== "string" || !new RegExp("^[a-f0-9]{" + (expectedBytes * 2) + "}$", "i").test(value)) {
    fail(label + " must be " + expectedBytes + " bytes encoded as hexadecimal.");
  }
  return Uint8Array.from(value.match(/.{2}/g), (part) => Number.parseInt(part, 16));
}

function getCrypto(provider) {
  const selected = provider ?? globalThis.crypto;
  if (!selected?.subtle || typeof selected.getRandomValues !== "function") {
    fail("A Web Crypto implementation is required.");
  }
  return selected;
}

function additionalData(version) {
  return new TextEncoder().encode(AAD_PREFIX + version);
}

/**
 * Encrypts a strict private applicant/beneficiary identity snapshot.
 * The caller must persist the returned envelope inside a restricted private
 * vault using a real database transaction. This function never persists data.
 */
export async function encryptIdentityPayload({
  identityPayload,
  encryptionKeyHex,
  keyVersion,
  cryptoProvider,
}) {
  const provider = getCrypto(cryptoProvider);
  const version = validateKeyVersion(keyVersion);
  validateIdentityPayload(identityPayload);
  const rawKey = validateKeyHex(encryptionKeyHex);

  // Snapshot and validate before the first await to prevent caller mutation
  // between validation and encryption (time-of-check/time-of-use).
  const serialized = JSON.stringify(identityPayload);
  if (typeof serialized !== "string") fail("Private identity payload could not be serialized.");
  const payloadSnapshot = JSON.parse(serialized);
  validateIdentityPayload(payloadSnapshot);
  const plaintext = new TextEncoder().encode(JSON.stringify(payloadSnapshot));

  const key = await provider.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["encrypt"]);
  const nonce = provider.getRandomValues(new Uint8Array(12));
  const ciphertext = await provider.subtle.encrypt({
    name: "AES-GCM",
    iv: nonce,
    additionalData: additionalData(version),
    tagLength: 128,
  }, key, plaintext);

  return Object.freeze({
    format: ENVELOPE_FORMAT,
    formatVersion: ENVELOPE_VERSION,
    algorithm: ALGORITHM,
    keyVersion: version,
    nonceHex: toHex(nonce),
    ciphertextHex: toHex(new Uint8Array(ciphertext)),
  });
}

/**
 * Server-only verification/decryption helper for authorized vault workflows.
 * Select the key by envelope.keyVersion in a trusted server-side keyring before
 * calling this function. Never expose it through a public browser API.
 */
export async function decryptIdentityPayload({
  envelope,
  encryptionKeyHex,
  cryptoProvider,
}) {
  const provider = getCrypto(cryptoProvider);
  if (!isPlainRecord(envelope) || !hasExactKeys(envelope, ENVELOPE_KEYS) ||
      envelope.format !== ENVELOPE_FORMAT ||
      envelope.formatVersion !== ENVELOPE_VERSION ||
      envelope.algorithm !== ALGORITHM) {
    fail("Unsupported identity vault envelope.");
  }
  const version = validateKeyVersion(envelope.keyVersion);
  const rawKey = validateKeyHex(encryptionKeyHex);
  const nonce = fromHex(envelope.nonceHex, 12, "AES-GCM nonce");
  if (typeof envelope.ciphertextHex !== "string" ||
      !/^(?:[a-f0-9]{2})+$/i.test(envelope.ciphertextHex) ||
      envelope.ciphertextHex.length < 32) {
    fail("AES-GCM ciphertext is malformed.");
  }
  const ciphertext = Uint8Array.from(envelope.ciphertextHex.match(/.{2}/g), (part) => Number.parseInt(part, 16));
  const key = await provider.subtle.importKey("raw", rawKey, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await provider.subtle.decrypt({
    name: "AES-GCM",
    iv: nonce,
    additionalData: additionalData(version),
    tagLength: 128,
  }, key, ciphertext);
  const decoded = JSON.parse(new TextDecoder().decode(plaintext));
  return validateIdentityPayload(decoded);
}

export const IDENTITY_VAULT_ENVELOPE = Object.freeze({
  format: ENVELOPE_FORMAT,
  formatVersion: ENVELOPE_VERSION,
  algorithm: ALGORITHM,
});
