/**
 * V103.74 isolated prototype: versioned signing-key ring for V103.73 envelopes.
 *
 * Server-only. Keep only the active key and still-valid retiring keys.
 * This module has no Supabase, Vault, filesystem, or network dependencies.
 */
import {
  canonicalizeSubmissionJson,
  validateSubmissionEnvelopePayload,
} from "./application-submit-envelope.mjs";

const VERSION_RE = /^[A-Za-z0-9_-]{1,24}$/;
const MAX_KEYS = 5;

function decodeKey(value) {
  if (typeof value !== "string" ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Signing key must be valid base64");
  }
  const bytes = Uint8Array.from(atob(value), c => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("Signing key must be exactly 32 bytes");
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function normalizeSigningKeyring(keyring) {
  if (!keyring || typeof keyring !== "object" || Array.isArray(keyring)) {
    throw new Error("Signing keyring must be an object");
  }
  const { activeVersion, keys } = keyring;
  if (typeof activeVersion !== "string" || !VERSION_RE.test(activeVersion)) {
    throw new Error("Invalid active signing-key version");
  }
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) {
    throw new Error("Signing keyring keys must be a version map");
  }
  const versions = Object.keys(keys);
  if (versions.length < 1 || versions.length > MAX_KEYS) {
    throw new Error(`Signing keyring must contain one to ${MAX_KEYS} retained keys`);
  }
  if (!Object.hasOwn(keys, activeVersion)) {
    throw new Error("Active signing key is missing from the keyring");
  }

  const decoded = new Map();
  const fingerprints = new Set();
  for (const version of versions) {
    if (!VERSION_RE.test(version)) throw new Error("Invalid signing-key version in keyring");
    const bytes = decodeKey(keys[version]);
    const fingerprint = bytesToHex(bytes);
    if (fingerprints.has(fingerprint)) throw new Error("Signing keys must not be reused across versions");
    fingerprints.add(fingerprint);
    decoded.set(version, bytes);
  }
  return { activeVersion, decoded };
}

async function hmac(canonicalPayload, keyBytes) {
  const key = await crypto.subtle.importKey(
    "raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const result = await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode("chapanakit:application-submit:signature:v1:" + canonicalPayload),
  );
  return bytesToHex(new Uint8Array(result));
}

function equalHex(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== 64 || b.length !== 64) return false;
  let difference = 0;
  for (let i = 0; i < 64; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

/** Sign with the active key; the payload version is set by this trusted server helper. */
export async function signWithSigningKeyring(payload, keyring, nowSeconds = Math.floor(Date.now() / 1000)) {
  const { activeVersion, decoded } = normalizeSigningKeyring(keyring);
  const normalizedPayload = { ...payload, signingKeyVersion: activeVersion };
  const validated = validateSubmissionEnvelopePayload(normalizedPayload, nowSeconds);
  const canonicalPayload = canonicalizeSubmissionJson(validated);
  const signatureHex = await hmac(canonicalPayload, decoded.get(activeVersion));
  return { canonicalPayload, signatureHex, signingKeyVersion: activeVersion };
}

/**
 * Verify only if the signature's key version remains in the retained keyring.
 * Canonical bytes and envelope time bounds are independently revalidated.
 */
export async function verifyWithSigningKeyring(
  canonicalPayload, signatureHex, keyring, nowSeconds = Math.floor(Date.now() / 1000),
) {
  const { decoded } = normalizeSigningKeyring(keyring);
  if (typeof canonicalPayload !== "string" || typeof signatureHex !== "string") return false;
  let payload;
  try {
    payload = JSON.parse(canonicalPayload);
    if (canonicalizeSubmissionJson(payload) !== canonicalPayload) return false;
    validateSubmissionEnvelopePayload(payload, nowSeconds);
  } catch {
    return false;
  }
  const key = decoded.get(payload.signingKeyVersion);
  if (!key) return false;
  return equalHex(await hmac(canonicalPayload, key), signatureHex);
}

/** Exported for deterministic configuration tests; never returns key bytes. */
export function validateSigningKeyring(keyring) {
  const normalized = normalizeSigningKeyring(keyring);
  return { activeVersion: normalized.activeVersion, retainedVersions: [...normalized.decoded.keys()].sort() };
}
