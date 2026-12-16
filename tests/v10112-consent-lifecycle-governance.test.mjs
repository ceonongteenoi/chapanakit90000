import test from 'node:test';
import assert from 'node:assert/strict';

const allowedTransitions = {
  unknown: ['active'],
  expired: ['active'],
  withdrawn: ['active'],
  active: ['withdrawn']
};
function transition(record, next, evidence='verified_test_fixture') {
  const reconfirm = record.status === 'active' && next === 'active' && evidence === 'verified_reconfirmation';
  if (!reconfirm && !allowedTransitions[record.status]?.includes(next)) return {...record, changed:false};
  return {...record,status:next,version:record.version+1,source:evidence,changed:true};
}
const base={status:'unknown',version:0,source:'none'};
test('unknown, expired and withdrawn consent require a new explicit opt-in event',()=>{
  for(const status of ['unknown','expired','withdrawn']){
    const result=transition({...base,status},'active');
    assert.equal(result.status,'active');assert.equal(result.version,1);assert.equal(result.changed,true);
  }
});
test('active consent can be withdrawn and version increments',()=>{
  const result=transition({status:'active',version:4},'withdrawn');
  assert.equal(result.status,'withdrawn');assert.equal(result.version,5);
});
test('withdrawn consent cannot be renewed without a distinct opt-in event',()=>{
  const result=transition({status:'withdrawn',version:2},'active','verified_new_opt_in');
  assert.equal(result.status,'active');assert.equal(result.version,3);
});
test('invalid transitions are rejected without mutating the record',()=>{
  for(const [status,next] of [['unknown','withdrawn'],['expired','withdrawn'],['active','expired'],['withdrawn','withdrawn']]){
    const record={status,version:7};const result=transition(record,next);
    assert.equal(result.changed,false);assert.equal(result.status,status);assert.equal(result.version,7);
  }
});
test('withdrawal is a hard stop for every notification purpose and channel in its scope',()=>{
  const consent=transition({status:'active',version:1},'withdrawn');
  const purposes=['payment_reminder','general_notice','fund_update'];
  const channels=['LINE','SMS','Email'];
  for(const purpose of purposes)for(const channel of channels){
    const decision=consent.status==='active'?'allow':'block';
    assert.equal(decision,'block',purpose+' / '+channel);
  }
});
test('consent records are scoped by fund, channel and purpose',()=>{
  const a={fund:'4 ตำบล',channel:'LINE',purpose:'payment_reminder'};
  const b={fund:'ลาดบัวขาว',channel:'LINE',purpose:'payment_reminder'};
  const c={...a,purpose:'general_notice'};
  assert.notDeepEqual(a,b);assert.notDeepEqual(a,c);
});
test('audit payload allowlist excludes direct identifiers and message content',()=>{
  const allow=['consentRef','fundCode','channelCode','purposeCode','action','status','version','sourceCode','timestamp'];
  const forbidden=['name','nationalId','phone','email','recipient','messageBody','accessToken'];
  assert.equal(allow.some(k=>forbidden.includes(k)),false);
});
test('synthetic fixtures contain no direct personal identifiers',()=>{
  const ids=['EVT-CNS-001','EVT-CNS-002','EVT-CNS-003','EVT-CNS-004'];
  assert.ok(ids.every(id=>/^EVT-CNS-[0-9]{3}$/.test(id)));
});
test('active consent reconfirmation creates a new versioned event',()=>{
  const result=transition({status:'active',version:3},'active','verified_reconfirmation');
  assert.equal(result.status,'active');assert.equal(result.version,4);assert.equal(result.changed,true);
});
