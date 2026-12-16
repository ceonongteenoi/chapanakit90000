import test from 'node:test';
import assert from 'node:assert/strict';

const runbooks = {
 providerFailure: ['scope','provider-status','prevent-duplicate-retry','queue-and-dlq','escalate','limited-recovery'],
 backlog: ['age','cause','idempotency','drain-rate','escalate'],
 deadLetter: ['delta','reason-code','pause-unsafe-replay','fund-impact','approve-recovery'],
 consent: ['classify-rights','respect-latest-consent','aggregate-only','non-coercive-contact','minimal-audit'],
 latency: ['confirm-window','locate-layer','recent-change','correlate-errors','escalation']
};
const guardrails = {
 isServiceFailure(event) { return !['CONSENT_WITHDRAWAL','CONSENT_CHANGED','CONSENT_REVOKED'].includes(event); },
 canReplay({rootCauseResolved,idempotent,approved}) { return rootCauseResolved===true && idempotent===true && approved===true; },
 canSend({consent,authorizedChannel}) { return consent==='active' && authorizedChannel===true; },
 canClose({causeKnown,recoveryVerified,ownerConfirmed}) { return !!causeKnown && !!recoveryVerified && !!ownerConfirmed; },
 logFields(fields) { const forbidden=['memberName','nationalId','phone','email','recipient','messageBody']; return fields.every(k=>!forbidden.includes(k)); }
};

test('all five operational playbooks have ordered steps',()=>{
 for(const [name,steps] of Object.entries(runbooks)){assert.ok(steps.length>=5,name);assert.equal(new Set(steps).size,steps.length,name);}
});
test('provider incident playbook requires duplicate prevention and escalation',()=>{
 assert.ok(runbooks.providerFailure.includes('prevent-duplicate-retry'));
 assert.ok(runbooks.providerFailure.includes('escalate'));
});
test('dead-letter recovery requires root-cause review before replay',()=>{
 assert.ok(runbooks.deadLetter.indexOf('pause-unsafe-replay')<runbooks.deadLetter.indexOf('approve-recovery'));
});
test('consent events never classify as provider service failure',()=>{
 for(const e of ['CONSENT_WITHDRAWAL','CONSENT_CHANGED','CONSENT_REVOKED'])assert.equal(guardrails.isServiceFailure(e),false);
 assert.equal(guardrails.isServiceFailure('PROVIDER_FAILURE_RATE'),true);
});
test('replay requires resolved cause, idempotency and explicit approval',()=>{
 assert.equal(guardrails.canReplay({rootCauseResolved:true,idempotent:true,approved:true}),true);
 assert.equal(guardrails.canReplay({rootCauseResolved:true,idempotent:false,approved:true}),false);
 assert.equal(guardrails.canReplay({rootCauseResolved:true,idempotent:true,approved:false}),false);
});
test('sending requires current active consent and authorized channel',()=>{
 assert.equal(guardrails.canSend({consent:'active',authorizedChannel:true}),true);
 assert.equal(guardrails.canSend({consent:'withdrawn',authorizedChannel:true}),false);
 assert.equal(guardrails.canSend({consent:'active',authorizedChannel:false}),false);
});
test('incident cannot close until cause, recovery and owner confirmation',()=>{
 assert.equal(guardrails.canClose({causeKnown:true,recoveryVerified:true,ownerConfirmed:true}),true);
 assert.equal(guardrails.canClose({causeKnown:true,recoveryVerified:false,ownerConfirmed:true}),false);
});
test('incident log schema excludes direct personal identifiers and content',()=>{
 assert.equal(guardrails.logFields(['incidentRef','timestamp','reasonCode','aggregateMetric','correlationRef']),true);
 for(const f of ['memberName','nationalId','phone','email','recipient','messageBody'])assert.equal(guardrails.logFields(['incidentRef',f]),false);
});
