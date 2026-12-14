import { createIdentityFingerprint } from "./identity-fingerprint.mjs";
import { resolveApplicationCallerContext } from "./authorization-contract.mjs";
import { prepareApplicationSubmission } from "./submission-contract.mjs";
import { classifyApplicationDuplicates } from "./duplicate-policy.mjs";
import { isSupplementaryFund } from "./fund-eligibility.mjs";
import { ACTIVE_APPLICATION_STATUSES } from "./active-status-policy.mjs";

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

/**
 * Server-side orchestration service.
 * The repository MUST use a real database transaction plus identity-scoped
 * serialization, and hold it through the active-record read and insert.
 * This module intentionally supplies no database adapter.
 */
export async function submitApplicationWithPolicy({
  applicantData,
  localStatus,
  nationalId,
  hmacSecret,
  hmacKeyVersion,
  profile,
  targetTambonId,
  activeTambonIds,
  fundCatalog,
  configuredAuthorizedFundIds,
  activeStatuses = ACTIVE_APPLICATION_STATUSES,
  repository,
}) {
  if (!repository || typeof repository.withIdentityTransaction !== "function") {
    return fail("ATOMIC_REPOSITORY_REQUIRED", "A transactional identity-lock repository is required.");
  }
  if (!Array.isArray(activeStatuses) || activeStatuses.length === 0 ||
      activeStatuses.some((status) => typeof status !== "string" || !status.trim())) {
    return fail("ACTIVE_STATUS_POLICY_REQUIRED", "An explicit active-application status policy is required.");
  }

  const authorization = resolveApplicationCallerContext({
    profile,
    targetTambonId,
    activeTambonIds,
    fundCatalog,
    configuredAuthorizedFundIds,
  });
  if (!authorization.ok) return authorization;

  let identityFingerprint;
  try {
    identityFingerprint = await createIdentityFingerprint({
      nationalId,
      secret: hmacSecret,
      keyVersion: hmacKeyVersion,
    });
  } catch {
    return fail("IDENTITY_FINGERPRINT_FAILED", "The server could not prepare the identity fingerprint.");
  }

  const activeFundIds = fundCatalog.filter((fund) => fund.is_active && !isSupplementaryFund(fund)).map((fund) => fund.id);
  const prepared = prepareApplicationSubmission({
    applicantData,
    nationalId,
    localStatus,
    identityFingerprint,
    callerContext: authorization.value,
    activeFundIds,
  });
  if (!prepared.ok) return prepared;

  try {
    return await repository.withIdentityTransaction(identityFingerprint, async (transaction) => {
      if (!transaction ||
          typeof transaction.findActiveApplications !== "function" ||
          typeof transaction.encryptAndStoreIdentity !== "function" ||
          typeof transaction.insertApplication !== "function") {
        throw new TypeError("Transactional repository callback is incomplete.");
      }

      const existingApplications = await transaction.findActiveApplications({
        identityFingerprint,
        activeStatuses: [...activeStatuses],
      });
      const duplicateResult = classifyApplicationDuplicates({
        identityFingerprint,
        candidateFundIds: prepared.value.fundIds,
        existingApplications,
        activeStatuses,
      });

      if (duplicateResult.blocked) {
        return {
          ok: false,
          error: {
            code: "SAME_FUND_DUPLICATE",
            message: "An active application already exists for one or more selected funds.",
          },
          duplicateResult,
        };
      }

      // Raw applicant/beneficiary identifiers are sent only to the trusted
      // encryption boundary. They are never spread into the public application
      // insert payload.
      const identityVaultRef = await transaction.encryptAndStoreIdentity({
        identityPayload: prepared.value.privateIdentityPayload,
        identityFingerprint,
      });
      if (typeof identityVaultRef !== "string" || !identityVaultRef.trim()) {
        throw new TypeError("Encrypted identity vault reference was not returned.");
      }

      const record = await transaction.insertApplication({
        applicantData: prepared.value.applicantData,
        fundIds: [...prepared.value.fundIds],
        tambonId: prepared.value.tambonId,
        status: prepared.value.status,
        identityFingerprint,
        identityVaultRef,
      });

      return {
        ok: true,
        record,
        duplicateWarnings: duplicateResult.warnings,
      };
    });
  } catch {
    return fail("ATOMIC_SUBMISSION_FAILED", "The application could not be committed. No success is reported.");
  }
}
