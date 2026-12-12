import assert from 'node:assert/strict';
import fs from 'node:fs';

const fixture = JSON.parse(fs.readFileSync(new URL('./fixtures/v100-storage-two-account-matrix.json', import.meta.url), 'utf8'));
assert.equal(fixture.version, 'V100.32');
assert.equal(fixture.accounts.length, 2);
assert.deepEqual(fixture.accounts.map(x => x.id), ['account_a','account_b']);
assert.equal(fixture.cases.length, 16);
assert.equal(new Set(fixture.cases.map(x => x.id)).size, fixture.cases.length);
assert.ok(fixture.cases.every(x => x.expected === 'PENDING_POLICY_REVIEW'));
for (const id of ['a-own-read','a-other-read','a-other-write','b-own-read','b-other-read','b-other-write',
  'anonymous-read','anonymous-write','forged-path-read','forged-path-write','path-traversal-read',
  'wrong-bucket-read','public-bucket-read','cross-tambon-read']) {
  assert.ok(fixture.cases.some(x => x.id === id), 'missing scenario: ' + id);
}
assert.ok(fixture.notice.includes('Synthetic'));
console.log('V100.32 two-account Storage matrix integrity: PASS');
console.log('Coverage: 2 synthetic accounts × 16 ownership/auth/path scenarios.');
console.log('All access decisions remain PENDING_POLICY_REVIEW; this test does not contact Supabase Storage.');
