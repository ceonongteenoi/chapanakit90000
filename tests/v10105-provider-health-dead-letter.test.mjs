import test from 'node:test';
import assert from 'node:assert/strict';

function breakerState({failures, threshold=5, cooldownElapsed=false, probeOk=false, manualPause=false}) {
  if (manualPause) return 'manual_paused';
  if (failures >= threshold && !cooldownElapsed) return 'open';
  if (failures >= threshold && cooldownElapsed && !probeOk) return 'half_open';
  if (failures >= threshold && cooldownElapsed && probeOk) return 'closed';
  return 'closed';
}
function canSubmit({breaker, manualPause, consent, suppressed, expired}) {
  return breaker === 'closed' && !manualPause && consent && !suppressed && !expired;
}
function deadLetterAction({authorized, consent, suppressed, expired, providerHealthy}) {
  if (!authorized) return 'denied';
  if (!consent || suppressed || expired || !providerHealthy) return 'blocked';
  return 'replay_request';
}

test('failure threshold opens circuit breaker',()=>{
  assert.equal(breakerState({failures:5}), 'open');
});
test('cooldown enters half-open until successful probe',()=>{
  assert.equal(breakerState({failures:5,cooldownElapsed:true,probeOk:false}), 'half_open');
});
test('successful probe closes breaker',()=>{
  assert.equal(breakerState({failures:5,cooldownElapsed:true,probeOk:true}), 'closed');
});
test('manual pause is independent and cannot be cleared by healthy provider',()=>{
  assert.equal(breakerState({failures:0,manualPause:true}), 'manual_paused');
});
test('submission is blocked unless all gates pass',()=>{
  assert.equal(canSubmit({breaker:'closed',manualPause:false,consent:true,suppressed:false,expired:false}),true);
  assert.equal(canSubmit({breaker:'open',manualPause:false,consent:true,suppressed:false,expired:false}),false);
  assert.equal(canSubmit({breaker:'closed',manualPause:false,consent:false,suppressed:false,expired:false}),false);
});
test('dead-letter replay requires authorized staff and current consent',()=>{
  const base={authorized:true,consent:true,suppressed:false,expired:false,providerHealthy:true};
  assert.equal(deadLetterAction(base),'replay_request');
  assert.equal(deadLetterAction({...base,authorized:false}),'denied');
  assert.equal(deadLetterAction({...base,consent:false}),'blocked');
  assert.equal(deadLetterAction({...base,suppressed:true}),'blocked');
});
test('expired dead-letter item cannot be replayed',()=>{
  assert.equal(deadLetterAction({authorized:true,consent:true,suppressed:false,expired:true,providerHealthy:true}),'blocked');
});
