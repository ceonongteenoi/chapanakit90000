import assert from 'node:assert/strict';
import fs from 'node:fs';

const matrix = JSON.parse(fs.readFileSync(new URL('../tests/fixtures/v100-authorization-surface-matrix.json', import.meta.url), 'utf8'));
const roles = ['admin','auditor','collector','executive','member','registrar','treasurer'];
const scenarioIds = [
  'member-own-record-read',
  'member-other-record-read',
  'central-fund-read',
  'central-fund-write',
  'storage-own-document-read',
  'storage-other-document-read',
  'edge-function-member-action'
];
assert.equal(matrix.version, 'V100.30');
assert.equal(matrix.status, 'policy-decisions-pending');
assert.deepEqual([...matrix.roles].sort(), [...roles].sort());
assert.deepEqual(matrix.scenarios.map(x => x.id).sort(), [...scenarioIds].sort());
assert.equal(matrix.cases.length, 49, 'ต้องครอบคลุม 7 บทบาท × 7 authorization surfaces');
const seen = new Set();
for (const c of matrix.cases) {
  assert.ok(roles.includes(c.role), 'unknown role: '+c.role);
  assert.ok(scenarioIds.includes(c.id.slice(c.role.length + 1)), 'unknown scenario: '+c.id);
  assert.equal(c.expected, 'PENDING_POLICY_REVIEW', 'ห้ามเดาผล allow/deny ก่อนอนุมัตินโยบาย');
  assert.ok(['table','storage','edge-function'].includes(c.surface));
  assert.ok(['own-member','other-member','central-fund','authenticated-user'].includes(c.scope));
  const key = c.role+'|'+c.id;
  assert.ok(!seen.has(key), 'duplicate authorization case: '+key);
  seen.add(key);
}
for (const id of ['member-own-record-read','member-other-record-read','central-fund-read','central-fund-write','storage-own-document-read','storage-other-document-read','edge-function-member-action']) {
  assert.equal(matrix.cases.filter(c => c.id.endsWith(id)).length, 7, 'scenario must cover all roles: '+id);
}
console.log('V100.30 authorization surface matrix integrity: PASS');
console.log('Coverage: 7 roles × 7 cases = 49 synthetic authorization scenarios.');
console.log('Static integrity only; no Supabase credentials, requests, data reads or writes.');
console.log('Actual allow/deny decisions remain blocked pending owner approval and isolated staging tests.');
