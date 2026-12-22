import test from 'node:test';
import assert from 'node:assert/strict';

function createState(){return {profiles:{admin:{role:'admin',active:true,revision:1},staff:{role:'registrar',active:true,revision:1}},ops:new Map(),audit:[],outbox:[]};}
function transition(s,{actor,target,role,key,expectedRevision,reason,failAudit=false}){
 const prior=s.ops.get(key); const payload=JSON.stringify({actor,target,role,expectedRevision,reason});
 if(prior){if(prior.payload!==payload) throw Error('idempotency_conflict'); return prior.result;}
 const a=s.profiles[actor],t=s.profiles[target];
 if(!a||!a.active||a.role!=='admin') throw Error('actor_denied');
 if(!t) throw Error('target_missing');
 if(t.revision!==expectedRevision) throw Error('stale_revision');
 if(!['admin','executive','treasurer','registrar','collector','auditor','member'].includes(role)) throw Error('invalid_role');
 if(!reason?.trim()) throw Error('reason_required');
 if(t.role==='admin'&&role!=='admin'&&Object.values(s.profiles).filter(p=>p.active&&p.role==='admin').length<=1) throw Error('last_admin');
 const next=structuredClone(s); next.profiles[target]={...t,role,revision:t.revision+1};
 next.audit.push({target,revision:t.revision+1,actor,reason});
 if(failAudit) throw Error('audit_failed');
 next.outbox.push({target,revision:t.revision+1,state:'pending'});
 const result={status:'reconciliation_pending',revision:t.revision+1};
 next.ops.set(key,{payload,result}); Object.assign(s,next); return result;
}
test('successful role transition atomically records profile, audit, idempotency and outbox',()=>{
 const s=createState(),r=transition(s,{actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved'});
 assert.equal(r.status,'reconciliation_pending'); assert.equal(s.profiles.staff.revision,2); assert.equal(s.audit.length,1); assert.equal(s.outbox.length,1); assert.equal(s.ops.size,1);
});
test('idempotent replay does not duplicate audit or outbox',()=>{
 const s=createState(),x={actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved'};
 transition(s,x); transition(s,x); assert.equal(s.audit.length,1); assert.equal(s.outbox.length,1);
});
test('same key with changed payload is rejected',()=>{
 const s=createState(),x={actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved'};
 transition(s,x); assert.throws(()=>transition(s,{...x,role:'collector'}),/idempotency_conflict/);
});
test('audit failure leaves all state unchanged',()=>{
 const s=createState(),before=structuredClone({profiles:s.profiles,audit:s.audit,outbox:s.outbox,ops:[...s.ops]});
 assert.throws(()=>transition(s,{actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved',failAudit:true}),/audit_failed/);
 assert.deepEqual({profiles:s.profiles,audit:s.audit,outbox:s.outbox,ops:[...s.ops]},before);
});
test('stale revision rejected',()=>{const s=createState();assert.throws(()=>transition(s,{actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:9,reason:'approved'}),/stale_revision/);});
test('inactive or non-admin actor rejected',()=>{const s=createState();s.profiles.admin.active=false;assert.throws(()=>transition(s,{actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved'}),/actor_denied/);});
test('last active admin cannot be demoted',()=>{const s=createState();assert.throws(()=>transition(s,{actor:'admin',target:'admin',role:'member',key:'k1',expectedRevision:1,reason:'approved'}),/last_admin/);});
test('outbox reconciliation remains pending and is not falsely reported complete',()=>{const s=createState(),r=transition(s,{actor:'admin',target:'staff',role:'auditor',key:'k1',expectedRevision:1,reason:'approved'});assert.equal(r.status,'reconciliation_pending');assert.equal(s.outbox[0].state,'pending');});
