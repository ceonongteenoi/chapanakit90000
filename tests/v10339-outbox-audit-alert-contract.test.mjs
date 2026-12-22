import test from 'node:test';
import assert from 'node:assert/strict';

function monitor({thresholds={oldestPendingMs:60000,deadLetterRate:0.05,retryCount:10}}={}) {
  const events=[];
  return {
    evaluate(metrics,now=1000) {
      const alerts=[];
      if(metrics.oldestPendingAgeMs>thresholds.oldestPendingMs) alerts.push('queue_stale');
      if(metrics.deadLetterRate>thresholds.deadLetterRate) alerts.push('dead_letter_rate_high');
      if(metrics.retryCount>thresholds.retryCount) alerts.push('retry_volume_high');
      if(metrics.unknownStateCount>0) alerts.push('unknown_state_detected');
      for(const code of alerts) {
        const key=code+':'+Math.floor(now/60000);
        if(!events.some(e=>e.key===key)) events.push({key,code,createdAt:now});
      }
      return alerts;
    },
    events,
  };
}
function redact(input) {
  return String(input)
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi,'Bearer [REDACTED]')
    .replace(/\b\d{13}\b/g,'[ID_REDACTED]')
    .replace(/(access_token|refresh_token|password)=([^&\s]+)/gi,'$1=[REDACTED]');
}
function appendAudit(log,event) {
  if(!event.operationId||!event.action||!Number.isInteger(event.revision)) throw Error('invalid_audit_event');
  const prev=log.at(-1)?.hash??'GENESIS';
  const payload={sequence:log.length+1,operationId:event.operationId,action:event.action,revision:event.revision,at:event.at,previousHash:prev};
  const hash=Buffer.from(JSON.stringify(payload)).toString('base64url');
  const record={...payload,hash}; log.push(record); return record;
}
function verifyAudit(log) {
  let prev='GENESIS';
  for(let i=0;i<log.length;i++){
    const r=log[i]; const payload={sequence:i+1,operationId:r.operationId,action:r.action,revision:r.revision,at:r.at,previousHash:prev};
    if(r.sequence!==i+1||r.previousHash!==prev||r.hash!==Buffer.from(JSON.stringify(payload)).toString('base64url')) return false;
    prev=r.hash;
  }
  return true;
}
test('alerts when oldest pending age crosses threshold',()=>{
 const m=monitor(); assert.deepEqual(m.evaluate({oldestPendingAgeMs:60001,deadLetterRate:0,retryCount:0,unknownStateCount:0}),['queue_stale']);
});
test('does not alert when metrics remain within configured thresholds',()=>{
 const m=monitor(); assert.deepEqual(m.evaluate({oldestPendingAgeMs:500,deadLetterRate:0,retryCount:1,unknownStateCount:0}),[]);
});
test('alerts on dead-letter rate and retry pressure',()=>{
 const m=monitor(); assert.deepEqual(m.evaluate({oldestPendingAgeMs:1,deadLetterRate:0.06,retryCount:11,unknownStateCount:0}),['dead_letter_rate_high','retry_volume_high']);
});
test('unknown states always trigger an integrity alert',()=>{
 const m=monitor(); assert.ok(m.evaluate({oldestPendingAgeMs:1,deadLetterRate:0,retryCount:0,unknownStateCount:1}).includes('unknown_state_detected'));
});
test('alert deduplication prevents repeated notifications in same minute',()=>{
 const m=monitor(); const metrics={oldestPendingAgeMs:90000,deadLetterRate:0,retryCount:0,unknownStateCount:0};
 m.evaluate(metrics,120000); m.evaluate(metrics,120500); assert.equal(m.events.length,1);
});
test('new alert window can emit a fresh notification',()=>{
 const m=monitor(); const metrics={oldestPendingAgeMs:90000,deadLetterRate:0,retryCount:0,unknownStateCount:0};
 m.evaluate(metrics,120000); m.evaluate(metrics,180000); assert.equal(m.events.length,2);
});
test('audit chain verifies intact sequence',()=>{
 const log=[]; appendAudit(log,{operationId:'op1',action:'metadata_sync',revision:1,at:10}); appendAudit(log,{operationId:'op1',action:'completed',revision:1,at:20});
 assert.equal(verifyAudit(log),true);
});
test('audit chain detects changed event payload',()=>{
 const log=[]; appendAudit(log,{operationId:'op1',action:'metadata_sync',revision:1,at:10}); log[0].action='role_change';
 assert.equal(verifyAudit(log),false);
});
test('audit chain detects removed or reordered records',()=>{
 const log=[]; appendAudit(log,{operationId:'op1',action:'metadata_sync',revision:1,at:10}); appendAudit(log,{operationId:'op2',action:'session_revoke',revision:2,at:20});
 log.reverse(); assert.equal(verifyAudit(log),false);
});
test('audit events reject missing correlation or revision',()=>{
 const log=[]; assert.throws(()=>appendAudit(log,{operationId:'',action:'sync',revision:1,at:1}),/invalid_audit_event/);
 assert.throws(()=>appendAudit(log,{operationId:'op',action:'sync',revision:'1',at:1}),/invalid_audit_event/);
});
test('redaction removes national IDs and token-like values',()=>{
 const safe=redact('id=1234567890123 access_token=abc123 Bearer eyJhbGci.payload.sig');
 assert.equal(safe.includes('1234567890123'),false); assert.equal(safe.includes('abc123'),false); assert.equal(safe.includes('eyJhbGci'),false);
});
test('audit verification does not treat alert events as authorization',()=>{
 const m=monitor(); m.evaluate({oldestPendingAgeMs:999999,deadLetterRate:0,retryCount:0,unknownStateCount:0});
 const log=[]; appendAudit(log,{operationId:'op1',action:'role_change',revision:2,at:1});
 assert.equal(verifyAudit(log),true); assert.equal(m.events[0].code,'queue_stale');
});
