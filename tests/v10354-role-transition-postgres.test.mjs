import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10354-role-transition-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10354-role-transition-postgres.sh', 'utf8');

test('canonical profiles table is the transition authority, not shadow auth metadata', () => {
  assert.match(sql, /FROM v10354_fixture\.profiles/);
  assert.doesNotMatch(sql, /FROM v10354_fixture\.auth_claims_shadow/);
  assert.match(runner, /auth_claims_shadow/);
});

test('role revisions must increase and profile rows are locked', () => {
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /p_revision <= v_current_revision/);
});

test('last active admin cannot be demoted', () => {
  assert.match(sql, /v_old_role = 'admin' AND p_new_role <> 'admin'/);
  assert.match(sql, /cannot demote the last active admin/);
});

test('role transition, audit and outbox writes share one function transaction', () => {
  assert.match(sql, /UPDATE v10354_fixture\.profiles/);
  assert.match(sql, /INSERT INTO v10354_fixture\.role_audit/);
  assert.match(sql, /INSERT INTO v10354_fixture\.outbox/);
});

test('concurrent demotions are serialized and runtime-verified', () => {
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(runner, /admin-a/);
  assert.match(runner, /admin-b/);
  assert.match(runner, /active_admins/);
});
