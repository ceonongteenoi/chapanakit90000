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

console.log('Fund mapping regression: PASS');
console.log('Covered: mapped, missing, unknown, invalid, diagnostic totals, source traceability, and no F1 fallback.');
