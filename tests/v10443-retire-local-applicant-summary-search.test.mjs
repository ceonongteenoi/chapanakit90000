import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('V104.43 V85 center no longer reads local applicant counts',()=>{
  const start=source.indexOf('V.v85center=function(){');
  const end=source.indexOf('\n};',start);
  const block=source.slice(start,end<0?start:end+3);
  assert.doesNotMatch(block,/S\.apps|const pending=|const draft=/);
  assert.doesNotMatch(block,/S\.apps|pending|draft/);
  assert.match(block,/เปิดกล่องใบสมัครแบบตรวจสอบสิทธิ์/);
});

test('V104.43 AI applicant questions fail closed instead of using browser state',()=>{
  const start=source.indexOf('function aiAnswer(q){');
  const end=source.indexOf('function ',start+20);
  const block=source.slice(start,end<0?start+5000:end);
  assert.doesNotMatch(block,/S\.apps/);
  assert.match(block,/ไม่สรุปจำนวนใบสมัครจากข้อมูลในอุปกรณ์/);
});

test('V104.43 dashboard application navigation carries no local pending badge',()=>{
  const start=source.indexOf('V.dashboard=function(){');
  const end=source.indexOf('};',start);
  const block=source.slice(start,end);
  assert.doesNotMatch(block,/S\.apps|badge:pending/);
  assert.match(block,/สรุปใบสมัครจากฐานข้อมูลที่ตรวจสอบสิทธิ์/);
});

test('V104.43 tambon rename only checks and moves member/fund records',()=>{
  const start=source.indexOf('A.v64SaveTambon=()=>');
  const end=source.indexOf('const inject=',start);
  const block=source.slice(start,end);
  assert.doesNotMatch(block,/S\.apps/);
  assert.match(block,/S\.members\.forEach/);
  assert.match(block,/S\.funds/);
});

test('V104.43 diagnostics do not count applicant records or applicant documents',()=>{
  const start=source.indexOf('const kb=(JSON.stringify(S).length/1024).toFixed(0);');
  const end=source.indexOf("return head('ตั้งค่าระบบ'",start);
  const block=source.slice(start,end);
  assert.ok(start>=0&&end>start);
  assert.doesNotMatch(block,/S\.apps|ใบสมัคร \+S\.apps/);
});

test('V104.43 inline scripts parse with line-level diagnostics',()=>{
  const scripts=[...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((m,i)=>({index:i,code:m[1]}))
    .filter(x=>x.code.trim()&&!x.code.trim().startsWith('{'));
  for(const item of scripts){
    try{new vm.Script(item.code);}
    catch(error){assert.fail('Inline script '+item.index+' syntax error: '+error.stack);}
  }
});
