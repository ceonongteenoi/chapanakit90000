const FINGERPRINT_PATTERN = /^hmac-sha256:v([1-9][0-9]*):([a-f0-9]{64})$/i;

function normalizeNationalId(value) {
  if (typeof value !== "string") {
    throw new TypeError("National ID input must be a string.");
  }
  const normalized = value.replace(/[\s-]/g, "");
  if (!/^\d{13}$/.test(normalized)) {
    throw new TypeError("National ID must contain exactly 13 ASCII digits.");
  }
  return normalized;
}

function validateSecret(secret) {
  if (typeof secret !== "string") {
    throw new TypeError("HMAC secret must be supplied by the server.");
  }
  const bytes = new TextEncoder().encode(secret);
  if (bytes.byteLength < 32) {
    throw new TypeError("HMAC secret must contain at least 32 UTF-8 bytes.");
  }
  return bytes;
}

function validateVersion(version) {
  if (!Number.isSafeInteger(version) || version < 1) {
    throw new TypeError("Key version must be a positive safe integer.");
  }
  return version;
}

async function hmacHex(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    validateSecret(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(signature), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

/**
 * Create a versioned, keyed identity fingerprint.
 * Call only in a trusted server runtime; never pass the secret to a browser.
 */
export async function createIdentityFingerprint({ nationalId, secret, keyVersion }) {
  const normalizedId = normalizeNationalId(nationalId);
  const version = validateVersion(keyVersion);
  // Domain-separate versions so a key accidentally registered under another
  // version cannot validate an old fingerprint.
  const digest = await hmacHex("v" + version + ":" + normalizedId, secret);
  return "hmac-sha256:v" + version + ":" + digest;
}

function constantTimeHexEqual(left, right) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

/**
 * Verify using a server-only map of accepted key versions, e.g. { 1: oldKey, 2: activeKey }.
 * Retain old keys only for the approved migration window; never expose this map.
 */
export async function verifyIdentityFingerprint({ nationalId, fingerprint, keysByVersion }) {
  if (typeof fingerprint !== "string" || !keysByVersion ||
      typeof keysByVersion !== "object" || Array.isArray(keysByVersion)) {
    return false;
  }
  const match = FINGERPRINT_PATTERN.exec(fingerprint);
  if (!match) return false;

  const version = Number(match[1]);
  const secret = keysByVersion[version] ?? keysByVersion[String(version)];
  if (typeof secret !== "string") return false;

  try {
    const expected = await createIdentityFingerprint({
      nationalId,
      secret,
      keyVersion: version,
    });
    const expectedDigest = expected.split(":")[2];
    return constantTimeHexEqual(expectedDigest, match[2].toLowerCase());
  } catch {
    return false;
  }
}
