import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy single-record decision and edit handlers fail closed after original definitions',()=>{
  for(const name of ['appApprove','appReject','appReturn','appEdit']){
    const original=source.indexOf('A.'+name+'=');
    const retired=source.lastIndexOf('A.'+name+'=legacyDecisionDisabled');
    assert.ok(original>=0,name+' original handler should remain auditable');
    assert.ok(retired>original,name+' must be overridden after original handler');
  }
});

test('legacy bulk approval fails closed and does not replace audited inbox',()=>{
  const original=source.indexOf('A.apBulkApprove=');
  const retired=source.lastIndexOf('A.apBulkApprove=legacyDecisionDisabled');
  assert.ok(original>=0);
  assert.ok(retired>original);
  assert.ok(source.includes('auditedApplicationsRoot'));
  assert.ok(source.includes('mountAuditedApplicationsPage'));
});

test('disabled decision handler explains local-only persistence risk',()=>{
  assert.ok(source.includes('ป้องกันการบันทึกผลเฉพาะในเครื่อง'));
  assert.ok(source.includes('บันทึก Audit บนเซิร์ฟเวอร์'));
});
