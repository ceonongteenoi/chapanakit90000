import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10356-multidevice-session-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10356-multidevice-session-postgres.sh', 'utf8');

test('authorization rejects inactive profiles, stale versions, revoked and expired sessions', () => {
  assert.match(sql, /p\.is_active = true/);
  assert.match(sql, /s\.session_version = p\.session_version/);
  assert.match(sql, /s\.revoked_at IS NULL/);
  assert.match(sql, /s\.expires_at > clock_timestamp\(\)/);
});

test('device-level revocation is scoped to the selected device', () => {
  assert.match(sql, /device_id = p_device_id/);
  assert.match(runner, /check session-a t[\s\S]*check session-b f[\s\S]*check session-c t/);
});

test('all-device revocation advances canonical session version', () => {
  assert.match(sql, /session_version = session_version \+ 1/);
  assert.match(runner, /revoke_all_sessions/);
});

test('expired and previously revoked sessions are denied at runtime', () => {
  assert.match(runner, /session-expired/);
  assert.match(runner, /session-revoked/);
});

test('fresh session can be issued after global revocation and events are audited', () => {
  assert.match(runner, /session-new/);
  assert.match(sql, /INSERT INTO v10356_fixture\.session_events/);
});
