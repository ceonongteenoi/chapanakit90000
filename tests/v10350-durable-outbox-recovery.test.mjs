import test from 'node:test';
import assert from 'node:assert/strict';
function enqueue(state,op){
 if(!op||!op.id||!Number.isSafeInteger(op.revision)||op.revision<1)throw Error('invalid_operation');
 const key=`${op.id}:${op.revision}:${op.kind??'auth'}`;
 if(state.jobs.some(x=>x.key===key))return state;
 state.jobs.push({key,subject:op.id,revision:op.revision,kind:op.kind??'auth',status:'pending',attempts:0,lease:null});return state;
}
function claim(state,worker,now,ttl){
 const j=state.jobs.find(x=>x.status==='pending'||(x.status==='leased'&&x.lease.expiresAt<=now));
 if(!j)return null;j.status='leased';j.lease={owner:worker,token:`${worker}-${now}-${j.attempts}`,expiresAt:now+ttl};return structuredClone(j);
}
function ack(state,key,worker,token){const j=state.jobs.find(x=>x.key===key);if(!j||j.status!=='leased'||j.lease.owner!==worker||j.lease.token!==token)return false;j.status='completed';j.lease=null;return true;}
function retry(state,key,worker,token){const j=state.jobs.find(x=>x.key===key);if(!j||j.status!=='leased'||j.lease.owner!==worker||j.lease.token!==token)return false;j.status='pending';j.attempts++;j.lease=null;return true;}
function transaction(state,op,fail=false){const draft=structuredClone(state);enqueue(draft,op);if(fail)throw Error('transaction_aborted');return Object.assign(state,draft);}
test('operation and outbox job commit together or neither commits',()=>{const s={profiles:[],jobs:[]};assert.throws(()=>transaction(s,{id:'u1',revision:1},true),/transaction_aborted/);assert.deepEqual(s.jobs,[]);});
test('successful transaction persists exactly one durable pending job',()=>{const s={profiles:[],jobs:[]};transaction(s,{id:'u1',revision:1});assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].status,'pending');});
test('duplicate delivery is idempotent for subject revision and kind',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:2,kind:'auth'});enqueue(s,{id:'u1',revision:2,kind:'auth'});assert.equal(s.jobs.length,1);});
test('different revision and job kind remain independently durable',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:2,kind:'auth'});enqueue(s,{id:'u1',revision:3,kind:'auth'});enqueue(s,{id:'u1',revision:3,kind:'notification'});assert.equal(s.jobs.length,3);});
test('worker crash after claim leaves lease recoverable after expiry',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});const a=claim(s,'w1',100,10);assert.equal(a.status,'leased');assert.equal(claim(s,'w2',105,10),null);const b=claim(s,'w2',111,10);assert.equal(b.lease.owner,'w2');});
test('expired lease is reclaimed with a fresh fencing token',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});const a=claim(s,'w1',10,5);const b=claim(s,'w2',16,5);assert.notEqual(a.lease.token,b.lease.token);});
test('stale worker cannot acknowledge after lease reclaim',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});const a=claim(s,'w1',10,5);claim(s,'w2',16,5);assert.equal(ack(s,a.key,'w1',a.lease.token),false);});
test('only current lease owner can acknowledge',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});const a=claim(s,'w1',10,5);assert.equal(ack(s,a.key,'w2',a.lease.token),false);assert.equal(ack(s,a.key,'w1',a.lease.token),true);});
test('provider timeout can return job to pending without losing identity',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:4});const a=claim(s,'w1',10,5);assert.equal(retry(s,a.key,'w1',a.lease.token),true);assert.equal(s.jobs[0].status,'pending');assert.equal(s.jobs[0].revision,4);});
test('retry does not create duplicate job and preserves attempt count',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:4});const a=claim(s,'w1',10,5);retry(s,a.key,'w1',a.lease.token);enqueue(s,{id:'u1',revision:4});assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].attempts,1);});
test('completed job cannot be claimed again',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});const a=claim(s,'w1',10,5);ack(s,a.key,'w1',a.lease.token);assert.equal(claim(s,'w2',100,5),null);});
test('invalid operation cannot create a queue record',()=>{const s={jobs:[]};assert.throws(()=>enqueue(s,{id:'u1',revision:0}),/invalid_operation/);assert.equal(s.jobs.length,0);});
test('separate subjects cannot collide on the same revision',()=>{const s={jobs:[]};enqueue(s,{id:'u1',revision:1});enqueue(s,{id:'u2',revision:1});assert.equal(s.jobs.length,2);});