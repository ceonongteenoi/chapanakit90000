import test from 'node:test';
import assert from 'node:assert/strict';
function ackRevision(job,provider,canonical){
 if(!job||!provider||!canonical) return {status:'retry',reason:'missing_state'};
 if(!Number.isSafeInteger(job.revision)||!Number.isSafeInteger(provider.revision)||!Number.isSafeInteger(canonical.revision)) return {status:'review',reason:'invalid_revision'};
 if(provider.revision!==job.revision) return {status:'retry',reason:'provider_not_at_job_revision'};
 if(canonical.revision<job.revision) return {status:'review',reason:'canonical_regression'};
 if(canonical.revision===job.revision) return {status:'acknowledged_revision',revision:job.revision,globally_current:true};
 return {status:'acknowledged_superseded_revision',revision:job.revision,latestRevision:canonical.revision,globally_current:false};
}
function nextJob(existing,canonical){const rev=canonical.revision;if(!Number.isSafeInteger(rev)||rev<1)throw Error('invalid_revision');if(existing.some(x=>x.revision===rev))return existing;if(existing.some(x=>Number.isSafeInteger(x.revision)&&x.revision>rev))return existing;return [...existing,{revision:rev,status:'pending'}];}
test('exact provider and canonical revision acknowledges current revision',()=>assert.deepEqual(ackRevision({revision:7},{revision:7},{revision:7}),{status:'acknowledged_revision',revision:7,globally_current:true}));
test('canonical advances after provider write; old job is acknowledged only as superseded',()=>assert.deepEqual(ackRevision({revision:7},{revision:7},{revision:8}),{status:'acknowledged_superseded_revision',revision:7,latestRevision:8,globally_current:false}));
test('superseded acknowledgement must not be reported as globally current',()=>assert.equal(ackRevision({revision:7},{revision:7},{revision:8}).globally_current,false));
test('new canonical revision gets a distinct pending job',()=>assert.deepEqual(nextJob([{revision:7,status:'done'}],{revision:8}),[{revision:7,status:'done'},{revision:8,status:'pending'}]));
test('enqueue for same revision is idempotent',()=>assert.equal(nextJob([{revision:8,status:'pending'}],{revision:8}).length,1));
test('duplicate stale delivery cannot replace newer pending job',()=>assert.deepEqual(nextJob([{revision:8,status:'pending'}],{revision:7}),[{revision:8,status:'pending'}]));
test('provider behind job remains retryable',()=>assert.deepEqual(ackRevision({revision:8},{revision:7},{revision:8}),{status:'retry',reason:'provider_not_at_job_revision'}));
test('canonical revision regression requires review',()=>assert.deepEqual(ackRevision({revision:8},{revision:8},{revision:7}),{status:'review',reason:'canonical_regression'}));
test('missing state cannot be acknowledged',()=>assert.deepEqual(ackRevision({revision:8},null,{revision:8}),{status:'retry',reason:'missing_state'}));
test('invalid revision cannot be acknowledged',()=>assert.deepEqual(ackRevision({revision:'8'},{revision:8},{revision:8}),{status:'review',reason:'invalid_revision'}));
test('late canonical update after old ack remains represented by a pending newer revision',()=>{let q=[{revision:7,status:'done'}];q=nextJob(q,{revision:8});assert.equal(q.find(x=>x.revision===8).status,'pending');});