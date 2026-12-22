import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10355-session-revocation-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10355-session-revocation-postgres.sh', 'utf8');

test('authorization checks canonical active profile and current session version', () => {
  assert.match(sql, /p\.is_active = true/);
  assert.match(sql, /p\.session_version = p_presented_session_version/);
});

test('claimed role metadata is not used as an authorization source', () => {
  assert.match(sql, /p_claimed_role text/);
  assert.doesNotMatch(sql, /p_claimed_role\s*=/);
});

test('role transition increments session version under row lock', () => {
  assert.match(sql, /FOR UPDATE/);
  assert.match(sql, /session_version = session_version \+ 1/);
});

test('runtime test rejects old session and stale admin claim after downgrade', () => {
  assert.match(runner, /old_session/);
  assert.match(runner, /stale_claim/);
  assert.match(runner, /member_access/);
  assert.match(runner, /admin_access/);
});

test('session version change is audited', () => {
  assert.match(sql, /INSERT INTO v10355_fixture\.session_audit/);
  assert.match(runner, /previous_version=1 AND current_version=2/);
});
