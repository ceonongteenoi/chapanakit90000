'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHandler, isDevelopmentNeonEnvironment, validateReceipt } = require('../api/v70-dev');

const baseEnv = {
  V70_NEON_ENV: 'development',
  VERCEL_ENV: 'preview',
  NEON_DATABASE_URL: 'postgresql://v70_api:test@ep-example.ap-southeast-1.aws.neon.tech/chapanakit_dev',
  SUPABASE_URL: 'https://example.supabase.co',
  SUPABASE_ANON_KEY: 'public-test-key',
};
const MEMBER_ID = '11111111-1111-4111-8111-111111111111';
const FUND_ID = '22222222-2222-4222-8222-222222222222';
const IDEMPOTENCY_KEY = '33333333-3333-4333-8333-333333333333';

function responseMock() {
  return {
    statusCode: 200, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; return this; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
  };
}
function fakeSql(role = 'treasurer', active = true, opts = {}) {
  const sql = async (strings) => {
    const q = strings.join(' ');
    if (q.includes('FROM public.v70_dev_access')) return [{ user_id: 'user-123', app_role: role, is_active: active }];
    if (q.includes('SELECT id, member_code, full_name, tambon_id')) return [{ id: MEMBER_ID, member_code: 'V70-TEST-001', full_name: 'สมาชิกทดสอบ', tambon_id: '3e49c2f0-a116-408f-82a4-6ad647872819' }];
    if (q.includes('SELECT id, name, tambon_id')) return [{ id: FUND_ID, name: 'กองทุนทดสอบ', tambon_id: null }];
    if (q.includes('v70_dev_user_tambon_scopes')) return (opts.scopeAllowed === false || (q.includes('v70_dev_user_fund_scopes') && opts.fundScopeAllowed === false)) ? [] : [{ ok: 1 }];
    if (q.includes('SELECT') && q.includes('v70_journal_entries') && q.includes('v70_period_closes')) {
      return [{ journal_entries: 0, receipt_batches: 0, receipt_items: 0, period_closes: 0 }];
    }
    if (q.includes('FROM public.v70_receipt_batches')) return opts.existingReceipt ? [opts.existingReceipt] : [];
    if (q.includes('FROM public.v70_receipt_items')) return opts.receiptItems || [];
    if (q.includes('FROM public.v67_members')) return opts.memberMissing ? [] : [{ id: MEMBER_ID, full_name: 'สมาชิกทดสอบ', member_code: 'TEST-001' }];
    if (q.includes('FROM public.v67_funds')) return opts.fundMissing ? [] : [{ id: FUND_ID, name: 'กองทุนทดสอบ' }];
    if (q.includes('FROM public.v67_member_funds')) return opts.membershipMissing ? [] : [{ member_id: MEMBER_ID }];
    if (q.includes('nextval(')) return [{ seq: q.includes('receipt_no_seq') ? 17 : 18 }];
    return [];
  };
  sql.transaction = async (queries) => [[{ id: 'journal-1', journal_no: 'DEV-TEST', entry_date: '2026-12-02', status: 'draft', created_at: '2026-12-02T00:00:00Z' }], ...queries.slice(1).map(() => [])];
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
const validReceipt = () => ({
  action: 'issue_consolidated_receipt',
  idempotency_key: IDEMPOTENCY_KEY,
  payer_name: 'ผู้ชำระทดสอบ',
  payment_method: 'cash',
  items: [{
    member_id: MEMBER_ID, fund_id: FUND_ID, amount: '648.00',
    payment_type: 'annual_due', payment_period: '2569', description: 'เงินบำรุงประจำปี',
  }],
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
  assert.equal(res.body.counts.receipt_batches, 0);
  assert.ok(res.body.capabilities.includes('issue-consolidated-receipt'));
  assert.equal(res.headers['Cache-Control'], 'no-store, max-age=0');
});

test('creates a journal draft and audit event in one transaction for allowed roles', async () => {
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

test('validates consolidated receipt payload and blocks malformed or duplicate lines', () => {
  const valid = validateReceipt(validReceipt());
  assert.equal(valid.ok, true);
  assert.equal(valid.items.length, 1);
  assert.equal(valid.items[0].amount, '648.00');

  const missingKey = validateReceipt({ ...validReceipt(), idempotency_key: '' });
  assert.equal(missingKey.ok, false);

  const invalidAmount = validateReceipt({ ...validReceipt(), items: [{ ...validReceipt().items[0], amount: '-5' }] });
  assert.equal(invalidAmount.ok, false);

  const duplicate = validateReceipt({ ...validReceipt(), items: [...validReceipt().items, ...validReceipt().items] });
  assert.equal(duplicate.ok, false);
});

test('issues a consolidated receipt and journal atomically in preview for finance roles', async () => {
  let queryCount = 0;
  const sql = fakeSql();
  const original = sql.transaction;
  sql.transaction = async (queries) => { queryCount = queries.length; return original(queries); };
  const res = responseMock();
  await makeHandler(sql)(request('POST', validReceipt()), res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.receipt.status, 'issued');
  assert.equal(res.body.receipt.line_count, 1);
  assert.equal(res.body.receipt.total_amount, 648);
  assert.equal(res.body.receipt.items[0].member_name, 'สมาชิกทดสอบ');
  assert.equal(res.body.receipt.items[0].fund_name, 'กองทุนทดสอบ');
  assert.match(res.body.receipt.receipt_no, /^RC-\d{8}-\d{5}$/);
  assert.ok(queryCount >= 8);
});


test('lists only synthetic development receipt options for an authenticated administrator', async () => {
  const res = responseMock();
  await makeHandler(fakeSql('admin'))(request('POST', { action: 'list_receipt_options' }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.environment, 'neon-development');
  assert.equal(res.body.members.length, 1);
  assert.equal(res.body.members[0].member_code, 'V70-TEST-001');
  assert.equal(res.body.funds.length, 1);
});

test('records a reprint audit event and returns a copy-marked receipt', async () => {
  const sql = fakeSql('auditor', true, {
    existingReceipt: {
      id: '44444444-4444-4444-8444-444444444444',
      receipt_no: 'RC-20261202-00017',
      received_at: '2026-12-02T02:00:00.000Z',
      payer_name: 'ผู้ชำระทดสอบ',
      payment_method: 'cash',
      status: 'issued',
    },
    receiptItems: [{
      member_id: MEMBER_ID, member_name: 'สมาชิกทดสอบ', member_code: 'TEST-001',
      fund_id: FUND_ID, fund_name: 'กองทุนทดสอบ', description: 'ค่าบำรุง', amount: '648.00',
    }],
  });
  const res = responseMock();
  await makeHandler(sql)(request('POST', {
    action: 'reprint_receipt', receipt_batch_id: '44444444-4444-4444-8444-444444444444',
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.receipt.is_copy, true);
});

test('returns printable receipt snapshots for authorized reprints', async () => {
  const sql = fakeSql('auditor', true, {
    existingReceipt: {
      id: '44444444-4444-4444-8444-444444444444',
      receipt_no: 'RC-20261202-00017',
      received_at: '2026-12-02T02:00:00.000Z',
      payer_name: 'ผู้ชำระทดสอบ',
      payment_method: 'cash',
      status: 'issued',
    },
    receiptItems: [{
      member_id: MEMBER_ID, member_name: 'สมาชิกทดสอบ', member_code: 'TEST-001',
      fund_id: FUND_ID, fund_name: 'กองทุนทดสอบ', description: 'ค่าบำรุง', amount: '648.00',
    }],
  });
  const res = responseMock();
  await makeHandler(sql)(request('POST', {
    action: 'get_receipt', receipt_batch_id: '44444444-4444-4444-8444-444444444444',
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.receipt.items[0].member_code, 'TEST-001');
  assert.equal(res.body.receipt.items[0].fund_name, 'กองทุนทดสอบ');
  assert.equal(res.body.receipt.total_amount, 648);
});

test('returns an existing receipt when the same idempotency key is retried', async () => {
  const sql = fakeSql('treasurer', true, {
    existingReceipt: { id: '44444444-4444-4444-8444-444444444444', receipt_no: 'RC-20261202-00001', status: 'issued' },
    receiptItems: [{ member_id: MEMBER_ID, fund_id: FUND_ID, member_name: 'สมาชิกทดสอบ', member_code: 'TEST-001', fund_name: 'กองทุนทดสอบ', description: 'ค่าบำรุง', amount: '648.00' }],
  });
  const res = responseMock();
  await makeHandler(sql)(request('POST', validReceipt()), res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.duplicate_request, true);
  assert.equal(res.body.receipt.receipt_no, 'RC-20261202-00001');
});

test('denies inactive allowlist entries and roles without finance permission', async () => {
  const inactive = responseMock();
  await makeHandler(fakeSql('treasurer', false))(request(), inactive);
  assert.equal(inactive.statusCode, 403);

  const member = responseMock();
  await makeHandler(fakeSql('member'))(request('POST', { action: 'create_journal_draft', description: 'test' }), member);
  assert.equal(member.statusCode, 403);

  const memberReceipt = responseMock();
  await makeHandler(fakeSql('member'))(request('POST', validReceipt()), memberReceipt);
  assert.equal(memberReceipt.statusCode, 403);
});

test('rejects missing preview members and fund memberships', async () => {
  const missingMember = responseMock();
  await makeHandler(fakeSql('treasurer', true, { memberMissing: true }))(request('POST', validReceipt()), missingMember);
  assert.equal(missingMember.statusCode, 400);

  const missingMembership = responseMock();
  await makeHandler(fakeSql('treasurer', true, { membershipMissing: true }))(request('POST', validReceipt()), missingMembership);
  assert.equal(missingMembership.statusCode, 400);
});

test('rejects unsupported actions, malformed JSON, invalid dates and long descriptions', async () => {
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
  await makeHandler()(request('POST', {}, { authorization: 'Bearer valid-token', 'content-length': '20000' }), oversized);
  assert.equal(oversized.statusCode, 413);
  const method = responseMock();
  await makeHandler()(request('DELETE'), method);
  assert.equal(method.statusCode, 405);
});


test('denies scoped users when the member has no matching tambon assignment', async () => {
  const res = responseMock();
  await makeHandler(fakeSql('treasurer', true, { scopeAllowed: false }))(request('POST', validReceipt()), res);
  assert.equal(res.statusCode, 403);
  assert.match(res.body.error, /ตำบล/);
});

test('denies scoped users when the fund is outside their assigned fund scope', async () => {
  const res = responseMock();
  await makeHandler(fakeSql('treasurer', true, { fundScopeAllowed: false }))(request('POST', validReceipt()), res);
  assert.equal(res.statusCode, 403);
  assert.match(res.body.error, /กองทุน/);
});

test('allows global admin scope without member or fund scope mappings', async () => {
  const res = responseMock();
  await makeHandler(fakeSql('admin', true, { scopeAllowed: false, fundScopeAllowed: false }))(request('POST', validReceipt()), res);
  assert.equal(res.statusCode, 201);
});
