import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('legacy V67 adapter does not request or map application rows',()=>{
  const adapter=source.slice(source.indexOf('const names=['),source.indexOf('return {load,counts,getLoadStatus}'));
  assert.doesNotMatch(adapter,/v67_applications/);
  assert.doesNotMatch(adapter,/d\\.v67_applications/);
  assert.match(adapter,/apps:\\[\\]/);
  assert.match(adapter,/app:0/);
});

test('audited inbox remains the active application read surface',()=>{
  assert.ok(source.includes('auditedApplicationsRoot'));
  assert.ok(source.includes('mountAuditedApplicationsPage'));
  assert.ok(source.includes('legacyApplicantDocumentDisabled'));
});
