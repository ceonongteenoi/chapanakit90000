import test from 'node:test';
import assert from 'node:assert/strict';

function evaluateGate(input) {
 const required=['canonicalProfileAuthority','allWritersInventoried','legacyEndpointsContained','atomicDbCommandVerified','directDmlContained','authReconciliationVerified','auditRollbackVerified','lastAdminConcurrencyVerified','nonprodHttpVerified','rollbackPlanApproved'];
 const missing=required.filter(k=>input[k]!==true);
 const blocked=Boolean(input.productionProjectOnly)||Boolean(input.dataApiExposureUnknown)||Boolean(input.unresolvedServiceRoleWriter);
 return {ready:missing.length===0&&!blocked,missing,blocked};
}
test('release blocked when any required security gate is missing',()=>{
 const g=evaluateGate({canonicalProfileAuthority:true}); assert.equal(g.ready,false); assert.ok(g.missing.includes('legacyEndpointsContained'));
});
test('release blocked while only Production Supabase project exists',()=>{
 const g=evaluateGate({productionProjectOnly:true}); assert.equal(g.ready,false); assert.equal(g.blocked,true);
});
test('unknown Data API exposure blocks release',()=>{
 const g=evaluateGate({dataApiExposureUnknown:true}); assert.equal(g.ready,false); assert.equal(g.blocked,true);
});
test('unresolved service-role writer blocks release',()=>{
 const g=evaluateGate({unresolvedServiceRoleWriter:true}); assert.equal(g.ready,false); assert.equal(g.blocked,true);
});
test('all gates explicitly verified and isolated non-production permit readiness',()=>{
 const input={}; for(const k of ['canonicalProfileAuthority','allWritersInventoried','legacyEndpointsContained','atomicDbCommandVerified','directDmlContained','authReconciliationVerified','auditRollbackVerified','lastAdminConcurrencyVerified','nonprodHttpVerified','rollbackPlanApproved']) input[k]=true;
 const g=evaluateGate(input); assert.equal(g.ready,true); assert.deepEqual(g.missing,[]);
});
test('truthy strings do not satisfy explicit boolean approval',()=>{
 const g=evaluateGate({canonicalProfileAuthority:'yes'}); assert.equal(g.ready,false);
});
test('a rollback plan is mandatory even when implementation checks pass',()=>{
 const input={}; for(const k of ['canonicalProfileAuthority','allWritersInventoried','legacyEndpointsContained','atomicDbCommandVerified','directDmlContained','authReconciliationVerified','auditRollbackVerified','lastAdminConcurrencyVerified','nonprodHttpVerified']) input[k]=true;
 const g=evaluateGate(input); assert.equal(g.ready,false); assert.deepEqual(g.missing,['rollbackPlanApproved']);
});
test('gate reports all missing requirements for an actionable review',()=>{
 const g=evaluateGate({}); assert.equal(g.missing.length,10);
});
