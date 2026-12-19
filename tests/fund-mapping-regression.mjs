import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = source.indexOf('const resolveFund=');
assert.notEqual(start, -1, 'fund resolver must exist');
const end = source.indexOf(';\n    const memberById=', start);
assert.notEqual(end, -1, 'fund resolver block must have a stable end marker');
const declaration = source.slice(start, end + 1);
const expression = declaration.replace(/^const resolveFund=/, '').replace(/;$/, '');
const validId = '123e4567-e89b-12d3-a456-426614174000';
const fundById = new Map([[validId, { id: validId }]]);
const fundLegacy = new Map([[validId, 'FUND-A']]);
const fundMappingDiagnostics = Object.create(null);
const resolveFund = vm.runInNewContext('(' + expression + ')', {
  fundById, fundLegacy, fundMappingDiagnostics, Number, String
});

assert.deepEqual({ ...resolveFund(validId, 'payments', 100) }, { fundId: 'FUND-A', status: 'mapped' });
assert.deepEqual({ ...resolveFund(null, 'payments', 25) }, { fundId: null, status: 'missing' });
assert.deepEqual({ ...resolveFund('not-a-uuid', 'payments', 30) }, { fundId: null, status: 'invalid' });
assert.deepEqual({ ...resolveFund('223e4567-e89b-12d3-a456-426614174000', 'payments', 40) }, { fundId: null, status: 'unknown' });
assert.equal(fundMappingDiagnostics.payments.mapped, 1);
assert.equal(fundMappingDiagnostics.payments.missing, 1);
assert.equal(fundMappingDiagnostics.payments.invalid, 1);
assert.equal(fundMappingDiagnostics.payments.unknown, 1);
assert.equal(fundMappingDiagnostics.payments.unassignedAmount, 95);

assert.match(source, /_fundMappingDiagnostics:fundMappingDiagnostics/);
assert.match(source, /sourceTable:'v67_payments',sourceId:p\.id/);
assert.match(source, /sourceTable:'v70_donations',sourceId:p\.id/);
assert.match(source, /sourceTable:'v67_claims',sourceId:c\.id/);
assert.match(source, /sourceTable:'v67_expenses',sourceId:e\.id/);
assert.match(source, /รายการยังไม่ระบุกองทุน/);
assert.doesNotMatch(source, /fundId:p\.fund_id\?fundLegacy\.get\(p\.fund_id\):'F1'/);
assert.doesNotMatch(source, /fundId:c\.fund_id\?fundLegacy\.get\(c\.fund_id\):'F1'/);
assert.doesNotMatch(source, /fundId:e\.fund_id\?fundLegacy\.get\(e\.fund_id\):'F1'/);


