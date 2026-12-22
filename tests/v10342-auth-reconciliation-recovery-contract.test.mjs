import test from 'node:test';
import assert from 'node:assert/strict';

function setup(){
  return {
    profile:{role:'registrar',active:true,revision:2},
    auth:{appRole:'admin',active:true,sessionRevoked:false},
    job:{revision:1,state:'pending',attempts:0,lease:null},
    audit:[]
  };
}
function reconcile(s,{latestRevision,providerFails=false,hasTargetJwt=true}={}){
  if(s.job.state!=='pending'&&s.job.state!=='retry') throw Error('job_not_claimable');
  if(s.job.revision<latestRevision){s.job.revision=latestRevision;}
  s.job.attempts++;
  if(providerFails){s.job.state='retry';s.job.lastError='provider_unavailable';return {status:'retry_pending'};}
  s.auth.appRole=s.profile.role;
  s.auth.active=s.profile.active;
  if(!s.profile.active){
    if(hasTargetJwt){s.auth.sessionRevoked=true;}
    else {s.auth.sessionRevoked=false;}
  }
  s.job.state='completed';
  s.audit.push({kind:'auth_reconciled',revision:s.job.revision});
  return {status:'completed',sessionRevocation:!s.profile.active?(hasTargetJwt?'confirmed':'unavailable'):'not_required'};
}
function authorize(s,claims){
  return s.profile.active&&s.profile.role==='admin'&&claims.sub==='actor';
}

test('reconciliation uses latest canonical profile rather than stale job payload',()=>{
 const s=setup(); s.profile={role:'member',active:true,revision:3};
 const r=reconcile(s,{latestRevision:3});
 assert.equal(s.auth.appRole,'member'); assert.equal(s.job.revision,3); assert.equal(r.status,'completed');
});
test('provider failure remains retryable and is not reported complete',()=>{
 const s=setup(); const r=reconcile(s,{latestRevision:2,providerFails:true});
 assert.equal(r.status,'retry_pending'); assert.equal(s.job.state,'retry'); assert.equal(s.audit.length,0);
});
test('retry reconciles current profile after a prior provider failure',()=>{
 const s=setup(); reconcile(s,{latestRevision:2,providerFails:true});
 s.profile={role:'auditor',active:true,revision:4};
 const r=reconcile(s,{latestRevision:4});
 assert.equal(r.status,'completed'); assert.equal(s.auth.appRole,'auditor'); assert.equal(s.job.revision,4);
});
test('missing target JWT never claims global session revocation succeeded',()=>{
 const s=setup(); s.profile={role:'member',active:false,revision:5};
 const r=reconcile(s,{latestRevision:5,hasTargetJwt:false});
 assert.equal(r.sessionRevocation,'unavailable'); assert.equal(s.auth.sessionRevoked,false);
});
test('available target JWT records confirmed session revocation after deactivation',()=>{
 const s=setup(); s.profile={role:'member',active:false,revision:5};
 const r=reconcile(s,{latestRevision:5,hasTargetJwt:true});
 assert.equal(r.sessionRevocation,'confirmed'); assert.equal(s.auth.sessionRevoked,true);
});
test('stale Auth admin metadata cannot grant canonical Admin authority',()=>{
 const s=setup(); s.profile={role:'member',active:true,revision:3};
 assert.equal(s.auth.appRole,'admin'); assert.equal(authorize(s,{sub:'actor'}),false);
});
test('inactive canonical profile denies access even when Auth metadata says admin',()=>{
 const s=setup(); s.profile={role:'admin',active:false,revision:3};
 assert.equal(authorize(s,{sub:'actor'}),false);
});
test('completed job cannot be replayed as a new reconciliation',()=>{
 const s=setup(); reconcile(s,{latestRevision:2});
 assert.throws(()=>reconcile(s,{latestRevision:2}),/job_not_claimable/);
});
test('audit is appended only after successful provider reconciliation',()=>{
 const s=setup(); reconcile(s,{latestRevision:2,providerFails:true}); assert.equal(s.audit.length,0);
 reconcile(s,{latestRevision:2}); assert.equal(s.audit.length,1);
});
