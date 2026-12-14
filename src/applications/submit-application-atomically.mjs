import { classifyApplicationDuplicates } from "./duplicate-policy.mjs";

function requireMethod(value, name) {
  if (!value || typeof value[name] !== "function") {
    throw new TypeError("repository." + name + " must be a function");
  }
}

function safeReference(value) {
  return typeof value === "string" && value.length <= 80 ? value : null;
}

/**
 * Server-side application submission boundary.
 *
 * The repository adapter MUST implement withIdentityLock using a database
 * transaction plus a per-identity lock (or an equivalent serializable
 * mechanism). The lock must be held until the read and insert are committed.
 * This module deliberately contains no database vendor code or key material.
 */
export async function submitApplicationAtomically({
  repository,
  identityFingerprint,
  candidateFundIds,
  activeStatuses,
  application,
}) {
  requireMethod(repository, "withIdentityLock");
  if (!application || typeof application !== "object" || Array.isArray(application)) {
    throw new TypeError("application must be an object");
  }

  return repository.withIdentityLock(identityFingerprint, async transaction => {
    requireMethod(transaction, "findActiveApplicationsByFingerprint");
    requireMethod(transaction, "createApplication");

    const existingApplications = await transaction.findActiveApplicationsByFingerprint(
      identityFingerprint,
      activeStatuses,
    );

    const decision = classifyApplicationDuplicates({
      identityFingerprint,
      candidateFundIds,
      existingApplications,
      activeStatuses,
    });

    if (!decision.allowed) {
      return Object.freeze({
        created: false,
        blocked: true,
        reference: null,
        warnings: decision.warnings,
        sameFundMatches: decision.sameFundMatches,
      });
    }

    // Fingerprint is passed only to the trusted repository adapter. It is
    // never returned to the caller or copied into the application response.
    const created = await transaction.createApplication({
      application,
      identityFingerprint,
      fundIds: [...new Set(candidateFundIds)],
    });

    return Object.freeze({
      created: true,
      blocked: false,
      reference: safeReference(created?.reference),
      warnings: decision.warnings,
      sameFundMatches: [],
    });
  });
}