const finStart = source.indexOf('function finForFund(');
const finEnd = source.indexOf('function fstat(', finStart);
assert.notEqual(finStart, -1, 'per-fund finance calculator must exist');
assert.notEqual(finEnd, -1, 'per-fund finance calculator must have a stable end marker');
const financeCode = source.slice(finStart, finEnd);
const financeContext = {
  IDX: {
    pm: new Map([['M-1', [
      { id: 'p1', fundId: 'F1', type: 'entry', amount: 100, date: '2025-01-01', voided: false },
      { id: 'p2', fundId: 'F1', type: 'due', period: '2025', amount: 50, date: '2025-02-01', voided: false },
      { id: 'p3', fundId: 'F5', type: 'entry', amount: 100, date: '2025-01-01', voided: false },
      { id: 'p7', fundId: 'F5', type: 'due', period: '2026', amount: 30, date: '2026-02-01', voided: false },
      { id: 'p5', fundId: null, type: 'due', period: '2025', amount: 999, date: '2025-03-01', voided: false },
      { id: 'p6', fundId: 'F1', type: 'due', period: '2026', amount: 50, date: '2025-04-01', voided: true }
    ]]]),
    f: new Map([
      ['F1', { id: 'F1', name: 'กองทุนกลาง', entryFee: 100, annualFee: 0 }],
      ['F5', { id: 'F5', name: 'กองทุนลาดบัวขาว', entryFee: 200, annualFee: 80 }],
      ['F2', { id: 'F2', name: 'กองทุนที่สิ้นสุด', entryFee: 0, annualFee: 40 }]
    ])
  },
  S: { settings: { entry: 100, due: 50, levy: 20 }, levies: [] },
  isSettledPayment: p => !!p && !p.voided && (p.paymentStatus == null || p.paymentStatus === 'paid'),
  isCollectionOnlyFund: id => String(id || '') === 'F5',
  isMembershipFund: id => !!id && String(id) !== 'F5',
  Y: 2026,
  sum: (items, fn) => items.reduce((total, item) => total + (Number(fn(item)) || 0), 0),
  fundEntryFee: id => {
    const fund = financeContext.IDX.f.get(id);
    return Number(fund && fund.entryFee != null ? fund.entryFee : financeContext.S.settings.entry) || 0;
  }
};
const financeFns = vm.runInNewContext(financeCode + '\n({ fin, finForFund })', financeContext);
const member = { id: 'M-1', funds: ['F1', 'F5', 'F2'], fundMemberships: [
  { fundId: 'F1', status: 'active', joinedAt: '2025-01-01' },
  { fundId: 'F5', status: 'active', joinedAt: '2026-01-01' },
  { fundId: 'F2', status: 'ended', joinedAt: '2024-01-01' }
], coverageStart: '2025-01-01', appliedAt: '2025-01-01', status: 'ปกติ' };
const allFunds = financeFns.fin(member);
const f1Only = financeFns.fin(member, 'F1');
const f5Only = financeFns.fin(member, 'F5');
const endedFund = financeFns.fin(member, 'F2');
assert.equal(f1Only.pays.length, 2, 'F1 must not include F5 or unmapped payments');
assert.equal(f5Only.pays.length, 2, 'F5 must not include F1 or unmapped payments');
assert.equal(f1Only.owedAmt, 50, 'F1 annual arrears must be calculated independently');
assert.equal(f5Only.owedAmt, 150, 'F5 must retain partial annual arrears and partial entry fee');
assert.equal(f5Only.owedDetails[0].remaining, 50, 'a partial annual payment must not clear the year');
assert.deepEqual(Array.from(f5Only.owed), [2026], 'F5 arrears must start from its own joined_at date, not the member global coverage date');
assert.equal(allFunds.owedAmt, 200, 'aggregate arrears must sum fund-specific amounts without mixing periods');
assert.equal(allFunds.total, 280, 'aggregate paid total must exclude unassigned and voided records');
assert.equal(allFunds.unassignedAmount, 999, 'unmapped payments must remain separately visible');
assert.equal(allFunds.owedByFund.length, 1, 'aggregate result must include only membership-fund arrears');
assert.equal(endedFund.owedAmt, 0, 'ended memberships must not accrue new annual arrears');
assert.equal(endedFund.fundMembershipReview.length, 1, 'ended memberships must be flagged for manual review');
assert.equal(allFunds.fundMembershipReview.length, 1, 'aggregate result must retain inactive membership review flags');
assert.ok(source.includes("v67_member_funds:'id,member_id,fund_id,status,joined_at'"), 'adapter must load fund membership status and join date');
assert.ok(source.includes('fundMemberships:fundMembershipsByMember.get(m.id)||[]'), 'member model must retain per-fund membership metadata');
assert.ok(source.includes('memberActiveFundIds(m)'), 'claim fund choices must use active member-fund relationships');
const activeFundStart = source.indexOf('function memberActiveFundIds(');
const activeFundEnd = source.indexOf('function fundRuleSummary(', activeFundStart);
assert.notEqual(activeFundStart, -1, 'active fund selector helper must exist');
assert.notEqual(activeFundEnd, -1, 'active fund selector helper must have an end marker');
const activeFundHelper = vm.runInNewContext(source.slice(activeFundStart, activeFundEnd) + '\nmemberActiveFundIds', { isMembershipFund: id => !!id && String(id) !== 'F5' });
assert.deepEqual(Array.from(activeFundHelper(member)), ['F1'], 'collection-only and ended funds must not be selectable for claims');
assert.ok(source.includes("S.funds.filter(f=>f.active&&memberActiveFundIds(m).includes(f.id))"), 'claim form must limit fund choices to active member-fund links');
assert.ok(source.includes("!memberActiveFundIds(m).includes(f.fundId.value)"), 'claim submission must reject a fund the member is not active in');
assert.ok(source.includes('function evaluate(m,dd,ck,fundId)'), 'claim eligibility must accept the selected fund');
assert.ok(source.includes('evaluate(m,f.deathDate.value,f.cause.value,f.fundId.value)'), 'claim form must calculate eligibility against its selected fund');

console.log('Fund mapping regression: PASS');
console.log('Covered: mapped, missing, unknown, invalid, diagnostic totals, source traceability, and no F1 fallback.');
