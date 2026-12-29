import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const inventory=readFileSync(new URL('../docs/V104.34-LEGACY-APPLICANT-CONSUMER-INVENTORY.md',import.meta.url),'utf8');

test('inventory explicitly records legacy applicant consumers and migration boundaries',()=>{
  for(const term of ['Member detail linkage','Legacy report/export and diagnostics','Pair / duplicate / relationship utilities','Document and print compatibility','hosted Auth/PostgREST/Edge integration tests']){
    assert.ok(inventory.includes(term),'inventory is missing: '+term);
  }
  assert.match(inventory,/No hosted Supabase calls/);
  assert.match(inventory,/not proof that every runtime route has been exercised/);
});

test('browser hydration remains detached from raw applicant payloads',()=>{
  const start=source.indexOf('const V67Adapter');
  const end=source.indexOf('async function v67LoadIntoState',start);
  assert.ok(start>=0&&end>start,'V67 adapter exists');
  const adapter=source.slice(start,end);
  assert.doesNotMatch(adapter,/applicant_data/);
});

test('retired applicant mutation and document handlers remain fail-closed',()=>{
  assert.match(source,/A\.appApprove=legacyDecisionDisabled/);
  assert.match(source,/A\.appReject=legacyDecisionDisabled/);
  assert.match(source,/A\.appWithdraw=legacyApplicationLifecycleDisabled/);
  assert.match(source,/A\.appClone=legacyApplicationLifecycleDisabled/);
  assert.match(source,/A\.docZoom=legacyApplicantDocumentDisabled/);
  assert.match(source,/if\(d&&d\.t==='a'\)return legacyApplicantDocumentDisabled\(\)/);
});
