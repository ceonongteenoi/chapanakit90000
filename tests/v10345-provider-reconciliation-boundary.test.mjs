import test from 'node:test';
import assert from 'node:assert/strict';

const allowedRoles=new Set(['admin','executive','treasurer','registrar','collector','auditor','member']);
function providerState(){return {role:'member',active:true,revision:1};}
function applyProvider(current,payload){
 const keys=Object.keys(payload).sort();
 assert.deepEqual(keys,['active','revision','role'],'payload_allowlist');
 assert.equal(typeof payload.active,'boolean','active_boolean');
 assert.equal(Number.isSafeInteger(payload.revision)&&payload.revision>0,true,'valid_revision');
 assert.equal(allowedRoles.has(payload.role),true,'valid_role');
 if(payload.revision<current.revision) return {status:'stale_ignored',state:current};
 if(payload.revision===current.revision){
  assert.deepEqual(payload,current,'same_revision_same_payload');
  return {status:'idempotent',state:current};
 }
 return {status:'applied',state:{...payload}};
}

test('only allowlisted authority fields reach provider metadata',()=>{const p={role:'registrar',active:true,revision:2};assert.equal(applyProvider(providerState(),p).status,'applied');});
test('unexpected identity or secret fields are rejected',()=>{assert.throws(()=>applyProvider(providerState(),{role:'admin',active:true,revision:2,email:'x',access_token:'secret'}),/payload_allowlist/);});
test('invalid role is rejected',()=>{assert.throws(()=>applyProvider(providerState(),{role:'owner',active:true,revision:2}),/valid_role/);});
test('invalid active state or revision is rejected',()=>{assert.throws(()=>applyProvider(providerState(),{role:'member',active:'false',revision:2}),/active_boolean/);assert.throws(()=>applyProvider(providerState(),{role:'member',active:true,revision:0}),/valid_revision/);});
test('newer revision replaces provider state',()=>{const next=applyProvider(providerState(),{role:'auditor',active:true,revision:2});assert.equal(next.state.role,'auditor');assert.equal(next.state.revision,2);});
test('older revision cannot roll back provider state',()=>{const current={role:'auditor',active:true,revision:4};const out=applyProvider(current,{role:'admin',active:true,revision:3});assert.equal(out.status,'stale_ignored');assert.equal(out.state.role,'auditor');});
test('same revision and same payload is idempotent',()=>{const current={role:'registrar',active:true,revision:5};assert.equal(applyProvider(current,{...current}).status,'idempotent');});
test('same revision with conflicting payload is rejected',()=>{const current={role:'registrar',active:true,revision:5};assert.throws(()=>applyProvider(current,{role:'admin',active:true,revision:5}),/same_revision_same_payload/);});
test('deactivation is propagated only with a newer revision',()=>{const out=applyProvider(providerState(),{role:'member',active:false,revision:2});assert.equal(out.state.active,false);assert.equal(out.state.revision,2);});
