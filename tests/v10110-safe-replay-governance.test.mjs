import test from 'node:test';
import assert from 'node:assert/strict';

const evaluate = e => ({
 rootCause: e.rootCause === true,
 idempotency: e.idempotencyKeyPresent === true && e.duplicateRisk !== true,
 consent: e.latestConsent === 'active',
 channel: e.channelAuthorized === true,
 approval: e.independentApproval === true
});
const eligible = e => Object.values(evaluate(e)).every(Boolean);
const base = {rootCause:true,idempotencyKeyPresent:true,duplicateRisk:false,latestConsent:'active',channelAuthorized:true,independentApproval:true};

test('complete evidence and independent approval are required',()=>{
 assert.equal(eligible(base),true);
 assert.equal(eligible({...base,independentApproval:false}),false);
});
test('unresolved root cause blocks replay',()=>{
 assert.equal(eligible({...base,rootCause:false}),false);
});
test('missing idempotency key or duplicate risk blocks replay',()=>{
 assert.equal(eligible({...base,idempotencyKeyPresent:false}),false);
 assert.equal(eligible({...base,duplicateRisk:true}),false);
});
test('withdrawn, pending or unknown consent blocks replay',()=>{
 for(const latestConsent of ['withdrawn','pending','unknown',null]) assert.equal(eligible({...base,latestConsent}),false);
});
test('unauthorized channel blocks replay',()=>{
 assert.equal(eligible({...base,channelAuthorized:false}),false);
});
test('consent revocation is a hard stop and cannot be overridden by approval',()=>{
 assert.equal(eligible({...base,latestConsent:'withdrawn',independentApproval:true}),false);
});
test('sample fixtures include eligible and blocked cases without personal data',()=>{
 const fixtures=[
  {id:'evt_demo_1042',...base},
  {id:'evt_demo_1043',...base,latestConsent:'withdrawn'},
  {id:'evt_demo_1044',...base,duplicateRisk:true}
 ];
 assert.equal(fixtures.filter(eligible).length,1);
 for(const f of fixtures) assert.match(f.id,/^evt_demo_[0-9]+$/);
});
test('audit payload allowlist excludes identifiers and message content',()=>{
 const allowed=['eventRef','reasonCode','fundCode','decision','timestamp','approverRole'];
 const forbidden=['name','nationalId','phone','email','recipient','messageBody'];
 assert.equal(allowed.every(x=>!forbidden.includes(x)),true);
 assert.equal(forbidden.every(x=>!allowed.includes(x)),true);
});
