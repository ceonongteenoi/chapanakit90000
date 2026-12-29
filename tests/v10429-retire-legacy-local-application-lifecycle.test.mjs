import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy withdraw and clone handlers are overridden after their local implementations',()=>{
  for(const name of ['appWithdraw','appClone']){
    const original=source.indexOf('A.'+name+'=');
    const retired=source.lastIndexOf('A.'+name+'=legacyApplicationLifecycleDisabled');
    assert.ok(original>=0,name+' original handler should remain identifiable');
    assert.ok(retired>original,name+' must be overridden after original handler');
  }
});

test('legacy lifecycle actions warn against local-only mutation and preserve audited inbox',()=>{
  assert.ok(source.includes('เปลี่ยนแปลงข้อมูลเฉพาะในเครื่อง'));
  assert.ok(source.includes('บันทึก Audit บนเซิร์ฟเวอร์'));
  assert.ok(source.includes('auditedApplicationsRoot'));
  assert.ok(source.includes('mountAuditedApplicationsPage'));
});

test('legacy application print remains fail-closed pending audited document access',()=>{
  const print=source.lastIndexOf("A.appPrint=d=>{toast('การพิมพ์ใบสมัครเดิมถูกปิดไว้");
  assert.ok(print>=0);
});
