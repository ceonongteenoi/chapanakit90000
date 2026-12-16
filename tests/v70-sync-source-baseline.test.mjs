import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/v70-sync/index.ts", import.meta.url),
  "utf8",
);

const refundGuardSource = readFileSync(
  new URL("../supabase/functions/v70-sync/payment-refund-guard.mjs", import.meta.url),
  "utf8",
);

const appSource = readFileSync(
  new URL("../index.html", import.meta.url),
  "utf8",
);
const syncTransportReferences = [...appSource.matchAll(/v70SyncRequest\s*\(/g)];
assert.equal(
  syncTransportReferences.length,
  1,
  "The Sync transport must remain unconnected to business forms until end-to-end write-path and RLS tests pass.",
);

// Safety checks for the reviewed Production v7 source snapshot and local remediation.
// Production remains unchanged until a separately approved deployment.
assert.match(source, /Deno\.serve/);
assert.match(source, /admin\.auth\.getUser\(token\)/, "Caller JWT must be validated.");
assert.match(source, /is_active !== true/, "Inactive profiles must be rejected.");
assert.match(
  source,
  /createClient\(url, anonKey,[\s\S]*Authorization: "Bearer " \+ token/,
  "Business writes must use the caller JWT, not service-role bypass.",
);
assert.match(source, /void_reason/, "Payment void reason must remain supported.");

assert.match(
  source,
  /evaluateGenericRefundStatusUpdate\(\{ operation, entity, payload \}\)/,
  "Generic Sync updates must block payment and donation refund status changes.",
);
assert.match(
  source,
  /refundStatusGuard\.code/,
  "Blocked generic refund requests must return a stable policy code.",
);
assert.match(
  source,
  /from "\.\/payment-refund-guard\.mjs"/,
  "The refund policy guard must be wired into the Sync source.",
);


assert.match(
  refundGuardSource,
  /payload\.payment_status === "refunded"/,
  "The generic refund guard must reject refunded status for collection entities.",
);
assert.ok(
  source.includes("return reply(409, { error: refundStatusGuard.message, code: refundStatusGuard.code });"),
  "Generic refund rejection must return a conflict response before the write path.",
);

const implicitPaidDefaults = source.match(
  /if \(!writePayload\.payment_status\) writePayload\.payment_status = "paid"/g,
) ?? [];
assert.equal(
  implicitPaidDefaults.length,
  0,
  "Missing payment or donation status must never default to paid.",
);
const pendingDefaults = source.match(
  /if \(!writePayload\.payment_status\) writePayload\.payment_status = "pending"/g,
) ?? [];
assert.equal(
  pendingDefaults.length,
  2,
  "Both payment and donation inserts must default to pending until confirmed.",
);

const permanentDeleteFlags = source.match(/deleteAllowed: true/g) ?? [];
assert.equal(
  permanentDeleteFlags.length,
  0,
  "Permanent deletes must be disabled for every entity in the sync allowlist.",
);
assert.match(
  source,
  /member_fund: \{[^}]*deleteAllowed: false/s,
  "Member-fund links must not be hard-deleted through Sync.",
);
assert.match(
  source,
  /beneficiary: \{[^}]*deleteAllowed: false/s,
  "Beneficiaries must not be hard-deleted through Sync until audited archival exists.",
);
assert.match(source, /v70_sync_operations/, "Idempotency ledger integration must remain present.");
assert.doesNotMatch(source, /service_role\.[A-Za-z0-9_-]{20,}/i, "No literal service-role secret may be committed.");

console.log("v70-sync Production v7 source snapshot baseline checks passed.");
