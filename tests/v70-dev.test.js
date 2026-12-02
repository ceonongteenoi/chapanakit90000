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
    if (q.includes('FROM public.v67_profiles')) return [{ user_id: 'user-123', app_role: role, is_active: active }];
    if (q.includes('SELECT') && q.includes('v70_journal_entries')) return [{ journal_drafts_and_entries: 0, receipt_batches: 0, period_closes: 0 }];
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

test('only accepts Neon development configuration and blocks production', () => {
  assert.equal(isDevelopmentNeonEnvironment(baseEnv), true);
  assert.equal(isDevelopmentNeonEnvironment({ ...baseEnv, VERCEL_ENV: 'production' }), false);
  assert.equal(isDevelopmentNeonEnvironment({ ...baseEnv, NEON_DATABASE_URL: 'postgresql://user:pass@db.supabase.co/postgres' }), false);
});

test('rejects requests without a Supabase bearer token', async () => {
  const handler = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => fakeSql() });
  const res = responseMock();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.statusCode, 401);
});

test('returns safe development status for an authenticated active user', async () => {
  const handler = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => fakeSql() });
  const res = responseMock();
  await handler({ method: 'GET', headers: { authorization: 'Bearer valid-token' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.environment, 'neon-development');
  assert.equal(res.body.role, 'treasurer');
  assert.equal(res.body.counts.journal_drafts_and_entries, 0);
});

test('creates a draft and audit event only for allowed roles', async () => {
  let txCount = 0;
  const sql = fakeSql();
  const original = sql.transaction;
  sql.transaction = async (queries) => { txCount++; assert.equal(queries.length, 2); return original(queries); };
  const handler = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => sql });
  const res = responseMock();
  await handler({ method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { action: 'create_journal_draft', description: 'ทดสอบระบบบัญชี' } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.entry.status, 'draft');
  assert.equal(txCount, 1);
});

test('denies member role and inactive profiles', async () => {
  const handler = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => fakeSql('member') });
  const res = responseMock();
  await handler({ method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { action: 'create_journal_draft', description: 'test' } }, res);
  assert.equal(res.statusCode, 403);
  const inactive = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => fakeSql('treasurer', false) });
  const res2 = responseMock();
  await inactive({ method: 'GET', headers: { authorization: 'Bearer valid-token' } }, res2);
  assert.equal(res2.statusCode, 403);
});

test('rejects unsupported actions and overlong descriptions', async () => {
  const handler = createHandler({ env: baseEnv, fetchImpl: fetchOk(), neonFactory: () => fakeSql() });
  const res = responseMock();
  await handler({ method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { action: 'raw_sql' } }, res);
  assert.equal(res.statusCode, 400);
  const res2 = responseMock();
  await handler({ method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { action: 'create_journal_draft', description: 'x'.repeat(201) } }, res);
  assert.equal(res2.statusCode, 400);
});
