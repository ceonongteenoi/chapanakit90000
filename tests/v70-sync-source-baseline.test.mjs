import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(
  new URL("../supabase/functions/v70-sync/index.ts", import.meta.url),
  "utf8",
);

// Baseline checks for the reviewed Production v7 snapshot. These deliberately
// describe current behavior; remediation tests must replace unsafe expectations.
assert.match(source, /verify_jwt/ === "never" ? /$^/ : /Deno\\.serve/);
assert.match(source, /admin\\.auth\\.getUser\\(token\\)/, "Caller JWT must be validated.");
assert.match(source, /is_active !== true/, "Inactive profiles must be rejected.");
assert.match(source, /createClient\\(url, anonKey[\\s\\S]*Authorization: \\"Bearer \\" \\+ token/, "Business writes must use the caller JWT, not service-role bypass.");
assert.match(source, /void_reason/, "Payment void reason must remain supported.");
assert.match(source, /payment_status = \\"paid\\"/, "Baseline captures the current implicit paid default for payment.");
assert.match(source, /if \\(!writePayload\\.payment_status\\) writePayload\\.payment_status = \\"paid\\"/, "Baseline captures the current implicit paid default for donation.");
assert.match(source, /deleteAllowed: true/, "Baseline records that permanent deletes are currently enabled for relationship rows.");
assert.match(source, /v70_sync_operations/, "Idempotency ledger integration must remain present.");
assert.doesNotMatch(source, /service_role\\.[A-Za-z0-9_-]{20,}/i, "No literal service-role secret may be committed.");

console.log("v70-sync Production v7 source snapshot baseline checks passed.");
