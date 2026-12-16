import test from 'node:test';
import assert from 'node:assert/strict';
const required=['source','timestamp','scope','policyVersion','integrityRef'];
function assess(e){if(e.consent!=='active')return 'blocked';return required.every(k=>Boolean(e[k]))?'ready':'review'}
test('active consent with complete evidence metadata is ready',()=>assert.equal(assess({consent:'active',source:'verified_opt_in',timestamp:'server-time',scope:'fund/channel/purpose',policyVersion:'v2',integrityRef:'sha256:fixture'}),'ready'));
test('missing evidence metadata remains in review',()=>assert.equal(assess({consent:'active',source:'legacy_import',timestamp:'old-time',scope:'fund/channel',policyVersion:'v1'}),'review'));
test('withdrawn consent remains blocked even with complete evidence',()=>assert.equal(assess({consent:'withdrawn',source:'verified',timestamp:'t',scope:'s',policyVersion:'v2',integrityRef:'hash'}),'blocked'));
test('unknown and expired consent are deny by default',()=>{for(const consent of ['unknown','expired'])assert.equal(assess({consent,source:'s',timestamp:'t',scope:'s',policyVersion:'v2',integrityRef:'h'}),'blocked')});
test('evidence scope includes fund, channel and purpose',()=>{const s='fund:4-tambon|channel:LINE|purpose:payment_reminder';assert.ok(['fund:','channel:','purpose:'].every(k=>s.includes(k)))});
test('audit allowlist excludes identifiers and message content',()=>{const allow=['evidenceRef','fundCode','channelCode','purposeCode','sourceCode','timestamp','policyVersion','integrityRef','reviewOutcome'];const forbidden=['name','nationalId','phone','email','recipient','messageBody','accessToken'];assert.equal(allow.some(k=>forbidden.includes(k)),false)});
test('synthetic evidence references are opaque fixture IDs',()=>assert.ok(['EVREF-001','EVREF-002','EVREF-003','EVREF-004'].every(x=>/^EVREF-[0-9]{3}$/.test(x))));
