import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync('index.html', 'utf8');
const start = html.indexOf('/* ===== V100.39 Notification Center · synthetic preview only ===== */');
const end = html.indexOf('</script>', start);
assert.ok(start >= 0 && end > start, 'V100.39 module must exist inside the application script');
const module = html.slice(start, end);

for (const token of ['V.notifications=function()', "p:'notifications'", "perm:'audit.view'", 'IN.notificationSearch', 'CHG.notificationCategory', 'CHG.notificationSeverity', 'CHG.notificationRead', 'A.notificationReset', 'A.notificationDetail', 'A.notificationRead']) {
  assert.ok(module.includes(token), 'Missing notification feature: ' + token);
}
for (const category of ['applications', 'finance', 'documents', 'security', 'line']) {
  assert.ok(module.includes(category), 'Missing category: ' + category);
}
for (const severity of ['info', 'warning', 'critical']) {
  assert.ok(module.includes(severity), 'Missing severity: ' + severity);
}
assert.ok(module.includes('NTF-DEMO-'), 'Records must use demo identifiers');
assert.ok(module.includes('LINE-DEMO-'), 'LINE status must be mocked');
assert.ok(module.includes('window.__V10039_NOTIFICATION_QA__'), 'QA contract must be exposed');
for (const forbidden of ['localStorage', 'sessionStorage', 'fetch(', 'XMLHttpRequest', 'navigator.sendBeacon', 'S.members', 'S.apps', 'S.pays', 'S.exps', 'supabase.from(', 'access_token', 'phone']) {
  assert.ok(!module.toLowerCase().includes(forbidden.toLowerCase()), 'Forbidden live-data/network/persistence reference: ' + forbidden);
}
assert.ok(module.includes('ไม่มีการส่งข้อความจริง'), 'UI must clearly disclose no real message sending');
assert.ok(module.includes('ไม่มี API call'), 'UI must disclose no API calls');
console.log('V100.39 notification center static boundary checks passed.');
