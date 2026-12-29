import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy KV sync never reads or writes the applicant archive',()=>{
  const start=source.indexOf('async function sbSync(mode)');
  const end=source.indexOf('\n{const s0=save;',start);
  assert.ok(start>=0&&end>start,'legacy KV sync function is present');
  const fn=source.slice(start,end);
  assert.match(fn,/for\(const k of Object\.keys\(S\)\)\{if\(k==='users'\|\|k==='apps'\)continue;/);
  assert.doesNotMatch(fn,/key=eq\.apps/);
  assert.match(fn,/select=key,rev/,'sync only enumerates keys and revisions before per-key reads');
});

test('legacy KV read fallback independently excludes applicant archive',()=>{
  const start=source.indexOf('async function loadLegacyKvReadOnly');
  const end=source.indexOf('async function loadProductionReadState',start);
  const fn=source.slice(start,end);
  assert.match(fn,/key=neq\.apps/);
  assert.doesNotMatch(fn,/new Set\(\[[^\]]*'apps'/);
});
