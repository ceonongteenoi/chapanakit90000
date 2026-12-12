import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const required = [
  'V.member360=function(){',
  'function member360List(){',
  'IN.member360Search=el=>',
  'CHG.m360Tambon=el=>',
  'CHG.m360Status=el=>',
  'A.member360Reset=()=>',
  'data-page="member360"',
  'data-act="memberView"',
  'memberDrawer(d.id,\'info\')',
  "['info','ข้อมูลส่วนตัว'],['fin','การเงิน'],['cov','ความคุ้มครอง'],['bene','ผู้รับผลประโยชน์'],['log','ประวัติ']",
  'v10035-fund-pulse',
  'v10035-member-grid',
  'prefers-reduced-motion:reduce',
  'เลขบัตรถูกปิดบัง'
];
for (const token of required) assert.ok(html.includes(token), 'missing V100.35 feature or privacy marker: ' + token);

const start = html.indexOf('/* ===== V100.35 Member 360°: read-only member overview ===== */');
const end = html.indexOf('/* ===== V74 Multi-Fund:', start);
assert.ok(start >= 0 && end > start, 'V100.35 member overview block must be bounded');
const feature = html.slice(start, end);
for (const forbidden of ['save(', 'fetch(', 'supabase.from(', 'localStorage.setItem(']) {
  assert.equal(feature.includes(forbidden), false, 'V100.35 feature must not write data: ' + forbidden);
}
assert.ok(feature.includes('mFilter()'), 'Member 360 must reuse existing member filters');
assert.ok(feature.includes('mask(m.idc)'), 'Member 360 must mask national ID');
assert.ok(feature.includes('fin(m)'), 'Member 360 must summarize member finance');

console.log('V100.35 checks passed: dashboard, Member 360, existing drawer tabs, masked ID and read-only feature boundary.');
