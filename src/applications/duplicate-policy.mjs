const FINGERPRINT = /^hmac-sha256:v[1-9][0-9]*:[a-f0-9]{64}$/i;
const REAPPLY_ALLOWED_STATUSES = new Set(["draft", "rejected", "cancelled"]);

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
 * The repository must return every application associated with the keyed
 * identity fingerprint, not only rows in known active statuses. Known
 * reapply-allowed statuses are ignored; active and unknown statuses are
 * fail-closed and participate in duplicate checks.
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
    if (record.identityFingerprint !== identityFingerprint) continue;

    // Only explicitly known terminal/reapply states are ignored.
    // Unknown or malformed statuses are treated as active for safety.
    const isExplicitlyReapplicable = typeof record.status === "string" &&
      REAPPLY_ALLOWED_STATUSES.has(record.status) && !activeSet.has(record.status);
    if (isExplicitlyReapplicable) continue;
    // Every known active or unrecognized status remains protected.

    const recordFunds = uniqueStrings(record.fundIds ?? [], "existing application fundIds");
    if (recordFunds.length === 0) {
      throw new TypeError("existing application fundIds must not be empty");
    }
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
