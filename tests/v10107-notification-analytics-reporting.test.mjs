import test from 'node:test';
import assert from 'node:assert/strict';

const rows=[
 {fund:'F4',channel:'LINE',purpose:'application',status:'delivered',count:100,latency:300},
 {fund:'F4',channel:'LINE',purpose:'payment',status:'failed',count:10,latency:900},
 {fund:'FL',channel:'SMS',purpose:'news',status:'suppressed',count:20,latency:0},
 {fund:'FL',channel:'SMS',purpose:'application',status:'delivered',count:50,latency:500}
];
function filterRows(data,filters={}) {
 return data.filter(row=>Object.entries(filters).every(([key,value])=>!value||row[key]===value));
}
function summarize(data) {
 const count=status=>data.filter(r=>r.status===status).reduce((n,r)=>n+r.count,0);
 const total=data.reduce((n,r)=>n+r.count,0),delivered=count('delivered'),failed=count('failed'),suppressed=count('suppressed'),accepted=delivered+failed;
 const lat=data.filter(r=>r.status!=='suppressed'&&r.latency>0).flatMap(r=>Array(r.count).fill(r.latency)).sort((a,b)=>a-b);
 const pct=p=>lat.length?lat[Math.min(lat.length-1,Math.ceil(p*lat.length)-1)]:null;
 return {total,delivered,failed,suppressed,accepted,successRate:accepted?delivered/accepted:0,failureRate:accepted?failed/accepted:0,suppressionRate:total?suppressed/total:0,p50:pct(.5),p95:pct(.95)};
}
function groupBy(data,key){return data.reduce((acc,row)=>{const k=row[key];acc[k]=(acc[k]||0)+row.count;return acc;},{});}

test('filters combine fund, channel and purpose conjunctively',()=>{
 assert.deepEqual(filterRows(rows,{fund:'F4',channel:'LINE',purpose:'payment'}),[rows[1]]);
});
test('success and failure rates use provider-accepted attempts only',()=>{
 const m=summarize(rows);
 assert.equal(m.accepted,160);
 assert.equal(m.successRate,150/160);
 assert.equal(m.failureRate,10/160);
});
test('suppressed events are counted separately and excluded from accepted denominator',()=>{
 const m=summarize(rows);
 assert.equal(m.suppressed,20);
 assert.equal(m.suppressionRate,20/180);
 assert.equal(m.accepted,160);
});
test('latency percentiles exclude suppressed events',()=>{
 const m=summarize(rows);
 assert.equal(m.p50,500);
 assert.equal(m.p95,900);
});
test('empty report has safe zero rates and null latency',()=>{
 const m=summarize([]);
 assert.equal(m.total,0);
 assert.equal(m.successRate,0);
 assert.equal(m.failureRate,0);
 assert.equal(m.suppressionRate,0);
 assert.equal(m.p50,null);
});
test('grouping totals remain deterministic',()=>{
 assert.deepEqual(groupBy(rows,'fund'),{F4:110,FL:70});
});
test('report records contain no member PII or message content',()=>{
 const serialized=JSON.stringify(rows);
 for(const forbidden of ['nationalId','phone','email','memberName','messageBody','destination']) assert.equal(serialized.includes(forbidden),false);
});
test('synthetic report schema uses aggregate counts and opaque dimensions only',()=>{
 for(const row of rows) {
  assert.ok(Number.isInteger(row.count));
  assert.ok(['delivered','failed','suppressed'].includes(row.status));
  assert.equal('memberId' in row,false);
  assert.equal('recipient' in row,false);
 }
});
