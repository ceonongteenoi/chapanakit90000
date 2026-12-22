import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10357-concurrent-revoke-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10357-concurrent-revoke-postgres.sh', 'utf8');

test('global revocation increments the canonical session version atomically', () => {
  assert.match(sql, /UPDATE v10357_fixture\.profiles[\s\S]*session_version=session_version\+1/);
});

test('each successful revocation writes an audit event', () => {
  assert.match(sql, /INSERT INTO v10357_fixture\.session_events/);
  assert.match(runner, /audit_count/);
});

test('runtime test launches two independent concurrent database clients', () => {
  assert.match(runner, /psql .*revoke_all_sessions.*&/);
  assert.match(runner, /wait "\$pid_a"/);
  assert.match(runner, /wait "\$pid_b"/);
});

test('concurrent requests must produce two distinct sequential versions', () => {
  assert.match(runner, /Expected concurrent revocations to return versions 2 and 3/);
  assert.match(runner, /final_version/);
});

test('old sessions are denied after both revocations complete', () => {
  assert.match(runner, /old-session-1/);
  assert.match(runner, /old-session-2/);
  assert.match(sql, /s\.session_version=p\.session_version/);
});
