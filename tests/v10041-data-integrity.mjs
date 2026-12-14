import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function v10041AnalyzeBackup(state){');
const end=html.indexOf('CHG.importFile=el=>{',start);
assert.ok(start>=0&&end>start,'V100.41 analyzer must exist');
const context={};
vm.runInNewContext(html.slice(start,end)+';this.analyze=v10041AnalyzeBackup;',context);

const good={funds:[{id:'F1'}],members:[{id:'M1',funds:['F1']}],apps:[{id:'A1',no:'APP-1'}],pays:[{id:'P1',memberId:'M1',fundId:'F1',amount:100,date:'2026-12-12'}],exps:[],claims:[],levies:[],users:[],audit:[],notes:[],views:[]};
const clean=context.analyze(good);
assert.equal(clean.ok,true);
assert.equal(clean.errors.length,0);
assert.equal(clean.counts.members,1);
assert.equal(clean.counts.pays,1);

const duplicate=structuredClone(good);
duplicate.members.push({id:'M1'});
assert.equal(context.analyze(duplicate).ok,false);
assert.ok(context.analyze(duplicate).errors.some(x=>x.code==='DUPLICATE_ID'));

const orphan=structuredClone(good);
orphan.pays[0].memberId='M-NOT-FOUND';
assert.equal(context.analyze(orphan).ok,false);
assert.ok(context.analyze(orphan).errors.some(x=>x.code==='PAYMENT_REFERENCE'));

const badAmount=structuredClone(good);
badAmount.pays[0].amount=-1;
assert.equal(context.analyze(badAmount).ok,false);
assert.ok(context.analyze(badAmount).errors.some(x=>x.code==='INVALID_AMOUNT'));

const warn=structuredClone(good);
warn.members[0].funds=['F-MISSING'];
assert.equal(context.analyze(warn).ok,true);
assert.ok(context.analyze(warn).warnings.some(x=>x.code==='MEMBER_FUND_MISSING'));

const badDate=structuredClone(good);
badDate.pays[0].date='12/12/2569';
assert.ok(context.analyze(badDate).warnings.some(x=>x.code==='DATE_FORMAT'));

const malformed={members:[],pays:[] ,funds:[],apps:[],exps:[],claims:[],levies:[],users:[],audit:[],notes:[],views:[]};
malformed.apps={};
assert.equal(context.analyze(malformed).ok,false);
assert.ok(context.analyze(malformed).errors.some(x=>x.code==='BAD_COLLECTION'));

console.log('V100.41 integrity tests passed: clean backup, duplicate IDs, orphan payment references, negative amounts, warnings, invalid dates and malformed collections.');
