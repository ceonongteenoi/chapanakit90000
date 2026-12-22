import test from 'node:test';
import assert from 'node:assert/strict';

function make(){return {profile:{role:'member',active:true,revision:4},auth:{role:'member',active:true,appliedRevision:4},job:{state:'pending',revision:4,lease:null,attempts:0},audit:[]};}
function claim(s,worker,now,ttl=10){
 if(s.job.state==='completed') return false;
 if(s.job.lease&&s.job.lease.until>now) return false;
 s.job.lease={worker,token:worker+'-'+now,until:now+ttl}; s.job.state='leased'; return s.job.lease.token;
}
function apply(s,worker,token){
 if(!s.job.lease||s.job.lease.worker!==worker||s.job.lease.token!==token) throw Error('stale_lease');
 const p=s.profile;
 if(p.revision<s.auth.appliedRevision) throw Error('revision_regression');
 if(p.revision>=s.auth.appliedRevision){s.auth={role:p.role,active:p.active,appliedRevision:p.revision};}
 s.job.revision=p.revision;s.job.state='completed';s.job.lease=null;s.audit.push({revision:p.revision,worker});return true;
}
test('only one worker claims an unexpired lease',()=>{const s=make();assert.ok(claim(s,'w1',100));assert.equal(claim(s,'w2',101),false);});
test('expired lease is reclaimed with a new fencing token',()=>{const s=make();const old=claim(s,'w1',100);const fresh=claim(s,'w2',111);assert.ok(fresh);assert.notEqual(old,fresh);});
test('worker with stale fencing token cannot apply after reclaim',()=>{const s=make();const old=claim(s,'w1',100);claim(s,'w2',111);assert.throws(()=>apply(s,'w1',old),/stale_lease/);});
test('only current lease owner can acknowledge work',()=>{const s=make();const token=claim(s,'w1',100);assert.throws(()=>apply(s,'w2',token),/stale_lease/);});
test('latest canonical revision wins over an older queued event',()=>{const s=make();s.profile={role:'auditor',active:true,revision:6};const token=claim(s,'w1',100);apply(s,'w1',token);assert.equal(s.auth.role,'auditor');assert.equal(s.auth.appliedRevision,6);});
test('older event cannot downgrade already applied revision',()=>{const s=make();s.auth={role:'auditor',active:true,appliedRevision:6};s.profile={role:'member',active:true,revision:5};const token=claim(s,'w1',100);assert.throws(()=>apply(s,'w1',token),/revision_regression/);});
test('deactivated canonical profile propagates inactive state',()=>{const s=make();s.profile={role:'member',active:false,revision:7};const token=claim(s,'w1',100);apply(s,'w1',token);assert.equal(s.auth.active,false);});
test('completed job cannot be claimed again',()=>{const s=make();const token=claim(s,'w1',100);apply(s,'w1',token);assert.equal(claim(s,'w2',200),false);});
test('acknowledgement is auditable with applied revision',()=>{const s=make();const token=claim(s,'w1',100);apply(s,'w1',token);assert.deepEqual(s.audit,[{revision:4,worker:'w1'}]);});
