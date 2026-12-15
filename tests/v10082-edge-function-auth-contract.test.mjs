import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const contract = JSON.parse(await readFile(
  new URL('./fixtures/v10082-edge-function-auth-contract.json', import.meta.url),
  'utf8',
));

test('V100.82 is contract-only and cannot authorize production changes', () => {
  assert.equal(contract.scope, 'synthetic-contract-only');
  assert.equal(contract.productionAllowed, false);
  assert.equal(contract.supabaseMutationsAllowed, false);
  assert.equal(contract.realMemberDataAllowed, false);
});

test('both audited functions are covered', () => {
  assert.deepEqual(contract.functions, ['member-portal', 'admin-users']);
});

test('authorization contract has unique scenario IDs and 20 cases', () => {
  assert.equal(contract.scenarios.length, 20);
  const ids = contract.scenarios.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
});

test('contract includes authentication, authorization, abuse and privacy controls', () => {
  const cases = contract.scenarios.map(({ case: name }) => name).join(' | ');
  for (const required of [
    'missing credential',
    'expired JWT',
    'revoked member session',
    'another member record',
    'request payload',
    'cross-fund access',
    'PIN brute-force',
    'error path response',
    'audit event',
  ]) assert.ok(cases.includes(required), `missing scenario: ${required}`);
});

test('every scenario declares an expected outcome', () => {
  for (const scenario of contract.scenarios) {
    assert.ok(typeof scenario.expected === 'string' && scenario.expected.length > 0);
  }
});
