import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('undo snapshots do not copy the legacy applicant collection',()=>{
  const section=between('function undoPush(label){','function undo(){');
  assert.match(section,/d:clone\(\{members:S\.members/);
  assert.doesNotMatch(section,/apps\s*:/);
  assert.doesNotMatch(section,/S\.apps/);
});

test('undo restores only the captured safe snapshot and leaves applicant state untouched',()=>{
  const section=between('function undo(){','function note(');
  assert.match(section,/Object\.assign\(S,u\.d\)/);
  assert.doesNotMatch(section,/S\.apps\s*=|apps\s*:/);
});

test('later relationship undo extension does not add applicant data',()=>{
  const section=between('// Add local relationship data to undo snapshots','// Add a modest link to the relationship center');
  assert.match(section,/baseUndoPush\(label\)/);
  assert.match(section,/memberLinks=clone\(S\.memberLinks\|\|\[\]\)/);
  assert.doesNotMatch(section,/apps|applicant_data/);
});
