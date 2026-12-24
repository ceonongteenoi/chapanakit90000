/**
 * V103.71 versioned applicant PII keyring.
 *
 * Server-only utility. Keep retiring lookup keys active until every indexed
 * application/member record has been backfilled to the new lookup version.
 * Never log plaintext IDs, key material, ciphertext envelopes, or lookup tokens.
 */
import { encryptApplicantNationalId } from "./applicant-pii.mjs";

const encoder = new TextEncoder();
const VERSION_RE = /^[A-Za-z0-9_-]{1,24}$/;
const HEX_64_RE = /^[a-f0-9]{64}$/;

function decodeKey(value, label) {
  if (typeof value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error(`${label} must be valid base64`);
  }
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error(`${label} must be exactly 32 bytes`);
  return bytes;
}

function equalBytes(a, b) {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

function validateKeyring(keyring) {
  if (!keyring || typeof keyring !== "object") throw new Error("Applicant PII keyring is required");
  const encryption = keyring.encryption;
  const lookup = keyring.lookup;
  if (!encryption || !lookup || !encryption.keys || !lookup.keys) {
    throw new Error("Encryption and lookup keyrings are required");
  }
  const encVersions = Object.keys(encryption.keys);
  const lookupVersions = Array.isArray(lookup.activeVersions) ? lookup.activeVersions : [];
  if (!VERSION_RE.test(encryption.activeVersion || "") ||
      !encVersions.includes(encryption.activeVersion)) {
    throw new Error("Active encryption key version is missing or invalid");
  }
  if (!lookupVersions.length || new Set(lookupVersions).size !== lookupVersions.length) {
    throw new Error("At least one unique active lookup key version is required");
  }

  const all = [];
  for (const version of encVersions) {
    if (!VERSION_RE.test(version)) throw new Error("Invalid encryption key version");
    all.push({ version: `encryption:${version}`, bytes: decodeKey(encryption.keys[version], "Encryption key") });
  }
  for (const version of lookupVersions) {
    if (!VERSION_RE.test(version) || typeof lookup.keys[version] !== "string") {
      throw new Error("An active lookup key version is missing or invalid");
    }
    all.push({ version: `lookup:${version}`, bytes: decodeKey(lookup.keys[version], "Lookup key") });
  }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      if (equalBytes(all[i].bytes, all[j].bytes)) {
        throw new Error("Applicant PII encryption and lookup keys must all be independent");
      }
    }
  }
  return { encryption, lookup, lookupVersions };
}

async function hmacHex(keyBytes, version, normalizedId) {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const message = encoder.encode(
    `chapanakit:applicant-id:lookup:v1:${version}:${normalizedId}`,
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

function normalizeAndValidateEnvelope(envelope) {
  if (!envelope || typeof envelope !== "object") throw new Error("Applicant ID envelope is required");
  if (!VERSION_RE.test(envelope.keyVersion || "")) throw new Error("Invalid encryption key version");
  if (typeof envelope.ciphertextBase64 !== "string" ||
      typeof envelope.nonceBase64 !== "string" ||
      typeof envelope.last4 !== "string" || !/^\d{4}$/.test(envelope.last4)) {
    throw new Error("Applicant ID encrypted envelope is malformed");
  }
  const nonce = Uint8Array.from(atob(envelope.nonceBase64), c => c.charCodeAt(0));
  const ciphertext = Uint8Array.from(atob(envelope.ciphertextBase64), c => c.charCodeAt(0));
  if (nonce.length !== 12 || ciphertext.length < 16) {
    throw new Error("Applicant ID encrypted envelope has invalid nonce or ciphertext length");
  }
  return { nonce, ciphertext };
}

function aad(version, requestId) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId || "")) {
    throw new Error("Invalid request ID for applicant PII encryption");
  }
  return encoder.encode(`chapanakit:applicant-id:v1:${version}:${requestId.toLowerCase()}`);
}

/**
 * Encrypt using the active encryption key and emit lookup HMACs for every
 * configured active/retiring lookup key version.
 */
export async function encryptApplicantPiiWithKeyring(rawId, requestId, keyring) {
  const { encryption, lookup, lookupVersions } = validateKeyring(keyring);
  const activeLookupKey = lookup.keys[lookupVersions[0]];
  const encrypted = await encryptApplicantNationalId(rawId, requestId, {
    activeVersion: encryption.activeVersion,
    encryptionKeyBase64: encryption.keys[encryption.activeVersion],
    hmacKeyBase64: activeLookupKey,
  });

  const normalized = rawId.replace(/[^0-9]/g, "");
  const lookupTokens = [];
  for (const version of lookupVersions) {
    const keyBytes = decodeKey(lookup.keys[version], "Lookup key");
    lookupTokens.push({
      keyVersion: version,
      tokenHex: await hmacHex(keyBytes, version, normalized),
    });
  }

  return {
    ciphertextBase64: encrypted.ciphertextBase64,
    nonceBase64: encrypted.nonceBase64,
    encryptionKeyVersion: encryption.activeVersion,
    last4: encrypted.last4,
    lookupTokens,
  };
}

/**
 * Decrypt only inside a trusted server-side flow. Caller must authorize any
 * reveal separately and append its audit event before returning the plaintext.
 */
export async function decryptApplicantPiiWithKeyring(envelope, requestId, keyring) {
  const { encryption } = validateKeyring(keyring);
  const { nonce, ciphertext } = normalizeAndValidateEnvelope(envelope);
  const version = envelope.encryptionKeyVersion || envelope.keyVersion;
  const keyBase64 = encryption.keys[version];
  if (!keyBase64) throw new Error("Required historical encryption key is unavailable");
  const keyBytes = decodeKey(keyBase64, "Encryption key");
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["decrypt"]);
  const plaintext = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: nonce, additionalData: aad(version, requestId), tagLength: 128 },
    key,
    ciphertext,
  );
  const id = new TextDecoder().decode(plaintext);
  if (!/^\d{13}$/.test(id)) throw new Error("Decrypted applicant ID has an invalid format");
  const reencryptedCheck = await encryptApplicantNationalId(id, requestId, {
    activeVersion: version,
    encryptionKeyBase64: keyBase64,
    hmacKeyBase64: keyring.lookup.keys[keyring.lookup.activeVersions[0]],
  });
  if (reencryptedCheck.last4 !== envelope.last4) throw new Error("Applicant ID envelope last-four mismatch");
  return id;
}

/**
 * Re-encrypt a historical envelope with the current active encryption key.
 * This returns a new envelope; persistence and audit remain the caller's job.
 */
export async function rotateApplicantPiiEncryption(envelope, requestId, keyring) {
  const id = await decryptApplicantPiiWithKeyring(envelope, requestId, keyring);
  return encryptApplicantPiiWithKeyring(id, requestId, keyring);
}

/** Validate stored lookup token syntax before persistence or comparisons. */
export function isValidApplicantLookupToken(value) {
  return typeof value === "string" && HEX_64_RE.test(value);
}
