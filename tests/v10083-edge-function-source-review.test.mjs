import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const review = JSON.parse(await readFile(
  new URL('./fixtures/v10083-edge-function-source-review.json', import.meta.url),
  'utf8',
));

test('V100.83 remains read-only and blocks production changes', () => {
  assert.equal(review.scope, 'read-only-source-review');
  assert.equal(review.productionAllowed, false);
  assert.equal(review.supabaseMutationsAllowed, false);
  assert.equal(review.realMemberDataAllowed, false);
});

test('review is pinned to the audited deployed function versions', () => {
  assert.deepEqual(
    review.functions.map(({ slug, version, verifyJwt }) => ({ slug, version, verifyJwt })),
    [
      { slug: 'member-portal', version: 8, verifyJwt: false },
      { slug: 'admin-users', version: 5, verifyJwt: false },
    ],
  );
});

test('all seven source findings have unique IDs and remediation', () => {
  assert.equal(review.findings.length, 7);
  const ids = review.findings.map(({ id }) => id);
  assert.equal(new Set(ids).size, ids.length);
  for (const finding of review.findings) {
    assert.ok(finding.topic);
    assert.ok(finding.status);
    assert.ok(finding.remediation);
  }
});

test('high-priority findings cover PIN concurrency and distributed rate limiting', () => {
  const high = review.findings.filter(({ severity }) => severity === 'high');
  assert.deepEqual(high.map(({ id }) => id).sort(), ['EF-01', 'EF-02']);
});

test('existing authentication controls are recorded without claiming full security', () => {
  assert.ok(review.existingControls.some((x) => x.includes('getUser')));
  assert.ok(review.existingControls.some((x) => x.includes('PBKDF2')));
  assert.ok(review.existingControls.some((x) => x.includes('idle timeout')));
});
