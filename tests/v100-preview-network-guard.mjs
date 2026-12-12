import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('/* V100 Preview safety boundary: permit Auth and read-only queries; reject remote mutations. */');
const end = html.indexOf('</script>', start);
assert.ok(start >= 0 && end > start, 'ต้องพบ network guard ของ V100 Preview');
const guard = html.slice(start, end);

const checks = [
  [/const nativeFetch = window\.fetch\.bind\(window\)/, 'ต้องเก็บ native fetch ก่อนติดตั้ง guard'],
  [/window\.fetch = function\(input, init\)/, 'ต้องติดตั้ง guard ที่ fetch ส่วนกลาง'],
  [/\['POST','PUT','PATCH','DELETE'\]/, 'ต้องตรวจ HTTP mutation methods'],
  [/\/rest\/v1\//, 'ต้องปิด PostgREST writes'],
  [/\/storage\/v1\/object\//, 'ต้องปิด Storage object writes'],
  [/\/auth\/v1\/user/, 'ต้องปิด Auth user mutation'],
  [/v70-sync\|v67-user-admin/, 'ต้องปิด sync และ user-admin Edge Function writes'],
  [/V100 Preview ปิดการเขียนข้อมูลระยะไกล/, 'ต้องแจ้งเหตุผลเมื่อ Preview ปิด remote writes']
];
for (const [pattern, message] of checks) assert.match(guard, pattern, message);

// Guard coverage is intentionally narrow and must not be described as full backend security.
assert.match(guard, /legacyKvDisabled|/, 'guard source remains inspectable');
assert.ok(html.includes('ข้อมูลเดโมเก็บในเครื่องท่าน (localStorage)'), 'ต้องคงคำเตือนข้อมูลเดโมในเครื่อง');
assert.ok(html.includes('การเพิ่ม แก้ไข ลบ และอัปโหลดขึ้นฐานข้อมูลกลางถูกปิดไว้ในรุ่นนี้'), 'ต้องคงคำเตือน Preview read-only');

console.log('V100 Preview network-guard static checks: PASS');
console.log('Coverage: global fetch wrapper and explicit remote mutation blocks for PostgREST, Storage, Auth user, v70-sync and v67-user-admin.');
console.log('Limit: static source assertions only; does not execute browser requests or prove Edge Function/RLS authorization.');
