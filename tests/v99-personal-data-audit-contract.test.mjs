import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAuditIntent } from "../src/audit/audit-event-contract.mjs";

const entityId = "123e4567-e89b-42d3-a456-426614174000";
const requestId = "223e4567-e89b-42d3-a456-426614174000";

test("accepts a valid application view intent and keeps only controlled metadata", () => {
  const result = normalizeAuditIntent({
    action: "application.view",
    entity_type: "application",
    entity_id: entityId,
    request_id: requestId,
    actor_id: "attacker-controlled",
    actor_role: "admin",
    tambon_id: "attacker-controlled",
    event_at: "2000-01-01",
    metadata: {
      surface: "application-detail",
      field_groups: ["identity", "contact", "identity", "unapproved"],
      national_id: "1234567890123",
      note: "private text",
    },
  });
  assert.deepEqual(result, {
    action: "application.view",
    entity_type: "application",
    entity_id: entityId,
    request_id: requestId,
    metadata: { surface: "application-detail", field_groups: ["identity", "contact"] },
  });
  assert.equal("actor_id" in result, false);
  assert.equal("actor_role" in result, false);
  assert.equal("tambon_id" in result, false);
  assert.equal("event_at" in result, false);
});

test("accepts only approved actions paired with their entity type", () => {
  assert.equal(normalizeAuditIntent({ action: "member.view", entity_type: "member", entity_id: entityId })?.action, "member.view");
  assert.equal(normalizeAuditIntent({ action: "application.idcard.reveal", entity_type: "member", entity_id: entityId }), null);
  assert.equal(normalizeAuditIntent({ action: "application.delete", entity_type: "application", entity_id: entityId }), null);
});

test("rejects malformed entities and non-UUID entity identifiers", () => {
  assert.equal(normalizeAuditIntent(null), null);
  assert.equal(normalizeAuditIntent([]), null);
  assert.equal(normalizeAuditIntent({ action: "member.view", entity_type: "member", entity_id: "12345" }), null);
});

test("drops unapproved surfaces, field groups, and arbitrary PII metadata", () => {
  const result = normalizeAuditIntent({
    action: "member.idcard.reveal",
    entity_type: "member",
    entity_id: entityId,
    metadata: {
      surface: "unknown-route",
      field_groups: ["health", "password", "beneficiary"],
      id_card: "1234567890123",
      phone: "0812345678",
      address: "private address",
    },
  });
  assert.deepEqual(result.metadata, { surface: "application-detail", field_groups: ["health", "beneficiary"] });
  assert.doesNotMatch(JSON.stringify(result), /1234567890123|0812345678|private address|password/);
});

test("never trusts request-supplied identity or hash-chain fields", () => {
  const result = normalizeAuditIntent({
    action: "application.export",
    entity_type: "application",
    entity_id: entityId,
    actor_id: entityId,
    actor_role: "admin",
    prev_hash: "forged",
    event_hash: "forged",
    metadata: { surface: "export", field_groups: [] },
  });
  assert.deepEqual(Object.keys(result).sort(), ["action", "entity_id", "entity_type", "metadata", "request_id"].sort());
  assert.equal(result.request_id, null);
});
