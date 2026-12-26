import test from 'node:test';
import assert from 'node:assert/strict';

function add(s,id,revision,kind='auth'){
  if(!id||!Number.isSafeInteger(revision)||revision<1||!kind) throw Error('invalid_job');
  const key=id+':'+revision+':'+kind;
  if(!s.jobs.some(j=>j.key===key)) s.jobs.push({key,id,revision,kind,state:'pending',generation:0,owner:null,expiresAt:0,attempts:0});
  return key;
}
function claim(s,worker,now,ttl){
  const j=s.jobs.filter(x=>x.state==='pending'||(x.state==='leased'&&x.expiresAt<=now)).sort((a,b)=>a.id.localeCompare(b.id)||a.revision-b.revision||a.kind.localeCompare(b.kind))[0];
  if(!j||!Number.isFinite(ttl)||ttl<=0)return null;
  j.generation++;j.state='leased';j.owner=worker;j.expiresAt=now+ttl;j.attempts++;
  return {key:j.key,generation:j.generation,owner:worker,expiresAt:j.expiresAt};
}
function finish(s,ticket,worker,now){
  const j=s.jobs.find(x=>x.key===ticket.key);
  if(!j||j.state!=='leased'||j.owner!==worker||ticket.owner!==worker||j.generation!==ticket.generation||now>=j.expiresAt)return false;
  j.state='completed';j.owner=null;return true;
}
function release(s,ticket,worker){
  const j=s.jobs.find(x=>x.key===ticket.key);
  if(!j||j.state!=='leased'||j.owner!==worker||j.generation!==ticket.generation)return false;
  j.state='pending';j.owner=null;return true;
}
test('two workers claim different pending jobs rather than the same row',()=>{const s={jobs:[]};add(s,'u1',1);add(s,'u2',1);const a=claim(s,'w1',10,10),b=claim(s,'w2',10,10);assert.notEqual(a.key,b.key);});
test('a worker cannot claim a job already leased by another worker',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,10);assert.equal(claim(s,'w2',11,10),null);assert.equal(a.owner,'w1');});
test('expired job can be reclaimed by another worker',()=>{const s={jobs:[]};add(s,'u1',1);claim(s,'w1',10,5);const b=claim(s,'w2',15,5);assert.equal(b.owner,'w2');});
test('lease generation increases on every reclaim',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5),b=claim(s,'w2',15,5);assert.equal(b.generation,a.generation+1);});
test('old worker cannot complete after reclaim',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);claim(s,'w2',15,5);assert.equal(finish(s,a,'w1',16),false);});
test('lease owner cannot complete at or after expiry',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);assert.equal(finish(s,a,'w1',15),false);});
test('current lease owner can complete before expiry',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);assert.equal(finish(s,a,'w1',14),true);});
test('foreign worker cannot release another worker lease',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);assert.equal(release(s,a,'w2'),false);assert.equal(s.jobs[0].state,'leased');});
test('current owner can release a job for retry',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);assert.equal(release(s,a,'w1'),true);assert.equal(s.jobs[0].state,'pending');});
test('same subject revision and kind is unique while other kinds remain separate',()=>{const s={jobs:[]};const a=add(s,'u1',3,'auth');add(s,'u1',3,'auth');add(s,'u1',3,'notice');assert.equal(s.jobs.length,2);assert.equal(a,'u1:3:auth');});
test('different subjects with equal revision remain independent',()=>{const s={jobs:[]};add(s,'u1',2);add(s,'u2',2);assert.equal(s.jobs.length,2);});
test('completed jobs are not claimable again',()=>{const s={jobs:[]};add(s,'u1',1);const a=claim(s,'w1',10,5);assert.equal(finish(s,a,'w1',11),true);assert.equal(claim(s,'w2',20,5),null);});
test('invalid lease duration cannot be used to claim work',()=>{const s={jobs:[]};add(s,'u1',1);assert.equal(claim(s,'w1',10,0),null);assert.equal(s.jobs[0].state,'pending');});
