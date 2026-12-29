import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('member drawer no longer hydrates historical local application links',()=>{
  const section=between('function memberDrawer(id,tab){','function memberForm(id){');
  assert.doesNotMatch(section,/S\.apps|IDX\.a|app\.no|appView/);
  assert.match(section,/Historical local application-to-member links are retired/);
});

test('member self-service application tab is fail-closed without local applicant data',()=>{
  const section=between('V.portal=function(){','/* ===== shell ===== */');
  assert.doesNotMatch(section,/S\.apps|IDX\.a|cardSrc\(app\)|appPrint|app\.no|app\.data/);
  assert.match(section,/ประวัติใบสมัครยังไม่พร้อมให้แสดง/);
  assert.match(section,/ยังไม่ได้เปิดใช้งาน/);
});
