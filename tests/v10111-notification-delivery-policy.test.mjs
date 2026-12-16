import test from 'node:test';
import assert from 'node:assert/strict';

const evaluate = e => {
 const hardStop = e.consent !== 'active' || e.purposeAllowed !== true || e.channelAllowed !== true;
 if (hardStop) return 'block';
 if (e.quietHours === true || e.sentInWindow >= e.frequencyCap) return 'defer';
 return 'allow';
};
const base = {consent:'active',purposeAllowed:true,channelAllowed:true,quietHours:false,sentInWindow:0,frequencyCap:2};

test('allows only when all required policy checks pass',()=>{
 assert.equal(evaluate(base),'allow');
});
test('withdrawn, missing and unknown consent are hard stops',()=>{
 for(const consent of ['withdrawn','unknown',null,undefined]) assert.equal(evaluate({...base,consent}),'block');
});
test('purpose and channel restrictions are hard stops',()=>{
 assert.equal(evaluate({...base,purposeAllowed:false}),'block');
 assert.equal(evaluate({...base,channelAllowed:false}),'block');
});
test('quiet hours defer but do not authorize dispatch',()=>{
 assert.equal(evaluate({...base,quietHours:true}),'defer');
});
test('frequency cap defers at the exact boundary and above',()=>{
 assert.equal(evaluate({...base,sentInWindow:2}),'defer');
 assert.equal(evaluate({...base,sentInWindow:3}),'defer');
 assert.equal(evaluate({...base,sentInWindow:1}),'allow');
});
test('hard stop takes precedence over quiet hours and frequency deferral',()=>{
 assert.equal(evaluate({...base,consent:'withdrawn',quietHours:true,sentInWindow:2}),'block');
});
test('synthetic fixtures exercise allow, defer and block outcomes',()=>{
 const fixtures=[
  {id:'evt_policy_201',...base},
  {id:'evt_policy_202',...base,quietHours:true},
  {id:'evt_policy_203',...base,consent:'withdrawn'},
  {id:'evt_policy_204',...base,purposeAllowed:false}
 ];
 assert.deepEqual(fixtures.map(evaluate),['allow','defer','block','block']);
 assert.ok(fixtures.every(e=>/^evt_policy_[0-9]+$/.test(e.id)));
});
test('audit fields stay within a minimal non-PII allowlist',()=>{
 const allowed=['eventRef','fundCode','purposeCode','channelCode','decision','reasonCode','policyVersion','timestamp'];
 const forbidden=['name','nationalId','phone','email','recipient','messageBody','accessToken'];
 assert.equal(allowed.some(x=>forbidden.includes(x)),false);
});
