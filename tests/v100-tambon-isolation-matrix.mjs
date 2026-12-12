import assert from 'node:assert/strict';
import fs from 'node:fs';

const matrix = JSON.parse(fs.readFileSync(new URL('../tests/fixtures/v100-tambon-access-matrix.json', import.meta.url), 'utf8'));
const expectedRoles = ['admin','auditor','collector','executive','member','registrar','treasurer'];
const expectedTambons = ['T1','T2','T3','T4'];
const expectedScenarios = ['same-tambon-read','cross-tambon-read','same-tambon-write','cross-tambon-write'];

assert.equal(matrix.version, 'V100.28');
assert.equal(matrix.status, 'policy-decisions-pending',
  'ห้ามเปิดทดสอบ RLS จริงจนกว่าจะมี policy decisions ที่ได้รับอนุมัติ');
assert.deepEqual([...matrix.roles].sort(), [...expectedRoles].sort());
assert.deepEqual([...matrix.tambons].sort(), [...expectedTambons].sort());
assert.deepEqual(matrix.scenarios.map(x => x.id).sort(), [...expectedScenarios].sort());
assert.equal(matrix.cases.length, 7 * 4 * 4, 'ต้องครอบคลุม 7 บทบาท × 4 ตำบล × 4 สถานการณ์');

const keys = new Set();
for (const item of matrix.cases) {
  assert.ok(expectedRoles.includes(item.role), 'พบ role ที่ไม่รู้จัก');
  assert.ok(expectedTambons.includes(item.homeTambon), 'พบ tambon placeholder ที่ไม่รู้จัก');
  assert.ok(expectedScenarios.includes(item.scenario), 'พบ scenario ที่ไม่รู้จัก');
  assert.equal(item.expected, 'PENDING_POLICY_REVIEW',
    'ห้ามกำหนด allow/deny เองก่อนเจ้าของนโยบายอนุมัติ');
  assert.ok(/^([a-z]+)-(T[1-4])-(same-tambon-read|cross-tambon-read|same-tambon-write|cross-tambon-write)$/.test(item.id),
    'case ID ต้องเป็น synthetic identifier');
  const key = [item.role,item.homeTambon,item.scenario].join('|');
  assert.ok(!keys.has(key), 'พบ test case ซ้ำ: '+key);
  keys.add(key);
}
assert.equal(keys.size, 112);
assert.equal(matrix.expectedDecision, 'PENDING_POLICY_REVIEW');

console.log('V100.28 isolation matrix integrity: PASS');
console.log('Coverage: 7 roles × 4 tambon placeholders × 4 read/write scenarios = 112 synthetic cases.');
console.log('BLOCKED: expected allow/deny decisions and live RLS behavior remain unapproved and untested.');
console.log('No Supabase connection, credentials, member data, or database writes are used.');
