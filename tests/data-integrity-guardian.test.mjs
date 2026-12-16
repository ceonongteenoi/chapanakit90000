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
  _v70Counts: Object.fromEntries(['v67_tambons','v67_funds','v67_members','v67_member_funds','v67_member_beneficiaries','v67_applications','v67_payments','v67_claims','v67_claim_beneficiaries','v67_expenses','v67_levy_rounds','v67_levy_items','v67_profiles','v67_notification_outbox','v67_audit_events','v67_app_settings','v70_donations'].map(k=>[k,0])),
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

assert.ok(codes.includes('RECEIPT_SCOPE_SCHEMA_MISMATCH'), 'the current global receipt uniqueness constraint must be disclosed as incompatible with per-fund numbering');

const relationshipChecks = scan({
  members: [
    { id: 'M1', fullname: 'สมาชิกหนึ่ง', fundMemberships: [{ fundId: 'F1', status: 'active' }] }
  ],
  funds: [{ id: 'F1', name: 'กองทุนหนึ่ง' }, { id: 'F2', name: 'กองทุนสอง' }],
  pays: [
    { id: 'PD1', type: 'due', memberId: 'M1', fundId: 'F1', amount: 50, voided: false },
    { id: 'PD2', type: 'due', memberId: 'M1', fundId: 'F2', amount: 50, voided: false },
    { id: 'PE1', type: 'entry', memberId: 'M1', fundId: 'F2', amount: 200, voided: false }
  ],
  claims: [{ id: 'C1', memberId: 'M1', fundId: 'F2', status: 'submitted' }],
  exps: [{ id: 'E1', claimId: 'C1', fundId: 'F1', amount: 10, voided: false }],
  _v70Counts: state._v70Counts,
  _fundMappingDiagnostics: {}
});
const relationshipCodes = relationshipChecks.rows.map(x => x.code);
assert.ok(relationshipCodes.includes('PAYMENT_WITHOUT_FUND_MEMBERSHIP'), 'annual dues must be tied to a member-fund relationship');
assert.ok(relationshipCodes.includes('CLAIM_WITHOUT_FUND_MEMBERSHIP'), 'claims must be tied to a member-fund relationship');
assert.ok(relationshipCodes.includes('EXPENSE_CLAIM_FUND_MISMATCH'), 'claim-linked expenses must use the claim fund');
assert.ok(!relationshipChecks.rows.some(x => x.code === 'PAYMENT_WITHOUT_FUND_MEMBERSHIP' && x.recordId === 'PD1'), 'valid annual dues must not be flagged');
assert.ok(!relationshipChecks.rows.some(x => x.code === 'PAYMENT_WITHOUT_FUND_MEMBERSHIP' && x.recordId === 'PE1'), 'entry fees must not be forced to require an existing membership');

const noSource = scan({ members: [], funds: [], pays: [], claims: [], exps: [] });
assert.equal(noSource.sourceVerified, false);
assert.ok(noSource.rows.some(x => x.code === 'DATA_SOURCE'));
const partialSource = scan({ ...state, _v70Counts: { v67_members: 2 } });
assert.equal(partialSource.sourceVerified, false, 'one table count must not imply complete source coverage');
const crossFundOnly = scan({ members: [], funds: [{id:'F1'},{id:'F2'}], pays: [
  {id:'A',no:'0001',fundId:'F1',amount:1}, {id:'B',no:'0001',fundId:'F2',amount:1}
], claims: [], exps: [], _v70Counts: state._v70Counts });
assert.ok(!crossFundOnly.rows.some(x => x.code === 'DUP_RECEIPT'), 'receipt numbers may repeat across different funds');
assert.match(source, /V\.integrity=function\(\)/);
assert.match(source, /Data Integrity Guardian/);
assert.match(source, /perm:'audit\.view'/);

const countStart = source.indexOf('// Lightweight diagnostics: HEAD + exact count; never download table rows.');
const countEnd = source.indexOf('async function load()', countStart);
assert.notEqual(countStart, -1, 'count adapter must use the hardened HEAD implementation');
assert.notEqual(countEnd, -1, 'count adapter source must be bounded');
const countAdapter = source.slice(countStart, countEnd);
assert.match(countAdapter, /method:'HEAD'/, 'row counts must not download records');
assert.doesNotMatch(countAdapter, /select=\\*/, 'count adapter must not request every column');
assert.match(countAdapter, /v67_profiles:'user_id'/, 'profile count must use its actual primary key');
assert.match(countAdapter, /v67_app_settings:'setting_key'/, 'settings count must use its actual primary key');
console.log('Data Integrity Guardian regression: PASS');
console.log('Covered: duplicate member-fund links, fund-scoped receipt duplicates, unresolved mapping, orphan references, invalid amounts, and source coverage.');
