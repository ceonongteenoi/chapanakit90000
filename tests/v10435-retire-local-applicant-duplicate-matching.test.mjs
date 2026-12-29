import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('application screening no longer reads pending applicant PII from local S.apps',()=>{
  const section=between('function screen(d,exId,pairMode){','/* ===== auth ===== */');
  assert.doesNotMatch(section,/S\.apps|appDup|who\(a\)/);
  assert.match(section,/memberDup/);
  assert.match(section,/cross-application duplicate checks belong to the audited server boundary/);
});

test('application preflight checks existing members only; pending applications remain server-owned',()=>{
  const section=between('function validate(d,','function saveApp(status)');
  assert.doesNotMatch(section,/S\.apps|appHit/);
  assert.match(section,/memberHit/);
});

test('pair local duplicate helper and name-match warning do not inspect applicant records',()=>{
  assert.match(source,/function localIdDuplicate\(id\)\{return S\.members\.some\(m=>m\.idc&&m\.idc===id\)\}/);
  const section=between('// Name matches are warnings only.','function addFundLookup()');
  assert.doesNotMatch(section,/S\.apps|appHits|who\(a\)/);
});

test('browser duplicate review collects member records only',()=>{
  const section=between('function collectCases(){','const cases=[];');
  assert.match(section,/S\.members/);
  assert.doesNotMatch(section,/S\.apps|applicant_data|a\.data/);
});
