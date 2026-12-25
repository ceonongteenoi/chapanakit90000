/**
 * V103.85: server-only audited applicant-ID reveal boundary.
 *
 * The caller must provide a function that invokes the V103.84 current-
 * authorization RPC using the original user's JWT (never a service-role key).
 * This module decrypts only after that RPC returns an allowed audit result.
 * Do not log, cache, persist, or send the returned national ID to analytics.
 */
import { decryptApplicantPiiWithKeyring } from "./applicant-pii-keyring.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function assertUuid(value, label) {
  if (typeof value !== "string" || !UUID_RE.test(value)) {
    throw new Error("Invalid " + label);
  }
}

function decodeBase64(value, label) {
  if (typeof value !== "string" ||
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new Error("Authorized PII " + label + " is malformed");
  }
  return Uint8Array.from(atob(value), character => character.charCodeAt(0));
}

/**
 * @param {object} input
 * @param {(args: {applicationId:string, requestId:string, purposeCode:string}) => Promise<object>} input.authorizeRead
 *        Must call the V103.84 current-authorization RPC through a caller-JWT client.
 * @param {string} input.applicationId
 * @param {string} input.requestId
 * @param {string} input.purposeCode
 * @param {object} input.keyring Server-only versioned applicant PII keyring.
 * @returns {Promise<{applicationId:string,nationalId:string,last4:string,auditRequestId:string}>}
 */
export async function revealApplicantPiiAfterAuthorization({
  authorizeRead, applicationId, requestId, purposeCode, keyring,
}) {
  assertUuid(applicationId, "application ID");
  assertUuid(requestId, "request ID");
  if (!["application_review", "correction_review", "member_request"].includes(purposeCode)) {
    throw new Error("Invalid PII reveal purpose");
  }
  if (typeof authorizeRead !== "function") {
    throw new Error("A caller-JWT authorization function is required");
  }

  // Authorization and durable audit happen before any decryption is attempted.
  const authorization = await authorizeRead({ applicationId, requestId, purposeCode });
  if (!authorization || authorization.status !== "allowed") {
    throw new Error("Applicant PII access was not authorized");
  }
  if (authorization.application_id !== applicationId ||
      authorization.audit_request_id !== requestId) {
    throw new Error("Authorized PII response does not match the requested record");
  }
  const encryptionAadRequestId = authorization.encryption_aad_request_id;
  assertUuid(encryptionAadRequestId, "encryption AAD request ID");
  if (typeof authorization.encryption_key_version !== "string" ||
      typeof authorization.last4 !== "string" || !/^\d{4}$/.test(authorization.last4)) {
    throw new Error("Authorized PII metadata is incomplete");
  }

  const envelope = {
    ciphertextBase64: authorization.ciphertext_base64,
    nonceBase64: authorization.nonce_base64,
    encryptionKeyVersion: authorization.encryption_key_version,
    last4: authorization.last4,
  };
  const nonce = decodeBase64(envelope.nonceBase64, "nonce");
  const ciphertext = decodeBase64(envelope.ciphertextBase64, "ciphertext");
  if (nonce.length !== 12 || ciphertext.length < 16) {
    throw new Error("Authorized PII envelope has invalid dimensions");
  }

  // Encryption AAD is bound to the original submission request, not this
  // separately generated audit request used for the reveal attempt.
  const nationalId = await decryptApplicantPiiWithKeyring(envelope, encryptionAadRequestId, keyring);
  return {
    applicationId,
    nationalId,
    last4: envelope.last4,
    auditRequestId: authorization.audit_request_id,
  };
}
