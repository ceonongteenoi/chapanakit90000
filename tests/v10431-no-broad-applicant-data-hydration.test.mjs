import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('normalized application query excludes raw applicant_data',()=>{
  const selectLine=source.split('\n').find(line=>line.includes('v67_applications:'));
  assert.ok(selectLine,'application select allowlist exists');
  assert.ok(!selectLine.includes('applicant_data'),'raw applicant_data must not be selected into browser');
});

test('normalized application mapper does not read raw applicant_data',()=>{
  assert.ok(!source.includes('a.applicant_data'),'application mapper must not hydrate raw applicant_data');
  assert.ok(source.includes("channel:'paper'"));
  assert.ok(source.includes("data:{prefix:'',first:'',last:'',tambon:'',funds:[]}"));
});

test('audited inbox remains the active application read surface',()=>{
  assert.ok(source.includes('auditedApplicationsRoot'));
  assert.ok(source.includes('mountAuditedApplicationsPage'));
  assert.ok(source.includes('legacyApplicantDocumentDisabled'));
});
