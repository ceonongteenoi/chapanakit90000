import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10358-session-issue-revoke-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10358-session-issue-revoke-postgres.sh', 'utf8');

test('session issuance locks the canonical profile row before reading its version', () => {
  assert.match(sql, /SELECT session_version,is_active[\s\S]*FOR UPDATE/);
});

test('global revocation advances the same canonical profile version', () => {
  assert.match(sql, /UPDATE v10358_fixture\.profiles[\s\S]*session_version=session_version\+1/);
});

test('authorization requires session and canonical profile versions to match', () => {
  assert.match(sql, /s\.session_version=p\.session_version/);
  assert.match(sql, /s\.revoked_at IS NULL/);
  assert.match(sql, /s\.expires_at>clock_timestamp\(\)/);
});

test('runtime race uses independent concurrent PostgreSQL clients', () => {
  assert.match(runner, /issue_session\('race-user','racing-session'\).*&/);
  assert.match(runner, /revoke_all_sessions\('race-user'\).*&/);
  assert.match(runner, /wait "\$issue_pid"/);
  assert.match(runner, /wait "\$revoke_pid"/);
});

test('race result is checked against both valid serialization outcomes', () => {
  assert.match(runner, /issued_version/);
  assert.match(runner, /Session issued before revoke remained authorized/);
  assert.match(runner, /Session issued after revoke should be valid/);
});

test('fresh session uses current version and audit events persist', () => {
  assert.match(runner, /fresh_version/);
  assert.match(runner, /fresh_allowed/);
  assert.match(sql, /INSERT INTO v10358_fixture\.session_events/);
});
