import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('/* V100 Preview safety boundary: permit Auth and read-only queries; reject remote mutations. */');
const end = html.indexOf('</script>', start);
assert.ok(start >= 0 && end > start, 'ต้องพบ network guard ของ V100 Preview');
const guard = html.slice(start, end);

assert.ok(guard.includes('window.fetch = function(input, init)'), 'ต้องติดตั้ง guard ที่ fetch ส่วนกลาง');
assert.ok(guard.includes("['POST','PUT','PATCH','DELETE']"), 'ต้องตรวจ HTTP mutation methods');
assert.ok(guard.includes('rest') && guard.includes('PostgREST INSERT'), 'ต้องปิด PostgREST writes');
assert.ok(guard.includes('storage') && guard.includes('Storage'), 'ต้องปิด Storage object writes');
assert.ok(guard.includes('/auth/') && guard.includes('Auth User'), 'ต้องปิด Auth user mutation');
assert.ok(guard.includes('v70-sync|v67-user-admin'), 'ต้องปิด sync และ user-admin Edge Function writes');
assert.ok(guard.includes('V100 Preview ปิดการเขียนข้อมูลระยะไกล'), 'ต้องแจ้งเหตุผลเมื่อ Preview ปิด remote writes');

// Guard coverage is intentionally narrow and must not be described as full backend security.
assert.ok(html.includes('ข้อมูลเดโมเก็บในเครื่องท่าน (localStorage)'), 'ต้องคงคำเตือนข้อมูลเดโมในเครื่อง');
assert.ok(html.includes('การเพิ่ม แก้ไข ลบ และอัปโหลดขึ้นฐานข้อมูลกลางถูกปิดไว้ในรุ่นนี้'), 'ต้องคงคำเตือน Preview read-only');

console.log('V100 Preview network-guard static checks: PASS');
console.log('Coverage: global fetch wrapper and explicit remote mutation blocks for PostgREST, Storage, Auth user, v70-sync and v67-user-admin.');
console.log('Limit: static source assertions only; does not execute browser requests or prove Edge Function/RLS authorization.');
