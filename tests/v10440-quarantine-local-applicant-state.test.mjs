import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('fresh demo seed does not generate local applicant records',()=>{
  const seed=between('function seed(){','const KEY=');
  assert.match(seed,/s\.apps=\[\];s\.counters\.app=0/);
  assert.doesNotMatch(seed,/const mkApp=|mkApp\(/);
  assert.doesNotMatch(seed,/ใบสมัครรอพิจารณา 9 รายการ/);
});

test('legacy browser applicant payloads are quarantined during load',()=>{
  const load=between('function load(){','function save(){');
  assert.match(load,/s\.apps=\[\];delete s\.applications/);
  assert.match(load,/m\.appId=null/);
  assert.doesNotMatch(load,/s\.applications\s*\)|s\.applications\s*\{/);
  assert.doesNotMatch(load,/s\.apps\)s\.apps\.forEach/);
});

test('legacy applicant migration from member status is retired',()=>{
  const load=between('function load(){','function save(){');
  assert.doesNotMatch(load,/status===['"]รออนุมัติ['"].*s\.apps\.push/);
  assert.doesNotMatch(load,/dataOf\(m\)/);
  assert.match(load,/s\.counters\.app=0/);
});
