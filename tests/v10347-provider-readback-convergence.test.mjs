import test from 'node:test';
import assert from 'node:assert/strict';
const roles=new Set(['admin','executive','treasurer','registrar','collector','auditor','member']);
function compareReadback(desired,actual){
 if(!actual||typeof actual!=='object') return 'unknown_retry';
 if(!Number.isSafeInteger(actual.revision)||!roles.has(actual.role)||typeof actual.active!=='boolean') return 'unknown_retry';
 if(actual.revision>desired.revision) return 'superseded_by_newer_revision';
 if(actual.revision<desired.revision) return 'not_applied_retry';
 return actual.role===desired.role&&actual.active===desired.active?'confirmed':'conflict_review';
}
function mayComplete(outcome){return outcome==='confirmed'||outcome==='superseded_by_newer_revision';}
test('read-back matching desired revision and authority fields confirms outcome after timeout',()=>assert.equal(compareReadback({role:'registrar',active:true,revision:8},{role:'registrar',active:true,revision:8}),'confirmed'));
test('read-back older revision means retry, not completion',()=>assert.equal(compareReadback({role:'auditor',active:true,revision:9},{role:'member',active:true,revision:8}),'not_applied_retry'));
test('read-back newer revision supersedes stale work without rollback',()=>assert.equal(compareReadback({role:'auditor',active:true,revision:9},{role:'member',active:false,revision:10}),'superseded_by_newer_revision'));
test('same revision with conflicting role or active state requires review',()=>assert.equal(compareReadback({role:'admin',active:true,revision:4},{role:'member',active:true,revision:4}),'conflict_review'));
test('missing or malformed read-back is unknown and retryable',()=>{assert.equal(compareReadback({role:'admin',active:true,revision:2},null),'unknown_retry');assert.equal(compareReadback({role:'admin',active:true,revision:2},{role:'bad',active:true,revision:2}),'unknown_retry');});
test('only confirmed or superseded outcomes may close the stale job',()=>{assert.equal(mayComplete('confirmed'),true);assert.equal(mayComplete('superseded_by_newer_revision'),true);assert.equal(mayComplete('not_applied_retry'),false);assert.equal(mayComplete('unknown_retry'),false);assert.equal(mayComplete('conflict_review'),false);});
test('deactivation requires exact read-back confirmation at the same revision',()=>assert.equal(compareReadback({role:'member',active:false,revision:12},{role:'member',active:false,revision:12}),'confirmed'));
test('read-back comparison ignores unrelated provider profile fields',()=>assert.equal(compareReadback({role:'registrar',active:true,revision:3},{role:'registrar',active:true,revision:3,email:'private@example.test',updated_at:'today'}),'confirmed'));
test('invalid desired state is never confirmed',()=>assert.equal(compareReadback({role:'root',active:true,revision:1},{role:'root',active:true,revision:1}),'unknown_retry'));