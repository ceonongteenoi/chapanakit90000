import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const block=source.split('<script id="v10441-retire-local-pair-and-relationship-writes">')[1]?.split('</script>')[0]||'';

test('V104.41 fail-closes local pair enrollment actions',()=>{
  assert.ok(block.includes('A.intakePair='));
  assert.ok(block.includes('A.pairStart='));
  assert.match(block,/A\.intakePair=\(\)=>notice/);
  assert.match(block,/A\.pairStart=\(\)=>notice/);
  assert.doesNotMatch(block,/saveApp\(|S\.apps\.push|pairFlow\s*=/);
});

test('V104.41 fail-closes local member relationship and beneficiary writes',()=>{
  for(const action of ['memberRelAdd','memberRelSave','intakeBeneficiary','beneLinkExisting','beneNewPerson']){
    assert.ok(block.includes('A.'+action+'='),'missing guard for '+action);
  }
  assert.doesNotMatch(block,/S\.memberLinks\.push|audit\(|save\(\)/);
});

test('V104.41 does not present device-local relationship graph as verified',()=>{
  assert.match(block,/ไม่แสดงความสัมพันธ์จากข้อมูลในอุปกรณ์/);
  assert.match(block,/ฐานข้อมูลกลาง/);
});
