import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(new URL("../supabase/migrations/20261220120000_v10160_nonforgeable_member_fund_correction.sql", import.meta.url), "utf8");

test("correction capability is private, transaction-bound, backend-bound and actor-bound", () => {
  assert.match(migration, /create table if not exists private\.v67_member_fund_correction_capabilities/i);
  assert.match(migration, /transaction_id xid8/i);
  assert.match(migration, /pg_current_xact_id\(\)/i);
  assert.match(migration, /backend_pid = pg_backend_pid\(\)/i);
  assert.match(migration, /actor_id = v_actor/i);
  assert.match(migration, /revoke all on table private\.v67_member_fund_correction_capabilities[\s\S]*from public, anon, authenticated, service_role/i);
});

test("guard consumes an exact one-use capability and does not trust custom GUCs", () => {
  assert.match(migration, /delete from private\.v67_member_fund_correction_capabilities[\s\S]*returning true into v_consumed/i);
  assert.match(migration, /old\.member_id[\s\S]*old\.fund_id[\s\S]*new\.member_id[\s\S]*new\.fund_id/i);
  assert.doesNotMatch(migration, /current_setting\(['"]app\.v67_member_fund_correction/i);
  assert.doesNotMatch(migration, /set_config\(['"]app\.v67_member_fund_correction/i);
});

test("existing lifecycle and audit triggers are explicitly attached", () => {
  assert.match(migration, /create trigger v67_member_funds_lifecycle_guard[\s\S]*before insert or update on public\.v67_member_funds/i);
  assert.match(migration, /create trigger v67_member_funds_audit[\s\S]*after insert or update or delete on public\.v67_member_funds[\s\S]*execute function private\.v67_audit_row\(\)/i);
});

test("Admin RPC requires an active Admin, optimistic identity, duplicate protection and reason", () => {
  assert.match(migration, /v_actor is null or v_role is distinct from 'admin'/i);
  assert.match(migration, /p_expected_member_id uuid/i);
  assert.match(migration, /p_expected_fund_id uuid/i);
  assert.match(migration, /char_length\(v_reason\) < 10/i);
  assert.match(migration, /Target member-fund relationship already exists/i);
});

test("business update and both audit events remain transaction-bound", () => {
  assert.match(migration, /perform pg_advisory_xact_lock\(hashtext\('v67_audit_chain'\)\)/i);
  assert.match(migration, /'admin_identity_correction', true/i);
  assert.match(migration, /'reason', v_reason/i);
  assert.match(migration, /action, entity_type, entity_id/i);
  assert.match(migration, /begin;[\s\S]*commit;/i);
});

const postgresTest = await readFile(new URL("./postgres/v10160-nonforgeable-member-fund-correction.sql", import.meta.url), "utf8");

test("PostgreSQL regression covers forged Admin/Treasurer GUC attempts and audit rollback", () => {
  assert.match(postgresTest, /Forged Admin custom-GUC identity update/i);
  assert.match(postgresTest, /Forged Treasurer custom-GUC identity update/i);
  assert.match(postgresTest, /v10160_forced_command_audit_failure/i);
  assert.match(postgresTest, /One or more audit events survived a failed command audit/i);
  assert.match(postgresTest, /Active relationship was reassigned to an inactive fund/i);
});

test("active relationship fund changes lock and recheck the target fund", () => {
  assert.match(migration, /new\.status = 'active'[\s\S]*new\.fund_id is distinct from old\.fund_id[\s\S]*where f\.id = new\.fund_id\s+for share/i);
  assert.match(migration, /where f\.id = p_new_fund_id\s+for share/i);
});
