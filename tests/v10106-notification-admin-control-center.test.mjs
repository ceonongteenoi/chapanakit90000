import test from 'node:test';
import assert from 'node:assert/strict';

const EVENTS=[
 {id:'E1',fund:'F4',channel:'LINE',purpose:'application',status:'delivered',reason:'DELIVERED'},
 {id:'E2',fund:'FL',channel:'EMAIL',purpose:'payment',status:'failed',reason:'TIMEOUT'},
 {id:'E3',fund:'F4',channel:'SMS',purpose:'news',status:'suppressed',reason:'CONSENT_WITHDRAWN'}
];
function filterEvents(events,filters={}) {
 return events.filter(e=>Object.entries(filters).every(([key,value])=>!value||e[key]===value));
}
function aggregate(events) {
 return events.reduce((a,e)=>{a.total++;a[e.status]=(a[e.status]||0)+1;return a;},{total:0});
}
const PERMISSIONS={
 'read-only':['metrics.read','health.read','events.read'],
 'notification-operator':['metrics.read','health.read','events.read','channel.pause','channel.resume','dlq.review'],
 'audit-reviewer':['audit.read'],
 'admin-prototype':['metrics.read','health.read','events.read','roles.assign']
};
function can(role,action){return (PERMISSIONS[role]||[]).includes(action);}
function safeEventDetail(event) {
 const allowed=['id','reason','timestamp','stateTransitions','correlationRef'];
 return Object.fromEntries(allowed.filter(k=>event[k]!==undefined).map(k=>[k,event[k]]));
}
function appendAudit(log,entry){return [...log,Object.freeze({...entry})];}

test('fund/channel/status filters combine conjunctively',()=>{
 assert.deepEqual(filterEvents(EVENTS,{fund:'F4',channel:'SMS'}).map(x=>x.id),['E3']);
 assert.equal(filterEvents(EVENTS,{status:'failed'}).length,1);
});
test('aggregate counts total and statuses',()=>{
 assert.deepEqual(aggregate(EVENTS),{total:3,delivered:1,failed:1,suppressed:1});
});
test('read-only cannot pause channel or review dead letter',()=>{
 assert.equal(can('read-only','health.read'),true);
 assert.equal(can('read-only','channel.pause'),false);
 assert.equal(can('read-only','dlq.review'),false);
});
test('notification operator can manage channel and DLQ but cannot change consent',()=>{
 assert.equal(can('notification-operator','channel.pause'),true);
 assert.equal(can('notification-operator','dlq.review'),true);
 assert.equal(can('notification-operator','consent.write'),false);
});
test('audit reviewer is read-only and cannot mutate role or event',()=>{
 assert.equal(can('audit-reviewer','audit.read'),true);
 assert.equal(can('audit-reviewer','roles.assign'),false);
 assert.equal(can('audit-reviewer','events.write'),false);
});
test('staff roles cannot create or restore member consent',()=>{
 for(const role of Object.keys(PERMISSIONS)) {
  assert.equal(can(role,'consent.write'),false);
  assert.equal(can(role,'consent.restore'),false);
 }
});
test('event detail allowlist excludes destinations, message body and member identifiers',()=>{
 const safe=safeEventDetail({id:'E1',reason:'TIMEOUT',timestamp:'2026-12-15T20:00:00Z',stateTransitions:['queued','failed'],correlationRef:'C1',phone:'0890000000',messageBody:'secret',memberId:'M1'});
 assert.deepEqual(Object.keys(safe),['id','reason','timestamp','stateTransitions','correlationRef']);
 assert.equal('phone' in safe,false);
 assert.equal('messageBody' in safe,false);
 assert.equal('memberId' in safe,false);
});
test('audit history is append-only by contract and preserves prior entries',()=>{
 const first=[Object.freeze({action:'PAUSE',actor:'STAFF-DEMO-1'})];
 const next=appendAudit(first,{action:'DLQ_REVIEW',actor:'STAFF-DEMO-2'});
 assert.equal(first.length,1);
 assert.equal(next.length,2);
 assert.equal(next[0].action,'PAUSE');
 assert.equal(Object.isFrozen(next[0]),true);
});
