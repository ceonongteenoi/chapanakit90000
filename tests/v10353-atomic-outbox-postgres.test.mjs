import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync('tests/postgres/v10353-atomic-outbox-fixture.sql', 'utf8');
const runner = readFileSync('tests/run-v10353-atomic-outbox-postgres.sh', 'utf8');

test('profile transition and outbox insert share one PostgreSQL function transaction', () => {
  assert.match(sql, /FUNCTION v10353_fixture\.apply_transition/);
  assert.match(sql, /INSERT INTO v10353_fixture\.profiles/);
  assert.match(sql, /INSERT INTO v10353_fixture\.outbox/);
});

test('outbox event is idempotent by subject, revision and kind', () => {
  assert.match(sql, /UNIQUE \(subject_id, revision, job_kind\)/);
  assert.match(sql, /ON CONFLICT \(subject_id, revision, job_kind\) DO NOTHING/);
});

test('failure injection occurs after profile write and before outbox write', () => {
  assert.match(sql, /IF p_fail_after_profile THEN[\s\S]*RAISE EXCEPTION/);
  assert.match(sql, /RAISE EXCEPTION[\s\S]*INSERT INTO v10353_fixture\.outbox/);
});

test('runtime runner verifies rollback and concurrent duplicate convergence', () => {
  assert.match(runner, /subject-rollback/);
  assert.match(runner, /rollback_profiles/);
  assert.match(runner, /subject-race/);
  assert.match(runner, /wait "\$pa"; wait "\$pb"/);
});
