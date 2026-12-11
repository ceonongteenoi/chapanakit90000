/**
 * V99 personal-data audit event contract.
 *
 * This module only normalizes an untrusted event INTENT. It does not write to
 * Supabase and must not be treated as an authoritative audit record.
 * A future server endpoint must derive actor_id, actor_role, tambon_id and
 * event_at from the authenticated session/database, then enforce RLS/authorization.
 */
const ACTIONS = new Set([
  "application.view",
  "application.idcard.reveal",
  "application.export",
  "member.view",
  "member.idcard.reveal",
  "member.export",
]);
const ENTITIES = new Set(["application", "member"]);
const SURFACES = new Set(["application-list", "application-detail", "member-list", "member-detail", "export"]);
const FIELD_GROUPS = new Set(["identity", "contact", "address", "beneficiary", "health", "membership"]);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function normalizeAuditIntent(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const action = typeof input.action === "string" ? input.action : "";
  const entityType = typeof input.entity_type === "string" ? input.entity_type : "";
  const entityId = typeof input.entity_id === "string" ? input.entity_id : "";
  if (!ACTIONS.has(action) || !ENTITIES.has(entityType) || !UUID.test(entityId)) return null;
  if (!action.startsWith(entityType + ".")) return null;

  const requestId = typeof input.request_id === "string" && UUID.test(input.request_id)
    ? input.request_id
    : null;
  const metadata = input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)
    ? input.metadata
    : {};
  const surface = typeof metadata.surface === "string" && SURFACES.has(metadata.surface)
    ? metadata.surface
    : "application-detail";
  const fieldGroups = Array.isArray(metadata.field_groups)
    ? [...new Set(metadata.field_groups.filter(x => typeof x === "string" && FIELD_GROUPS.has(x)))].slice(0, 6)
    : [];

  // Deliberately discard actor, role, timestamps, raw values, IP/user-agent,
  // ID numbers, names, contact details, free text and unknown metadata.
  return {
    action,
    entity_type: entityType,
    entity_id: entityId,
    request_id: requestId,
    metadata: { surface, field_groups: fieldGroups },
  };
}
