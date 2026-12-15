import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateSameIdentityDuplicates,
  planPerFundSubmission
} from './v10069-model-b-policy.mjs';

const actor = {
  userId: 'synthetic-user-001',
  active: true,
  canCreateApplications: true,
  tambonId: 'synthetic-tambon-a',
  explicitFundGrants: ['synthetic-central-fund', 'synthetic-lad-fund']
};
const funds = [
  { id: 'synthetic-local-a', code: 'LOCAL_A', active: true, tambonId: 'synthetic-tambon-a' },
  { id: 'synthetic-local-b', code: 'LOCAL_B', active: true, tambonId: 'synthetic-tambon-a' },
  { id: 'synthetic-central-fund', code: 'CENTRAL', active: true, isCentral: true },
  { id: 'synthetic-lad-fund', code: 'LAD_BUA_KHAO', active: true },
  { id: 'synthetic-ban-lao', code: 'BAN_LAO', active: true, tambonId: 'synthetic-tambon-a' },
  { id: 'synthetic-pa-faek', code: 'PA_FAEK', active: false, tambonId: 'synthetic-tambon-a' }
];
const identityFingerprint = 'synthetic-hmac-fingerprint-only';
const existing = (fundId, status) => ({
  identityFingerprint, fundId, status
});
const plan = (selectedFundIds, rows = [], overrides = {}) => planPerFundSubmission({
  selectedFundIds, funds, actor, identityFingerprint,
  existingApplications: rows,
  ...overrides
});

test('one selected eligible fund creates exactly one per-fund application plan', () => {
  const result = plan(['synthetic-local-a']);
  assert.equal(result.ok, true);
  assert.deepEqual(result.applications.map(x => x.fundId), ['synthetic-local-a']);
  assert.equal(result.applications[0].initialStatus, 'submitted');
});

test('multi-fund request creates one independent application per selected fund', () => {
  const result = plan(['synthetic-local-a', 'synthetic-local-b', 'synthetic-central-fund']);
  assert.equal(result.ok, true);
  assert.equal(result.applications.length, 3);
  assert.equal(new Set(result.applications.map(x => x.fundId)).size, 3);
  assert.ok(result.applications.every(x => x.independentLifecycle === true));
});

test('same-fund submitted, under_review, approved block reapplication', () => {
  for (const status of ['submitted', 'under_review', 'approved']) {
    const result = evaluateSameIdentityDuplicates({
      identityFingerprint, fundId: 'synthetic-local-a',
      existingApplications: [existing('synthetic-local-a', status)]
    });
    assert.equal(result.allowed, false, status);
  }
});

test('same-fund draft, rejected, cancelled allow reapplication', () => {
  for (const status of ['draft', 'rejected', 'cancelled']) {
    const result = evaluateSameIdentityDuplicates({
      identityFingerprint, fundId: 'synthetic-local-a',
      existingApplications: [existing('synthetic-local-a', status)]
    });
    assert.equal(result.allowed, true, status);
  }
});

test('unknown, null, malformed and future statuses fail closed', () => {
  for (const status of ['pending', null, '', 'future_status']) {
    const result = evaluateSameIdentityDuplicates({
      identityFingerprint, fundId: 'synthetic-local-a',
      existingApplications: [existing('synthetic-local-a', status)]
    });
    assert.equal(result.allowed, false, String(status));
  }
});

test('cross-fund match warns but does not block', () => {
  const result = evaluateSameIdentityDuplicates({
    identityFingerprint, fundId: 'synthetic-local-a',
    existingApplications: [existing('synthetic-local-b', 'approved')]
  });
  assert.equal(result.allowed, true);
  assert.equal(result.warnings.length, 1);
});

test('ambiguous historical fund fails closed', () => {
  const result = evaluateSameIdentityDuplicates({
    identityFingerprint, fundId: 'synthetic-local-a',
    existingApplications: [existing(null, 'rejected')]
  });
  assert.equal(result.allowed, false);
  assert.equal(result.errors[0].code, 'AMBIGUOUS_LEGACY_FUND');
});

test('one blocked fund rejects the entire multi-fund submission', () => {
  const result = plan(
    ['synthetic-local-a', 'synthetic-local-b'],
    [existing('synthetic-local-b', 'under_review')]
  );
  assert.equal(result.ok, false);
  assert.deepEqual(result.applications, []);
  assert.ok(result.errors.some(x => x.fundId === 'synthetic-local-b'));
});

test('unauthorized, inactive, supplementary and out-of-tambon funds reject all', () => {
  for (const fundId of ['synthetic-ban-lao', 'synthetic-pa-faek', 'synthetic-central-without-grant', 'synthetic-local-outside']) {
    const extraFunds = [
      ...funds,
      { id: 'synthetic-central-without-grant', code: 'CENTRAL', active: true, isCentral: true },
      { id: 'synthetic-local-outside', code: 'LOCAL_B', active: true, tambonId: 'synthetic-tambon-other' }
    ];
    const result = plan([ 'synthetic-local-a', fundId ], [], { funds: extraFunds });
    assert.equal(result.ok, false, fundId);
    assert.deepEqual(result.applications, [], fundId);
  }
});

test('central and Lad Bua Khao require explicit account grants', () => {
  const ungrantedActor = { ...actor, explicitFundGrants: [] };
  for (const fundId of ['synthetic-central-fund', 'synthetic-lad-fund']) {
    const result = plan([fundId], [], { actor: ungrantedActor });
    assert.equal(result.ok, false, fundId);
    assert.equal(result.errors[0].code, 'EXPLICIT_GRANT_REQUIRED');
  }
});

test('duplicate fund selection in one request is rejected', () => {
  const result = plan(['synthetic-local-a', 'synthetic-local-a']);
  assert.equal(result.ok, false);
  assert.deepEqual(result.applications, []);
});

test('inactive actor is rejected', () => {
  const result = plan(['synthetic-local-a'], [], { actor: { ...actor, active: false } });
  assert.equal(result.ok, false);
});

test('application creation requires a trusted create permission', () => {
  for (const canCreateApplications of [false, undefined]) {
    const result = plan(['synthetic-local-a'], [], { actor: { ...actor, canCreateApplications } });
    assert.equal(result.ok, false);
    assert.equal(result.errors[0].code, 'APPLICATION_CREATE_PERMISSION_REQUIRED');
  }
});

test('unrelated identity records do not affect the request', () => {
  const result = plan(['synthetic-local-a'], [{
    identityFingerprint: 'different-synthetic-fingerprint',
    fundId: 'synthetic-local-a',
    status: 'approved'
  }]);
  assert.equal(result.ok, true);
});
