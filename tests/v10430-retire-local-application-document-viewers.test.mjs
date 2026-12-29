import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy local applicant document zoom is overridden with a fail-closed notice',()=>{
  const retired=source.lastIndexOf('A.docZoom=legacyApplicantDocumentDisabled');
  const original=source.indexOf('A.docZoom=');
  assert.ok(original>=0);
  assert.ok(retired>original);
});

test('application paper viewer is disabled while member paper remains delegated',()=>{
  const retired=source.lastIndexOf("if(d&&d.t==='a')return legacyApplicantDocumentDisabled()");
  assert.ok(retired>=0);
  assert.ok(source.includes('previousPaperHandler?previousPaperHandler(d):false'));
});

test('audited application inbox remains mounted and legacy print remains disabled',()=>{
  assert.ok(source.includes('auditedApplicationsRoot'));
  assert.ok(source.includes('mountAuditedApplicationsPage'));
  assert.ok(source.includes("A.appPrint=d=>{toast('การพิมพ์ใบสมัครเดิมถูกปิดไว้"));
  assert.ok(source.includes('ตรวจสอบสิทธิ์และบันทึก Audit บนเซิร์ฟเวอร์'));
});
