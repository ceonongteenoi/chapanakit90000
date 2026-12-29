import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=source.indexOf('// V104.44 — local applicant intake');
const end=source.indexOf('</script>',start);
const gate=source.slice(start,end);

test('V104.44 blocks local intake entry points until an audited submit API exists',()=>{
  assert.ok(start>=0&&end>start,'V104.44 gate is installed in the application script');
  for(const action of ['intake','intakeGeneral','wizSubmit','wizDraft','wizNext']){
    assert.ok(gate.includes('A.'+action+'=localApplicantIntakeUnavailable'),action+' is gated');
  }
  assert.ok(gate.includes('ตรวจสอบสิทธิ์และบันทึก Audit บนเซิร์ฟเวอร์'));
});

test('V104.44 gate cannot create or persist local applicant records',()=>{
  for(const forbidden of ['saveApp(','openIntake(','S.apps.push(']){
    assert.equal(gate.includes(forbidden),false,forbidden+' must not appear in the gate');
  }
  assert.ok(gate.includes('return false'));
});
