import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = source.indexOf('function dataIntegrityScan(state){');
assert.notEqual(start, -1, 'read-only integrity scanner must exist');
const end = source.indexOf('\nV.integrity=function()', start);
assert.notEqual(end, -1, 'integrity scanner must end before its view');
const scannerSource = source.slice(start, end);
const scan = vm.runInNewContext('(' + scannerSource.replace(/^function dataIntegrityScan/, 'function') + ')', {});
const state = {
  members: [
    { id: 'M1', fullname: 'สมาชิกหนึ่ง', funds: ['F1'], fundMemberships: [{ fundId: 'F1', status: 'active' }, { fundId: 'F1', status: 'active' }] },
    { id: 'M2', fullname: 'สมาชิกสอง', funds: ['F1'], fundMemberships: [{ fundId: 'F1', status: 'active' }] }
  ],
  funds: [{ id: 'F1', name: 'กองทุนหนึ่ง' }, { id: 'F2', name: 'กองทุนสอง' }],
  pays: [
    { id: 'P1', no: '0001', memberId: 'M1', fundId: 'F1', amount: 100, type: 'due', voided: false },
    { id: 'P2', no: '0001', memberId: 'M2', fundId: 'F1', amount: 50, type: 'due', voided: false },
    { id: 'P3', no: '0001', memberId: 'M2', fundId: 'F2', amount: 50, type: 'due', voided: false },
    { id: 'P4', no: '0002', memberId: 'M404', fundId: null, amount: 0, type: 'due', voided: false, _fundMapping: { status: 'missing' } },
    { id: 'D1', no: '0003', memberId: null, fundId: 'F2', amount: 25, type: 'donation', voided: false }
  ],
  claims: [{ id: 'C1', memberId: 'M404', fundId: 'F1', status: 'submitted' }],
  exps: [{ id: 'E1', claimId: 'C404', fundId: 'F1', amount: -10, voided: false }],
  _v70Counts: { v67_members: 2, v67_funds: 2, v67_member_funds: 3, v67_payments: 4, v67_claims: 1, v67_expenses: 1, v67_audit_events: 0 },
  _fundMappingDiagnostics: {}
};
const result = scan(state);
const codes = result.rows.map(x => x.code);
assert.ok(codes.includes('DUP_MEMBER_FUND'));
assert.ok(codes.includes('DUP_RECEIPT'), 'same receipt number in the same fund must be flagged');
assert.ok(!codes.includes('DUP_RECEIPT') || result.rows.filter(x => x.code === 'DUP_RECEIPT').every(x => x.detail.includes('กองทุนหนึ่ง')));
assert.ok(codes.includes('UNMAPPED_PAYMENT'));
assert.ok(codes.includes('ORPHAN_PAYMENT_MEMBER'));
assert.ok(codes.includes('ORPHAN_CLAIM_MEMBER'));
assert.ok(codes.includes('ORPHAN_EXPENSE_CLAIM'));
assert.ok(codes.includes('INVALID_EXPENSE_AMOUNT'));
assert.ok(!codes.includes('ORPHAN_PAYMENT_MEMBER') || !result.rows.some(x => x.recordId === 'D1' && x.code === 'ORPHAN_PAYMENT_MEMBER'), 'donations do not require a member reference');
assert.equal(result.sourceVerified, true);
assert.equal(result.summary.total, result.rows.length);

const noSource = scan({ members: [], funds: [], pays: [], claims: [], exps: [] });
assert.equal(noSource.sourceVerified, false);
assert.ok(noSource.rows.some(x => x.code === 'DATA_SOURCE'));
assert.match(source, /V\.integrity=function\(\)/);
assert.match(source, /Data Integrity Guardian/);
assert.match(source, /perm:'audit\.view'/);
console.log('Data Integrity Guardian regression: PASS');
console.log('Covered: duplicate member-fund links, fund-scoped receipt duplicates, unresolved mapping, orphan references, invalid amounts, and source coverage.');
