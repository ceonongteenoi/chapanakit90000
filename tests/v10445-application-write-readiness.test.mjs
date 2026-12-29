import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const sync=readFileSync(new URL('../supabase/functions/v70-sync/index.ts',import.meta.url),'utf8');
const start=html.indexOf('async function v70SyncRequest(command)');
const end=html.indexOf('async function v70SyncProbe()',start);
const transport=html.slice(start,end);
const gateStart=html.indexOf('// V104.44 — local applicant intake');
const gateEnd=html.indexOf('</script>',gateStart);
const gate=html.slice(gateStart,gateEnd);

test('V104.45 keeps application writes out of the browser transport',()=>{
  assert.ok(start>=0&&end>start,'v70SyncRequest source is present');
  assert.match(transport,/allowedEntities=new Set/);
  assert.doesNotMatch(transport,/allowedEntities=new Set\([^)]*['"]application['"]/);
  assert.ok(gate.includes('A.intake=localApplicantIntakeUnavailable'));
  assert.ok(gate.includes('A.wizSubmit=localApplicantIntakeUnavailable'));
});

test('V104.45 documents a caller-JWT write path and broad application payload risk',()=>{
  assert.match(sync,/entity === "application"/);
  assert.match(sync,/applicant_data/);
  assert.match(sync,/admin\.auth\.getUser\(token\)/);
  assert.match(sync,/userDb\.from\(table\)\.insert\(writePayload\)/);
  assert.match(sync,/userDb\.from\(table\)\.update\(writePayload\)/);
});

test('V104.45 does not treat generic Sync ledger as atomic business audit',()=>{
  assert.match(sync,/v70_sync_operations/);
  assert.match(sync,/ledger_finalize_pending/);
  assert.match(sync,/const userDb = createClient/);
});
