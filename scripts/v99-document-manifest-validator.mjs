const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^b:[0-9a-z]+$/;
const SHA256 = /^[0-9a-f]{64}$/;
const PARENTS = new Set(["member", "application", "claim"]);
const DOCUMENT_TYPES = new Set([
  "id_card", "house_registration", "medical_certificate",
  "beneficiary_id", "death_certificate", "claim_supporting",
  "signature", "other",
]);
const MIME_TYPES = new Set([
  "application/pdf", "image/jpeg", "image/png", "image/webp",
]);

/**
 * Validate a proposed legacy-token -> document-row mapping manifest.
 * Diagnostics deliberately contain only row indexes and fixed error codes;
 * never echo tokens, object paths, UUIDs, file names, or personal data.
 */
export function validateDocumentManifest(input) {
  const errors = [];
  const add = (index, code) => errors.push({ index, code });

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, error_count: 1, errors: [{ index: -1, code: "manifest_not_object" }] };
  }
  if (input.version !== 1) add(-1, "unsupported_manifest_version");
  if (!Array.isArray(input.mappings)) {
    add(-1, "mappings_not_array");
    return { ok: false, error_count: errors.length, errors };
  }

  const seenTokens = new Set();
  const seenPaths = new Set();

  input.mappings.forEach((row, index) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      add(index, "row_not_object");
      return;
    }
    const token = row.legacy_token;
    const path = row.object_path;

    if (typeof token !== "string" || !TOKEN.test(token)) add(index, "invalid_legacy_token");
    else if (seenTokens.has(token)) add(index, "duplicate_legacy_token");
    else seenTokens.add(token);

    if (typeof path !== "string" || path.length > 1024 || path.startsWith("/") ||
        path.includes("\\") || /[\u0000-\u001f\u007f]/.test(path) ||
        path.split("/").some(part => !part || part === "." || part === "..")) {
      add(index, "invalid_object_path");
    } else {
      if (typeof token === "string" && TOKEN.test(token) && path !== token.replace(":", "/")) {
        add(index, "legacy_path_mismatch");
      }
      if (seenPaths.has(path)) add(index, "duplicate_object_path");
      else seenPaths.add(path);
    }

    if (row.storage_bucket !== "docs") add(index, "wrong_storage_bucket");
    if (!PARENTS.has(row.parent_type)) add(index, "invalid_parent_type");
    if (typeof row.parent_id !== "string" || !UUID.test(row.parent_id)) add(index, "invalid_parent_id");
    if (!DOCUMENT_TYPES.has(row.document_type)) add(index, "invalid_document_type");
    if (!MIME_TYPES.has(row.mime_type)) add(index, "mime_type_not_allowed");
    if (!Number.isSafeInteger(row.size_bytes) || row.size_bytes <= 0) add(index, "invalid_size_bytes");
    if (typeof row.sha256 !== "string" || !SHA256.test(row.sha256)) add(index, "invalid_sha256");
    if (row.object_exists !== true) add(index, "object_not_verified");
    if (row.parent_resolved !== true) add(index, "parent_not_resolved");
  });

  return { ok: errors.length === 0, error_count: errors.length, errors };
}
