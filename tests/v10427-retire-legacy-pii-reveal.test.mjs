import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('legacy applicant PII reveal is overridden by a fail-closed handler', () => {
  const original = source.indexOf("A.appReveal=d=>");
  const retired = source.lastIndexOf("A.appReveal=()=>toast('การเปิดเผยข้อมูลส่วนบุคคลแบบเดิมถูกปิดแล้ว");
  assert.ok(original >= 0, 'legacy handler remains identifiable for audit');
  assert.ok(retired > original, 'retirement override must execute after legacy handler');
  assert.ok(source.includes('ช่องทางอ่านข้อมูลที่ผ่านการตรวจสอบสิทธิ์และ Audit'));
});

test('legacy officer signature flow is overridden without disabling audited inbox', () => {
  const original = source.indexOf('A.officerSign=d=>');
  const retired = source.lastIndexOf("A.officerSign=()=>toast('การลงลายเซ็นในใบสมัครผ่านหน้าจอเดิมถูกปิดชั่วคราว");
  assert.ok(original >= 0);
  assert.ok(retired > original, 'retirement override must execute after legacy handler');
  assert.ok(source.includes('mountAuditedApplicationsPage'));
  assert.ok(source.includes('auditedApplicationsRoot'));
});
