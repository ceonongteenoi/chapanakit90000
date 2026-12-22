import test from 'node:test';
import assert from 'node:assert/strict';
const roles=new Set(['admin','executive','treasurer','registrar','collector','auditor','member']);
function valid(p){return !!p&&roles.has(p.role)&&typeof p.active==='boolean'&&Number.isSafeInteger(p.revision)&&p.revision>0;}
function gate({desired,providerReadback,latestCanonical}){
 if(!valid(desired)||!valid(latestCanonical)) return 'invalid_canonical_state';
 if(!valid(providerReadback)) return 'readback_unknown_retry';
 if(latestCanonical.revision>desired.revision) return 'superseded_enqueue_latest';
 if(latestCanonical.revision<desired.revision) return 'canonical_regression_review';
 if(providerReadback.revision>latestCanonical.revision) return 'provider_ahead_review';
 if(providerReadback.revision<desired.revision) return 'provider_not_current_retry';
 if(providerReadback.role!==desired.role||providerReadback.active!==desired.active) return 'provider_conflict_review';
 if(latestCanonical.role!==desired.role||latestCanonical.active!==desired.active) return 'canonical_changed_retry';
 return 'safe_to_ack';
}
function acknowledge(state,result){if(result!=='safe_to_ack') throw Error('ack_blocked');state.completed=true;return state;}
test('ack only when provider read-back and latest canonical state match desired revision',()=>{const p={role:'registrar',active:true,revision:4};assert.equal(gate({desired:p,providerReadback:{...p},latestCanonical:{...p}}),'safe_to_ack');});
test('canonical revision advanced during provider call; stale job is superseded',()=>assert.equal(gate({desired:{role:'registrar',active:true,revision:4},providerReadback:{role:'registrar',active:true,revision:4},latestCanonical:{role:'auditor',active:true,revision:5}}),'superseded_enqueue_latest'));
test('canonical changed at same revision is a consistency conflict',()=>assert.equal(gate({desired:{role:'registrar',active:true,revision:4},providerReadback:{role:'registrar',active:true,revision:4},latestCanonical:{role:'auditor',active:true,revision:4}}),'canonical_changed_retry'));
test('provider read-back older than desired remains retryable',()=>assert.equal(gate({desired:{role:'registrar',active:true,revision:4},providerReadback:{role:'member',active:true,revision:3},latestCanonical:{role:'registrar',active:true,revision:4}}),'provider_not_current_retry'));
test('provider read-back ahead of canonical requires review',()=>assert.equal(gate({desired:{role:'registrar',active:true,revision:4},providerReadback:{role:'auditor',active:true,revision:5},latestCanonical:{role:'registrar',active:true,revision:4}}),'provider_ahead_review'));
test('unknown read-back never permits acknowledgement',()=>assert.equal(gate({desired:{role:'registrar',active:true,revision:4},providerReadback:null,latestCanonical:{role:'registrar',active:true,revision:4}}),'readback_unknown_retry'));
test('same revision provider mismatch requires review',()=>assert.equal(gate({desired:{role:'admin',active:true,revision:4},providerReadback:{role:'member',active:true,revision:4},latestCanonical:{role:'admin',active:true,revision:4}}),'provider_conflict_review'));
test('invalid canonical profile blocks acknowledgement',()=>assert.equal(gate({desired:{role:'admin',active:true,revision:4},providerReadback:{role:'admin',active:true,revision:4},latestCanonical:{role:'root',active:true,revision:4}}),'invalid_canonical_state'));
test('acknowledgement function rejects every non-safe outcome',()=>{for(const outcome of ['superseded_enqueue_latest','readback_unknown_retry','provider_conflict_review','canonical_changed_retry'])assert.throws(()=>acknowledge({},outcome),/ack_blocked/);});
test('deactivation can be acknowledged only after exact provider and canonical match',()=>{const p={role:'member',active:false,revision:9};assert.equal(gate({desired:p,providerReadback:{...p},latestCanonical:{...p}}),'safe_to_ack');});