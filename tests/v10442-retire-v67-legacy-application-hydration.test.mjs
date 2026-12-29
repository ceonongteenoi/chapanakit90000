import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const adapter=source.slice(source.indexOf('const names=['),source.indexOf('return {load,counts,getLoadStatus}'));

test('V104.42 removes V67 applications from broad adapter reads and counts',()=>{
  assert.doesNotMatch(adapter,/v67_applications/);
  assert.doesNotMatch(adapter,/d\\.v67_applications/);
});

test('V104.42 preserves only an empty legacy compatibility collection',()=>{
  assert.match(adapter,/apps:\\[\\]/);
  assert.match(adapter,/app:0/);
});

test('audited application read remains separate and active',()=>{
  assert.match(source,/auditedApplicationsRoot/);
  assert.match(source,/mountAuditedApplicationsPage/);
  assert.match(source,/application-read-integration/);
});
