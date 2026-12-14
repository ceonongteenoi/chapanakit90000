const FINGERPRINT = /^hmac-sha256:v[1-9][0-9]*:[a-f0-9]{64}$/i;

function uniqueStrings(values, label) {
  if (!Array.isArray(values)) throw new TypeError(label + " must be an array");
  const out = [...new Set(values)];
  if (out.some(value => typeof value !== "string" || !value.trim() || value.length > 128)) {
    throw new TypeError(label + " must contain non-empty strings of at most 128 characters");
  }
  return out;
}

/**
 * Pure duplicate classification policy.
 *
 * Inputs must already be authorized and identityFingerprint must be a
 * server-derived, versioned keyed fingerprint. Raw national IDs are rejected.
 * This module does not perform authentication, fingerprinting, persistence,
 * concurrency control, or database authorization.
 */
export function classifyApplicationDuplicates({
  identityFingerprint,
  candidateFundIds,
  existingApplications,
  activeStatuses,
}) {
  if (typeof identityFingerprint !== "string" || !FINGERPRINT.test(identityFingerprint)) {
    throw new TypeError("identityFingerprint must be a versioned keyed HMAC fingerprint");
  }

  const candidateFunds = uniqueStrings(candidateFundIds, "candidateFundIds");
  const active = uniqueStrings(activeStatuses, "activeStatuses");
  if (candidateFunds.length === 0) throw new TypeError("candidateFundIds must not be empty");
  if (active.length === 0) throw new TypeError("activeStatuses must not be empty");
  if (!Array.isArray(existingApplications)) throw new TypeError("existingApplications must be an array");

  const candidateSet = new Set(candidateFunds);
  const activeSet = new Set(active);
  const sameFundMatches = [];
  const otherFundMatches = [];

  for (const record of existingApplications) {
    if (!record || typeof record !== "object" || Array.isArray(record)) continue;
    if (record.identityFingerprint !== identityFingerprint || !activeSet.has(record.status)) continue;

    const recordFunds = uniqueStrings(record.fundIds ?? [], "existing application fundIds");
    const same = recordFunds.filter(id => candidateSet.has(id));
    const other = recordFunds.filter(id => !candidateSet.has(id));
    const reference = typeof record.reference === "string" && record.reference.length <= 80
      ? record.reference
      : null;

    if (same.length) sameFundMatches.push({ reference, matchedFundIds: same });
    if (other.length) otherFundMatches.push({ reference, matchedFundIds: other });
  }

  return Object.freeze({
    blocked: sameFundMatches.length > 0,
    sameFundMatches,
    warnings: otherFundMatches,
    allowed: sameFundMatches.length === 0,
  });
}
