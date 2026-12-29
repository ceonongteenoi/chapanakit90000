import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('application report no longer reads or exports browser applicant records',()=>{
  const section=between('function report(t){','V.reports=function');
  const branch=section.slice(section.indexOf("if(t==='apps')"),section.indexOf('\n  const r=S.funds'));
  assert.ok(branch.length>0,'application report branch exists');
  assert.doesNotMatch(branch,/S\.apps|who\(a\)|a\.data|applicant_data/);
  assert.match(branch,/audited server-side API/);
});

test('local duplicate review is fail-closed and does not inspect application records',()=>{
  const section=between('function duplicateReviewCenter(){','function pairSetup(){');
  assert.doesNotMatch(section,/S\.apps|applicant_data|a\.data|who\(a\)/);
  assert.match(section,/บริการฝั่งเซิร์ฟเวอร์ที่ตรวจสิทธิ์และบันทึก Audit/);
  assert.match(section,/ยังไม่มีการเปิดใช้งานบริการดังกล่าวบน Supabase/);
});

test('local alerts no longer enumerate pending applicant records',()=>{
  const section=between('function alertList(){','V.alerts=function');
  assert.doesNotMatch(section,/S\.apps|who\(a\)|a\.data/);
  assert.match(section,/Pending applications are intentionally omitted/);
});
