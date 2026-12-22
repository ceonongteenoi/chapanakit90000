import test from 'node:test';
import assert from 'node:assert/strict';

const SAFE_CODES=new Set(['provider_unavailable','provider_timeout','provider_rate_limited','provider_rejected','provider_invalid_response']);
function classify(result){
 if(!result || typeof result!=='object') return {state:'retry',code:'provider_invalid_response'};
 if(result.kind==='ok' && result.confirmed===true) return {state:'completed',code:'provider_confirmed'};
 if(result.kind==='timeout') return {state:'retry',code:'provider_timeout'};
 if(result.kind==='unavailable') return {state:'retry',code:'provider_unavailable'};
 if(result.kind==='rate_limited') return {state:'retry',code:'provider_rate_limited'};
 if(result.kind==='rejected') return {state:'dead_letter',code:'provider_rejected'};
 return {state:'retry',code:'provider_invalid_response'};
}
function safeTelemetry(outcome,correlationId){
 assert.equal(typeof correlationId,'string');
 assert.equal(/^[a-z0-9-]{8,80}$/i.test(correlationId),true);
 assert.equal(SAFE_CODES.has(outcome.code)||outcome.code==='provider_confirmed',true);
 return {code:outcome.code,correlation_id:correlationId};
}
function operationKey(subjectId,revision){
 assert.equal(typeof subjectId,'string');
 assert.equal(subjectId.length>0,true);
 assert.equal(Number.isSafeInteger(revision)&&revision>0,true);
 return subjectId+':'+revision;
}

test('only confirmed provider success is marked completed',()=>assert.deepEqual(classify({kind:'ok',confirmed:true}),{state:'completed',code:'provider_confirmed'}));
test('timeout remains retryable because provider outcome is ambiguous',()=>assert.equal(classify({kind:'timeout'}).state,'retry'));
test('unavailable and rate-limited outcomes remain retryable',()=>{assert.equal(classify({kind:'unavailable'}).state,'retry');assert.equal(classify({kind:'rate_limited'}).state,'retry');});
test('explicit provider rejection is dead-lettered, not silently completed',()=>assert.equal(classify({kind:'rejected'}).state,'dead_letter'));
test('unknown or malformed responses fail closed to retry',()=>{assert.equal(classify({kind:'maybe'}).state,'retry');assert.equal(classify(null).code,'provider_invalid_response');});
test('telemetry emits bounded codes and correlation only',()=>{const out=safeTelemetry(classify({kind:'timeout',message:'token=secret'}),'op-12345678');assert.deepEqual(Object.keys(out).sort(),['code','correlation_id']);assert.equal(JSON.stringify(out).includes('secret'),false);});
test('unsafe correlation identifiers are rejected',()=>assert.throws(()=>safeTelemetry({code:'provider_timeout'},'bearer secret')));
test('provider retries reuse a stable subject-and-revision idempotency key',()=>assert.equal(operationKey('staff-123',7),operationKey('staff-123',7)));
test('different revisions receive different idempotency keys',()=>assert.notEqual(operationKey('staff-123',7),operationKey('staff-123',8)));
test('invalid operation identity or revision is rejected',()=>{assert.throws(()=>operationKey('',1));assert.throws(()=>operationKey('staff-123',0));});