import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const contract = JSON.parse(await readFile(
  new URL('./fixtures/v10084-edge-function-hardening-contracts.json', import.meta.url),
  'utf8',
));

test('V100.84 is contract-only and blocks live changes', () => {
  assert.equal(contract.scope, 'preview-contract-only');
  assert.equal(contract.productionAllowed, false);
  assert.equal(contract.supabaseMutationsAllowed, false);
  assert.equal(contract.realMemberDataAllowed, false);
  assert.equal(contract.implementationAllowed, false);
});

test('all five findings have explicit hardening contracts', () => {
  assert.deepEqual(
    contract.contracts.map(({ id }) => id),
    ['EF-01', 'EF-02', 'EF-03', 'EF-04', 'EF-05'],
  );
  for (const item of contract.contracts) {
    assert.ok(item.topic);
    assert.ok(Array.isArray(item.required) && item.required.length > 0);
  }
});

test('distributed limiter forbids unsafe production shortcuts', () => {
  const limiter = contract.contracts.find(({ id }) => id === 'EF-01');
  assert.ok(limiter.required.includes('shared-storage'));
  assert.ok(limiter.required.includes('atomic-update'));
  assert.ok(limiter.forbidden.includes('in-memory-production-counter'));
  assert.ok(limiter.forbidden.includes('raw-id-card-key'));
});

test('PIN counter contract explicitly rejects read-then-write', () => {
  const pin = contract.contracts.find(({ id }) => id === 'EF-02');
  assert.ok(pin.required.includes('single-atomic-operation'));
  assert.ok(pin.required.includes('parallel-attempt-tests'));
  assert.ok(pin.forbidden.includes('read-then-write-counter'));
});

test('request guards require size and content-type rejection contracts', () => {
  const body = contract.contracts.find(({ id }) => id === 'EF-03');
  const type = contract.contracts.find(({ id }) => id === 'EF-04');
  assert.ok(body.required.includes('stream-byte-limit-before-json-parse'));
  assert.ok(body.required.includes('oversize-413'));
  assert.ok(type.required.includes('unsupported-415'));
  assert.ok(type.required.includes('options-preflight'));
});

test('CORS contract requires exact allowlist and no wildcard', () => {
  const cors = contract.contracts.find(({ id }) => id === 'EF-05');
  assert.ok(cors.required.includes('exact-origin-match'));
  assert.ok(cors.required.includes('no-wildcard'));
  assert.ok(cors.required.includes('auth-independent'));
});

test('release gates and unresolved product decisions are visible', () => {
  assert.ok(contract.releaseGates.includes('isolated-concurrency-tests'));
  assert.ok(contract.releaseGates.includes('explicit-user-approval-before-supabase-write'));
  assert.ok(contract.unresolvedPolicy.includes('staff-password-minimum-length'));
  assert.ok(contract.unresolvedPolicy.includes('approved-cors-origins'));
});
