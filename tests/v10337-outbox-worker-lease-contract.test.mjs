import test from 'node:test';
import assert from 'node:assert/strict';

function setup() {
  return {
    now: 1000,
    profiles: new Map([['u1',{role:'member',active:true,revision:4}]]),
    metadata: new Map([['u1',{role:'admin',revision:2}]]),
    jobs: [{id:'j1',userId:'u1',status:'pending',attempts:0,availableAt:1000,leaseOwner:null,leaseToken:null,leaseUntil:0}],
    maxAttempts: 3,
  };
}
function claim(s, worker, leaseMs=100) {
  const j=s.jobs.find(x => (x.status==='pending'||x.status==='retry'||(x.status==='leased'&&x.leaseUntil<=s.now)) && x.availableAt<=s.now && x.attempts<s.maxAttempts);
  if (!j) return null;
  j.status='leased'; j.leaseOwner=worker; j.leaseToken=worker+'-'+(j.attempts+1)+'-'+s.now;
  j.leaseUntil=s.now+leaseMs; j.attempts++;
  return {id:j.id,token:j.leaseToken};
}
function process(s, worker, claimResult, {fail=false}={}) {
  const j=s.jobs.find(x=>x.id===claimResult?.id);
  if (!j || j.status!=='leased' || j.leaseOwner!==worker || j.leaseToken!==claimResult.token || j.leaseUntil<=s.now) throw Error('lease_lost');
  if (fail) {
    j.status=j.attempts>=s.maxAttempts?'dead':'retry';
    j.availableAt=s.now+Math.min(1000*(2**(j.attempts-1)),8000);
    j.lastError='auth_api_unavailable'; j.leaseOwner=null; j.leaseToken=null; j.leaseUntil=0;
    return;
  }
  const p=s.profiles.get(j.userId);
  if (!p) { j.status='dead'; j.lastError='profile_missing'; return; }
  const current=s.metadata.get(j.userId);
  if (!current || current.revision<=p.revision) s.metadata.set(j.userId,{role:p.role,revision:p.revision});
  j.status='done'; j.leaseOwner=null; j.leaseToken=null; j.leaseUntil=0; j.lastError=null;
}
test('only one worker claims a pending job',()=>{
 const s=setup(); const a=claim(s,'worker-a'); const b=claim(s,'worker-b');
 assert.ok(a); assert.equal(b,null);
});
test('unexpired lease prevents another worker from taking the job',()=>{
 const s=setup(); claim(s,'worker-a'); s.now+=50; assert.equal(claim(s,'worker-b'),null);
});
test('expired lease can be reclaimed with a new fencing token',()=>{
 const s=setup(); const a=claim(s,'worker-a',20); s.now+=21; const b=claim(s,'worker-b',20);
 assert.ok(b); assert.notEqual(a.token,b.token);
 assert.throws(()=>process(s,'worker-a',a),/lease_lost/);
});
test('only current lease owner can acknowledge completion',()=>{
 const s=setup(); const a=claim(s,'worker-a'); assert.throws(()=>process(s,'worker-b',a),/lease_lost/);
 process(s,'worker-a',a); assert.equal(s.jobs[0].status,'done');
});
test('retry uses bounded exponential backoff and releases lease',()=>{
 const s=setup(); const a=claim(s,'worker-a'); process(s,'worker-a',a,{fail:true});
 assert.equal(s.jobs[0].status,'retry'); assert.equal(s.jobs[0].availableAt,2000); assert.equal(s.jobs[0].leaseToken,null);
 assert.equal(claim(s,'worker-b'),null); s.now=2000; assert.ok(claim(s,'worker-b'));
});
test('job moves to dead state after maximum attempts',()=>{
 const s=setup();
 for(let n=0;n<3;n++){ const c=claim(s,'worker-'+n); assert.ok(c); process(s,'worker-'+n,c,{fail:true}); s.now=s.jobs[0].availableAt; }
 assert.equal(s.jobs[0].status,'dead'); assert.equal(claim(s,'worker-final'),null);
});
test('worker reads latest canonical profile rather than stale event payload',()=>{
 const s=setup(); s.profiles.set('u1',{role:'auditor',active:false,revision:9});
 const c=claim(s,'worker-a'); process(s,'worker-a',c);
 assert.deepEqual(s.metadata.get('u1'),{role:'auditor',revision:9});
});
test('older job cannot overwrite metadata already reconciled to a newer revision',()=>{
 const s=setup(); s.metadata.set('u1',{role:'registrar',revision:10});
 const c=claim(s,'worker-a'); process(s,'worker-a',c);
 assert.deepEqual(s.metadata.get('u1'),{role:'registrar',revision:10});
});
test('missing canonical profile is dead-lettered rather than guessed',()=>{
 const s=setup(); s.profiles.delete('u1'); const c=claim(s,'worker-a'); process(s,'worker-a',c);
 assert.equal(s.jobs[0].status,'dead'); assert.equal(s.jobs[0].lastError,'profile_missing');
});
test('duplicate delivery after completion is harmless',()=>{
 const s=setup(); const c=claim(s,'worker-a'); process(s,'worker-a',c);
 assert.equal(claim(s,'worker-b'),null); assert.equal(s.jobs[0].status,'done');
});
