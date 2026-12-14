import { separateApplicationIdentity } from "./identity-payload-guard.mjs";

const HMAC_FINGERPRINT = /^hmac-sha256:v[1-9][0-9]*:[a-f0-9]{64}$/i;

function fail(code, message) {
  return { ok: false, error: { code, message } };
}

/**
 * Server-side preparation boundary for an application write.
 * callerContext and activeFundIds must come from authenticated server-side
 * lookups, never from browser-supplied fields.
 */
export function prepareApplicationSubmission({
  applicantData,
  nationalId,
  localStatus,
  identityFingerprint,
  callerContext,
  activeFundIds,
}) {
  if (!applicantData || typeof applicantData !== "object" || Array.isArray(applicantData)) {
    return fail("INVALID_APPLICANT_DATA", "Applicant data must be an object.");
  }
  if (!HMAC_FINGERPRINT.test(String(identityFingerprint ?? ""))) {
    return fail("INVALID_IDENTITY_FINGERPRINT", "A versioned server HMAC fingerprint is required.");
  }
  if (!callerContext || typeof callerContext !== "object" ||
      typeof callerContext.tambonId !== "string" || !callerContext.tambonId ||
      !Array.isArray(callerContext.authorizedFundIds)) {
    return fail("INVALID_CALLER_CONTEXT", "Trusted tambon and fund permissions are required.");
  }
  if (!Array.isArray(activeFundIds)) {
    return fail("INVALID_ACTIVE_FUNDS", "The server must provide the active fund allowlist.");
  }

  const requested = applicantData.funds;
  if (!Array.isArray(requested) || requested.length === 0 ||
      requested.some((id) => typeof id !== "string" || !id.trim())) {
    return fail("INVALID_REQUESTED_FUNDS", "At least one valid requested fund ID is required.");
  }

  const fundIds = [...new Set(requested.map((id) => id.trim()))];
  if (fundIds.length !== requested.length) {
    return fail("DUPLICATE_FUND_SELECTION", "A fund may only appear once in one application.");
  }

  const active = new Set(activeFundIds);
  const authorized = new Set(callerContext.authorizedFundIds);
  if (fundIds.some((id) => !active.has(id))) {
    return fail("INACTIVE_OR_UNKNOWN_FUND", "One or more selected funds are not active.");
  }
  if (fundIds.some((id) => !authorized.has(id))) {
    return fail("FUND_FORBIDDEN", "The caller is not authorized for every selected fund.");
  }

  // Client input may request draft or submit only; decision states are server-owned.
  const statusMap = { draft: "draft", pending: "submitted", submitted: "submitted" };
  const status = statusMap[localStatus];
  if (!status) {
    return fail("INVALID_CLIENT_STATUS", "The client cannot set a review or decision status.");
  }

  let separatedIdentity;
  try {
    separatedIdentity = separateApplicationIdentity({ ...applicantData, idc: nationalId ?? applicantData.idc });
  } catch {
    return fail("IDENTITY_PAYLOAD_INVALID", "Applicant identity data could not be safely separated.");
  }

  return {
    ok: true,
    value: {
      applicantData: separatedIdentity.publicApplicantData,
      privateIdentityPayload: separatedIdentity.privateIdentityPayload,
      fundIds,
      tambonId: callerContext.tambonId,
      status,
      identityFingerprint,
    },
  };
}
