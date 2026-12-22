import test from 'node:test';
import assert from 'node:assert/strict';

function createQueue() {
  return {
    jobs: new Map(),
    audit: [],
    now: 1000,
    nextId: 1,
  };
}
function enqueue(q, {operationId, userId, revision, kind='auth_metadata_sync'}) {
  const existing=[...q.jobs.values()].find(j=>j.operationId===operationId && j.kind===kind);
  if(existing) return existing;
  const job={id:'job-'+q.nextId++,operationId,userId,revision,kind,status:'pending',attempts:0,createdAt:q.now,updatedAt:q.now,completedAt:null,lastErrorCode:null};
  q.jobs.set(job.id,job); return job;
}
function safeErrorCode(value) {
  return ['auth_unavailable','rate_limited','profile_missing','lease_lost','unknown'].includes(value)?value:'unknown';
}
function finish(q,id,{success,errorCode}={}) {
  const j=q.jobs.get(id); if(!j) throw Error('job_missing');
  if(j.status==='done'||j.status==='dead') return j;
  j.updatedAt=q.now;
  if(success){j.status='done';j.completedAt=q.now;j.lastErrorCode=null;}
  else {j.status=j.attempts>=3?'dead':'retry';j.lastErrorCode=safeErrorCode(errorCode);}
  return j;
}
function metrics(q) {
  const all=[...q.jobs.values()];
  const counts={pending:0,retry:0,leased:0,done:0,dead:0};
  for(const j of all) counts[j.status]=(counts[j.status]||0)+1;
  const oldest=all.filter(j=>['pending','retry','leased'].includes(j.status)).reduce((v,j)=>Math.max(v,q.now-j.createdAt),0);
  return {counts,total:all.length,oldestPendingAgeMs:oldest,deadLetterRate:all.length?counts.dead/all.length:0};
}
test('enqueue is idempotent per operation and job kind',()=>{
 const q=createQueue(); const a=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); const b=enqueue(q,{operationId:'op1',userId:'u1',revision:2});
 assert.equal(a.id,b.id); assert.equal(q.jobs.size,1);
});
test('distinct job kinds for same operation remain independently traceable',()=>{
 const q=createQueue(); enqueue(q,{operationId:'op1',userId:'u1',revision:2}); enqueue(q,{operationId:'op1',userId:'u1',revision:2,kind:'session_revoke'});
 assert.equal(q.jobs.size,2);
});
test('metrics expose state counts and oldest pending age',()=>{
 const q=createQueue(); enqueue(q,{operationId:'op1',userId:'u1',revision:2}); q.now=3500;
 const m=metrics(q); assert.equal(m.counts.pending,1); assert.equal(m.oldestPendingAgeMs,2500);
});
test('dead-letter rate is measurable without exposing user identifiers',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'sensitive-user-id',revision:2}); j.status='dead';
 const m=metrics(q); assert.equal(m.deadLetterRate,1); assert.equal(JSON.stringify(m).includes('sensitive-user-id'),false);
});
test('error telemetry uses bounded allowlisted codes, not raw provider messages',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); j.attempts=1;
 finish(q,j.id,{success:false,errorCode:'access_token=secret'});
 assert.equal(j.lastErrorCode,'unknown'); assert.equal(JSON.stringify(j).includes('secret'),false);
});
test('completion timestamp is recorded and terminal completion is immutable',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); finish(q,j.id,{success:true}); q.now+=500; finish(q,j.id,{success:false,errorCode:'auth_unavailable'});
 assert.equal(j.status,'done'); assert.equal(j.completedAt,1000);
});
test('dead-letter job is visible and not silently retried',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); j.attempts=3; finish(q,j.id,{success:false,errorCode:'rate_limited'});
 assert.equal(j.status,'dead'); assert.equal(metrics(q).counts.dead,1);
});
test('manual replay creates a new traceable attempt only through explicit replay key',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); j.status='dead';
 const replay=enqueue(q,{operationId:'op1-replay-1',userId:'u1',revision:2});
 assert.notEqual(replay.id,j.id); assert.equal(replay.status,'pending'); assert.equal(q.jobs.size,2);
});
test('queue records preserve operation linkage and revision for diagnosis',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op9',userId:'u9',revision:12});
 assert.equal(j.operationId,'op9'); assert.equal(j.revision,12);
});
test('unsupported states are not silently counted as healthy',()=>{
 const q=createQueue(); const j=enqueue(q,{operationId:'op1',userId:'u1',revision:2}); j.status='corrupt';
 const m=metrics(q); assert.equal(m.counts.corrupt,1); assert.equal(m.total,1);
});
