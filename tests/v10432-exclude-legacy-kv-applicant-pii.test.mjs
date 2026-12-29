import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy Admin KV fallback excludes the applicant archive at the request boundary',()=>{
  const fn=source.slice(source.indexOf('function loadLegacyKvReadOnly'),source.indexOf('async function loadProductionReadState'));
  assert.ok(fn.includes('key=neq.apps'),'KV query must exclude the apps row before data reaches the browser');
  assert.ok(!fn.includes("'apps'"),'apps must not be in the legacy fallback allowlist, array validation, or required keys');
  assert.ok(fn.includes("for(const key of ['funds','members'])"),'required legacy business datasets remain validated');
});

test('defaults still initializes an empty compatibility apps array',()=>{
  const start=source.indexOf('function defaults(');
  const end=source.indexOf('\nfunction load()',start);
  const fn=source.slice(start,end);
  assert.ok(fn.includes("'users','members','apps','pays'"),'runtime state keeps an empty apps collection for compatibility');
});

test('legacy fallback preserves unrelated allowed datasets and read-only guard',()=>{
  const start=source.indexOf('function loadLegacyKvReadOnly');
  const end=source.indexOf('async function loadProductionReadState',start);
  const fn=source.slice(start,end);
  for(const key of ['funds','members','pays','exps','claims','levies','audit','notes','views']) assert.ok(fn.includes("'"+key+"'"),key+' remains available');
  assert.ok(fn.includes('next._legacyKvReadOnly=true'));
});
