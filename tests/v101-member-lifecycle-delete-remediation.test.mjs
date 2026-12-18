import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

const [core, relations, portalCredentials, portalSessions, portalEvents, sync, spec] = await Promise.all([
  read("../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql"),
  read("../supabase/migrations/20261129155700_v67_member_relations_and_legacy_meta.sql"),
  read("../supabase/migrations/20261130001940_member_portal_credentials.sql"),
  read("../supabase/migrations/20261130044643_v69_member_portal_sessions.sql"),
  read("../supabase/migrations/20261130002228_member_portal_audit_events.sql"),
  read("../supabase/functions/v70-sync/index.ts"),
  read("../docs/v101-member-lifecycle-delete-remediation.md"),
]);

test("member parent DELETE cascade inventory remains explicit", () => {
  assert.match(relations, /member_id uuid not null references public\.v67_members\(id\) on delete cascade/);
  assert.match(core, /member_id uuid references public\.v67_members\(id\) on delete cascade/);
  assert.match(core, /recipient_member_id uuid references public\.v67_members\(id\) on delete cascade/);
  assert.match(portalCredentials, /references public\.v67_members\(id\) on delete cascade/);
  assert.match(portalSessions, /references public\.v67_members\(id\) on delete cascade/);
  for (const table of [
    "v67_member_funds",
    "v67_member_beneficiaries",
    "v67_documents",
    "v67_member_requests",
    "v67_notification_outbox",
    "v67_member_portal_credentials",
    "v67_member_portal_sessions",
  ]) {
    assert.match(spec, new RegExp(table), `missing documented cascade dependent: ${table}`);
  }
});

test("routine member and relationship hard-delete is not enabled through Sync source", () => {
  assert.match(sync, /member: \{[^}]*deleteAllowed:\s*false/s);
  assert.match(sync, /member_fund: \{[^}]*deleteAllowed:\s*false/s);
  assert.match(sync, /beneficiary: \{[^}]*deleteAllowed:\s*false/s);
});

test("remediation contract requires direct API protection and retained history", () => {
  assert.match(spec, /Direct API bypass is blocked/);
  assert.match(spec, /No routine hard-delete of a member/);
  assert.match(spec, /No routine hard-delete of a member-fund link/);
  assert.match(spec, /Audit is atomic and attributable/);
  assert.match(spec, /Parent deletion is exceptional/);
});

test("all seven member cascade dependencies are backed by source foreign keys", () => {
  assert.match(relations, /create table if not exists public\\.v67_member_funds[\\s\\S]*?member_id uuid not null references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(relations, /create table if not exists public\\.v67_member_beneficiaries[\\s\\S]*?member_id uuid not null references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(core, /member_id uuid references public\\.v67_members\\(id\\) on delete cascade/); // documents
  assert.match(core, /member_id uuid not null references public\\.v67_members\\(id\\) on delete cascade/); // requests
  assert.match(core, /recipient_member_id uuid references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(portalCredentials, /references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(portalSessions, /references public\\.v67_members\\(id\\) on delete cascade/);
});

test("non-cascade member history and portal audit references remain explicit", () => {
  assert.match(core, /applicant_member_id uuid references public\\.v67_members\\(id\\)/);
  assert.match(core, /member_id uuid not null references public\\.v67_members\\(id\\),[\\s\\S]*?payment_type text/);
  assert.match(core, /member_id uuid not null references public\\.v67_members\\(id\\),[\\s\\S]*?death_date date/);
  assert.match(core, /member_id uuid not null references public\\.v67_members\\(id\\),[\\s\\S]*?amount numeric/);
  assert.match(core, /member_id uuid unique references public\\.v67_members\\(id\\) on delete set null/);
  assert.match(portalEvents, /member_id uuid references public\\.v67_members\\(id\\)/);
  assert.doesNotMatch(portalEvents, /member_id uuid references public\\.v67_members\\(id\\) on delete cascade/);
  assert.match(spec, /v67_member_portal_events/);
  assert.match(spec, /Storage objects/);
});
