'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler, isDevelopmentNeonEnvironment } = require('../api/v70-dev');

const baseEnv = {
  V70_NEON_ENV: 'development',
  VERCEL_ENV: 'preview',
  NEON_DATABASE_URL: 'postgresql://v70_api:test@ep-example.ap-southeast-1.aws.neon.tech/chapanakit_dev',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-key',
};
function responseMock() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}
function fakeSql(role = 'treasurer', active = true) {
  const sql = async (strings) => {
    const q = strings.join(' ');
    if (q.includes('FROM public.v70_dev_access')) return [{ user_id: 'user-123', app_role: role, is_active: active }];
    if (q.includes('SELECT') && q.includes('v70_journal_entries')) {
      return [{ journal_entries: 0, receipt_batches: 0, period_closes: 0 }];
    }
    return [];
  };
  sql.transaction = async () => [[{ id: 'entry-123', journal_no: 'DEV-TEST-12345678', status: 'draft' }], [{ event_id: 1 }]];
  return sql;
}
function fetchOk() {
  return async (url, options) => {
    assert.match(url, /\/auth\/v1\/user$/);
    assert.equal(options.headers.apikey, 'public-test-key');
    assert.match(options.headers.Authorization, /^Bearer /);
    return { ok: true, json: async () => ({ id: 'user-123' }) };
  };
}
function makeHandler(sql = fakeSql(), extra = {}) {
  return createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => sql, ...extra });
}
const request = (method = 'GET', body, headers = { authorization: 'Bearer valid-token' }) => ({
  method, headers, ...(body !== undefined ? { body } : {}),
});

test('only accepts Neon development configuration and blocks production', () => {
  assert.equal(isDevelopmentNeonEnvironment(baseEnv), true);
  assert.equal(isDevelopmentNeonEnvironment({ ...baseEnv, VERCEL_ENV: 'production' }), false);
  assert.equal(isDevelopmentNeonEnvironment({ ...baseEnv, NEON_DATABASE_URL: 'postgresql://user:pass@db.supabase.co/postgres' }), false);
  assert.equal(isDevelopmentNeonEnvironment({ ...baseEnv, V70_NEON_ENV: 'production' }), false);
});

test('rejects requests without a Supabase bearer token', async () => {
  const res = responseMock();
  await makeHandler()(request('GET', undefined, {}), res);
  assert.equal(res.statusCode, 401);
});

test('returns safe development status for an authenticated active allowlisted user', async () => {
  const res = responseMock();
  await makeHandler()(request(), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.environment, 'neon-development');
  assert.equal(res.body.role, 'treasurer');
  assert.equal(res.body.counts.journal_entries, 0);
  assert.equal(res.headers['Cache-Control'], 'no-store, max-age=0');
});

test('creates a draft and audit event in one transaction for allowed roles', async () => {
  let txCount = 0;
  const sql = fakeSql();
  const original = sql.transaction;
  sql.transaction = async (queries) => { txCount++; assert.equal(queries.length, 2); return original(queries); };
  const res = responseMock();
  await makeHandler(sql)(request('POST', { action: 'create_journal_draft', description: 'ทดสอบระบบบัญชี', entry_date: '2026-12-02' }), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.entry.status, 'draft');
  assert.equal(txCount, 1);
});

test('denies inactive allowlist entries and roles without journal permission', async () => {
  const inactive = responseMock();
  await makeHandler(fakeSql('treasurer', false))(request(), inactive);
  assert.equal(inactive.statusCode, 403);
  const member = responseMock();
  await makeHandler(fakeSql('member'))(request('POST', { action: 'create_journal_draft', description: 'test' }), member);
  assert.equal(member.statusCode, 403);
});

test('rejects unsupported actions, malformed JSON, invalid calendar dates and long descriptions', async () => {
  const unsupported = responseMock();
  await makeHandler()(request('POST', { action: 'raw_sql' }), unsupported);
  assert.equal(unsupported.statusCode, 400);

  const malformed = responseMock();
  await makeHandler()(request('POST', '{invalid-json'), malformed);
  assert.equal(malformed.statusCode, 400);

  const invalidDate = responseMock();
  await makeHandler()(request('POST', { action: 'create_journal_draft', description: 'test', entry_date: '2026-02-31' }), invalidDate);
  assert.equal(invalidDate.statusCode, 400);

  const tooLong = responseMock();
  await makeHandler()(request('POST', { action: 'create_journal_draft', description: 'x'.repeat(201) }), tooLong);
  assert.equal(tooLong.statusCode, 400);
});

test('rejects oversized bodies and unsupported methods before database access', async () => {
  const oversized = responseMock();
  await makeHandler()(request('POST', {}, { authorization: 'Bearer valid-token', 'content-length': '4096' }), oversized);
  assert.equal(oversized.statusCode, 413);
  const method = responseMock();
  await makeHandler()(request('DELETE'), method);
  assert.equal(method.statusCode, 405);
});
