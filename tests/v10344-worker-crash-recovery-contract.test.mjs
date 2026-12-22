import test from 'node:test';
import assert from 'node:assert/strict';

function setup(){
 return {canonical:{role:'member',active:true,revision:1},provider:{role:'member',active:true,revision:1},job:{state:'pending',lease:null,attempts:0,nextAt:0,revision:1},audit:[],providerCalls:[]};
}
function claim(s,worker,now,ttl=10){
 if(s.job.state==='completed'||s.job.state==='dead'||s.job.nextAt>now) return null;
 if(s.job.lease&&s.job.lease.until>now) return null;
 const token=worker+':'+(s.job.attempts+1)+':'+now;
 s.job.attempts++;s.job.state='leased';s.job.lease={worker,token,until:now+ttl};return token;
}
function providerApply(s,token){
 assert.equal(s.job.lease?.token,token,'lease_required');
 const rev=s.canonical.revision;
 if(s.provider.revision<rev){s.provider={...s.canonical};s.providerCalls.push(rev);}
 return s.provider.revision;
}
function ack(s,token){
 assert.equal(s.job.lease?.token,token,'stale_lease');
 if(s.provider.revision<s.canonical.revision) throw Error('provider_not_current');
 s.job.state='completed';s.job.revision=s.provider.revision;s.job.lease=null;
 s.audit.push({event:'reconciled',revision:s.provider.revision,attempt:s.job.attempts});
}
function retry(s,token,now,delay=5,max=3){
 assert.equal(s.job.lease?.token,token,'stale_lease');
 if(s.job.attempts>=max){s.job.state='dead';s.job.lease=null;return;}
 s.job.state='pending';s.job.lease=null;s.job.nextAt=now+delay;
}

test('crash after claim leaves work reclaimable after lease expiry',()=>{const s=setup();assert.ok(claim(s,'w1',10));assert.equal(claim(s,'w2',15),null);assert.ok(claim(s,'w2',21));});
test('provider failure does not mark job completed',()=>{const s=setup();const t=claim(s,'w1',10);retry(s,t,11);assert.equal(s.job.state,'pending');assert.equal(s.audit.length,0);});
test('provider success followed by worker crash is safe to repeat',()=>{const s=setup();const t1=claim(s,'w1',10);providerApply(s,t1);const t2=claim(s,'w2',21);providerApply(s,t2);ack(s,t2);assert.deepEqual(s.providerCalls,[1]);assert.equal(s.job.state,'completed');});
test('retry applies newest canonical revision rather than queued snapshot',()=>{const s=setup();const t1=claim(s,'w1',10);s.canonical={role:'auditor',active:true,revision:2};retry(s,t1,11,0);const t2=claim(s,'w2',11);providerApply(s,t2);ack(s,t2);assert.equal(s.provider.role,'auditor');assert.equal(s.provider.revision,2);});
test('deactivation is propagated on recovery',()=>{const s=setup();s.canonical={role:'member',active:false,revision:2};const t=claim(s,'w1',10);providerApply(s,t);ack(s,t);assert.equal(s.provider.active,false);});
test('stale worker cannot acknowledge after lease expiry and reclaim',()=>{const s=setup();const old=claim(s,'w1',10);const fresh=claim(s,'w2',21);assert.throws(()=>ack(s,old),/stale_lease/);providerApply(s,fresh);ack(s,fresh);});
test('retry delay prevents premature reclaim',()=>{const s=setup();const t=claim(s,'w1',10);retry(s,t,11,5);assert.equal(claim(s,'w2',15),null);assert.ok(claim(s,'w2',16));});
test('max attempts dead-letter instead of silently looping',()=>{const s=setup();let now=10;for(let i=0;i<3;i++){const t=claim(s,'w'+i,now);retry(s,t,now,0,3);now++;}assert.equal(s.job.state,'dead');assert.equal(claim(s,'w4',now),null);});
test('audit is written only after provider reconciliation and ack',()=>{const s=setup();const t=claim(s,'w1',10);assert.equal(s.audit.length,0);providerApply(s,t);ack(s,t);assert.deepEqual(s.audit,[{event:'reconciled',revision:1,attempt:1}]);});
