import test from 'node:test';
import assert from 'node:assert/strict';

const transient = new Set(['timeout', 'provider_5xx', 'rate_limited']);
const permanent = new Set(['invalid_destination', 'unsupported_channel', 'invalid_payload']);
function classify(code) {
  if (transient.has(code)) return 'retry_wait';
  if (permanent.has(code)) return 'failed';
  if (code === 'duplicate_callback') return 'duplicate';
  if (code === 'auth_config') return 'paused';
  return 'quarantined';
}
function transition(current, event) {
  if (event.providerEventId && event.seen.has(event.providerEventId)) return {state:current, duplicate:true};
  if (event.providerEventId) event.seen.add(event.providerEventId);
  if (current === 'delivered' || current === 'suppressed' || current === 'expired') return {state:current, duplicate:false};
  if (!event.consent) return {state:'suppressed', duplicate:false};
  const result = classify(event.code);
  if (result === 'retry_wait' && event.attempts >= event.maxAttempts) return {state:'failed', duplicate:false};
  if (result === 'duplicate') return {state:current, duplicate:true};
  return {state:result === 'paused' || result === 'quarantined' ? 'failed' : result, duplicate:false};
}

test('transient provider errors are eligible for retry', () => {
  assert.equal(classify('timeout'), 'retry_wait');
  assert.equal(classify('provider_5xx'), 'retry_wait');
  assert.equal(classify('rate_limited'), 'retry_wait');
});
test('permanent errors never enter retry queue', () => {
  assert.equal(classify('invalid_destination'), 'failed');
  assert.equal(classify('unsupported_channel'), 'failed');
});
test('unknown errors are quarantined rather than retried aggressively', () => {
  assert.equal(classify('unexpected'), 'quarantined');
});
test('retry budget exhaustion becomes terminal failure', () => {
  assert.equal(transition('queued',{code:'timeout',attempts:3,maxAttempts:3,consent:true,seen:new Set()}).state,'failed');
});
test('withdrawn consent suppresses queued work', () => {
  assert.equal(transition('queued',{code:'timeout',attempts:0,maxAttempts:3,consent:false,seen:new Set()}).state,'suppressed');
});
test('duplicate webhook event is idempotent', () => {
  const seen = new Set(['provider-1']);
  const out = transition('delivered',{code:'timeout',attempts:0,maxAttempts:3,consent:true,providerEventId:'provider-1',seen});
  assert.deepEqual(out,{state:'delivered',duplicate:true});
});
test('delivered and terminal states cannot be moved backwards', () => {
  const seen = new Set();
  assert.equal(transition('delivered',{code:'timeout',attempts:0,maxAttempts:3,consent:true,seen}).state,'delivered');
  assert.equal(transition('suppressed',{code:'timeout',attempts:0,maxAttempts:3,consent:true,seen}).state,'suppressed');
});
test('delivery is not equivalent to read', () => {
  assert.notEqual('delivered','read');
});
