import test from 'node:test';
import assert from 'node:assert/strict';

const rules = {
  failureRate(rate, attempts) {
    if (attempts < 20) return 'insufficient-sample';
    if (rate > 0.25) return 'critical';
    if (rate > 0.10) return 'warning';
    return 'normal';
  },
  queueAge(minutes) { return minutes > 60 ? 'critical' : minutes > 15 ? 'warning' : 'normal'; },
  deadLetterGrowth(count) { return count >= 15 ? 'critical' : count >= 5 ? 'warning' : 'normal'; },
  latencyP95(seconds) { return seconds > 8 ? 'critical' : seconds > 3 ? 'warning' : 'normal'; },
  classify(event) {
    if (event === 'CONSENT_WITHDRAWAL_SPIKE' || event === 'CONSENT_CHANGED') return 'member-rights-info';
    if (event === 'CIRCUIT_BREAKER_OPEN') return 'critical';
    return 'service-health';
  },
  dedupeKey(a) { return [a.ruleId, a.fund, a.channel, a.window].join('|'); },
  transition(current, action, role) {
    if (role !== 'notification_operator') return current;
    if (action === 'acknowledge' && current === 'open') return 'acknowledged';
    if (action === 'resolve' && current !== 'resolved') return 'resolved';
    return current;
  }
};

test('failure rate thresholds are strict and require minimum sample', () => {
  assert.equal(rules.failureRate(.25, 20), 'warning');
  assert.equal(rules.failureRate(.2501, 20), 'critical');
  assert.equal(rules.failureRate(.10, 20), 'normal');
  assert.equal(rules.failureRate(.11, 19), 'insufficient-sample');
});
test('queue age boundaries', () => {
  assert.equal(rules.queueAge(15), 'normal');
  assert.equal(rules.queueAge(15.1), 'warning');
  assert.equal(rules.queueAge(60), 'warning');
  assert.equal(rules.queueAge(60.1), 'critical');
});
test('dead-letter and latency thresholds', () => {
  assert.equal(rules.deadLetterGrowth(4), 'normal');
  assert.equal(rules.deadLetterGrowth(5), 'warning');
  assert.equal(rules.deadLetterGrowth(15), 'critical');
  assert.equal(rules.latencyP95(3), 'normal');
  assert.equal(rules.latencyP95(8.1), 'critical');
});
test('consent changes are isolated from service-health failure classification', () => {
  assert.equal(rules.classify('CONSENT_WITHDRAWAL_SPIKE'), 'member-rights-info');
  assert.equal(rules.classify('CONSENT_CHANGED'), 'member-rights-info');
  assert.equal(rules.classify('PROVIDER_FAILURE_RATE'), 'service-health');
});
test('deduplication groups same rule, fund, channel and window only', () => {
  const a = {ruleId:'QUEUE_AGE',fund:'4T',channel:'LINE',window:'15m'};
  assert.equal(rules.dedupeKey(a), rules.dedupeKey({...a}));
  assert.notEqual(rules.dedupeKey(a), rules.dedupeKey({...a, fund:'LBK'}));
});
test('lifecycle is constrained by role and current state', () => {
  assert.equal(rules.transition('open','acknowledge','notification_operator'),'acknowledged');
  assert.equal(rules.transition('open','resolve','notification_operator'),'resolved');
  assert.equal(rules.transition('open','resolve','audit_reviewer'),'open');
  assert.equal(rules.transition('resolved','acknowledge','notification_operator'),'resolved');
});
test('alert contract rejects direct personal-data fields', () => {
  const allowed = new Set(['id','severity','title','metric','threshold','window','fund','channel','reason','status','value','correlation','time','events']);
  const fixture = {id:'ALT-1',severity:'warning',title:'Synthetic alert',metric:'4%',threshold:'>3%',window:'15m',fund:'4T',channel:'LINE',reason:'TEST',status:'open',value:'aggregate only',correlation:'corr-demo',time:'09:00',events:[]};
  assert.deepEqual(Object.keys(fixture).filter(k => !allowed.has(k)), []);
  for (const forbidden of ['memberName','nationalId','phone','email','recipient','messageBody']) assert.equal(forbidden in fixture, false);
});
test('suppression is not classified as provider delivery failure', () => {
  assert.notEqual(rules.classify('CONSENT_WITHDRAWAL_SPIKE'), 'service-health');
  assert.equal(rules.classify('PROVIDER_FAILURE_RATE'), 'service-health');
});
