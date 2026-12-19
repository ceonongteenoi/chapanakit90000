import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function extract(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing source anchor: ${start}`);
  const to = source.indexOf(end, from);
  assert.notEqual(to, -1, `missing source end anchor: ${end}`);
  return source.slice(from, to);
}

test('F5 is explicitly classified as collection-only', () => {
  assert.match(source, /const COLLECTION_ONLY_FUND_IDS=new Set\(\['F5'\]\)/);
  assert.match(source, /function isMembershipFund\(fundId\)\{return !!fundId&&!isCollectionOnlyFund\(fundId\)\}/);
});

test('collection-only F5 cannot accrue membership fees directly or through member payment history', () => {
  const finForFund = extract('function finForFund(m,fundId){', 'function fin(m,fundId){');
  const fin = extract('function fin(m,fundId){', 'function fstat(f){');
  const context = {
    IDX: {
      pm: new Map([['M1', [{ fundId: 'F5', type: 'due', amount: 50, period: '2026', paymentStatus: 'paid' }]]]),
      f: new Map([['F5', { name: 'กองทุนสวัสดิการลาดบัวขาว', entryFee: 200, annualFee: 50, perDeathFee: 50 }]])
    },
    S: { settings: { entry: 100, due: 80, levy: 20 }, levies: [] },
    Y: 2026,
    isCollectionOnlyFund: id => String(id || '') === 'F5',
    isMembershipFund: id => !!id && String(id) !== 'F5',
    isSettledPayment: p => !!p && !p.voided && (p.paymentStatus == null || p.paymentStatus === 'paid'),
    fundEntryFee: () => 200,
    sum: (items, fn = x => x) => items.reduce((n, x) => n + Number(fn(x) || 0), 0)
  };
  vm.runInNewContext(finForFund + fin, context);
  const member = { id: 'M1', funds: ['F5'], fundMemberships: [], status: 'ปกติ' };
  const direct = context.finForFund(member, 'F5');
  const aggregate = context.fin(member);
  assert.equal(direct.owedAmt, 0);
  assert.equal(direct.entryOwed, 0);
  assert.equal(direct.levyOwed, 0);
  assert.equal(direct.membershipStatus, 'collection_only');
  assert.equal(aggregate.owedAmt, 0);
  assert.equal(aggregate.entryOwed, 0);
  assert.equal(aggregate.total, 0);
  assert.equal(aggregate.owedByFund.length, 0);
});

test('membership UI and submission/approval paths reject F5', () => {
  assert.match(source, /S\.funds\.filter\(f=>f\.active&&isMembershipFund\(f\.id\)/);
  assert.match(source, /if\(d\.funds\.some\(isCollectionOnlyFund\)\)e\.push\('กองทุนสวัสดิการลาดบัวขาวเป็นกองทุนเก็บเงินเท่านั้น/);
  assert.match(source, /if\(\(d\.funds\|\|\[\]\)\.some\(isCollectionOnlyFund\)\).*return false/s);
  assert.match(source, /function memberActiveFundIds\(m\).*isMembershipFund/s);
  assert.match(source, /function evaluate\(m,dd,ck,fundId\).*isCollectionOnlyFund\(fundId\)/s);
});

test('F5 is excluded from member fund selectors but remains available to collection/expense flows', () => {
  assert.match(source, /S\.funds\.filter\(f=>f\.active&&isMembershipFund\(f\.id\)\).*c\.fundId/);
  assert.match(source, /const balance=\(\)=>sum\(S\.funds\.filter\(f=>f\.active\)/);
  assert.match(source, /v70_donations/);
});
