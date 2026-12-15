import test from 'node:test';
import assert from 'node:assert/strict';
const scope=(fund,purpose,channel)=>({fund,purpose,channel});
function createModel(){
 const messages=[
  {id:'a',...scope('fund4','application','line'),status:'queued'},
  {id:'b',...scope('fund4','application','line'),status:'sent'},
  {id:'c',...scope('fund4','payment','line'),status:'queued'},
  {id:'d',...scope('ladbuakhao','application','line'),status:'queued'}
 ];
 const consent=new Map(),audit=[],key=s=>[s.fund,s.purpose,s.channel].join('|');
 return {messages,audit,consent,
  withdraw(s,actor='member'){const k=key(s);if(consent.get(k)===false)return 0;consent.set(k,false);let count=0;for(const m of messages){if(m.fund===s.fund&&m.purpose===s.purpose&&m.channel===s.channel&&m.status==='queued'){m.status='suppressed';count++;audit.push({type:'message.suppressed',id:m.id,actor});}}audit.push({type:'consent.withdrawn',scope:k,actor});return count;},
  grant(s,actor='member'){if(actor!=='member')throw Error('affirmative_member_action_required');const k=key(s);consent.set(k,true);audit.push({type:'consent.granted',scope:k,actor,version:audit.filter(x=>x.type==='consent.granted'&&x.scope===k).length+1});},
  mayDispatch(s){return consent.get(key(s))!==false;}
 };
}
test('withdrawal suppresses only queued messages in exact tuple',()=>{const m=createModel();assert.equal(m.withdraw(scope('fund4','application','line')),1);assert.deepEqual(m.messages.map(x=>x.status),['suppressed','sent','queued','queued']);});
test('sent messages cannot be recalled',()=>{const m=createModel();m.withdraw(scope('fund4','application','line'));assert.equal(m.messages.find(x=>x.id==='b').status,'sent');});
test('repeated withdrawal is idempotent',()=>{const m=createModel(),s=scope('fund4','application','line');assert.equal(m.withdraw(s),1);assert.equal(m.withdraw(s),0);assert.equal(m.audit.filter(x=>x.type==='consent.withdrawn').length,1);});
test('dispatch re-check denies a withdrawn scope',()=>{const m=createModel(),s=scope('fund4','application','line');assert.equal(m.mayDispatch(s),true);m.withdraw(s);assert.equal(m.mayDispatch(s),false);});
test('staff cannot silently grant consent',()=>{const m=createModel();assert.throws(()=>m.grant(scope('fund4','news','line'),'staff'),/affirmative_member_action_required/);});
test('member re-grant creates a fresh consent grant audit event',()=>{const m=createModel(),s=scope('fund4','application','line');m.withdraw(s);m.grant(s);assert.equal(m.mayDispatch(s),true);assert.equal(m.audit.filter(x=>x.type==='consent.granted').length,1);});
test('history fixture omits recipient destination and message body',()=>{const history=[{event:'application.received',fund:'fund4',channel:'line',status:'delivered'}];const serialized=JSON.stringify(history).toLowerCase();assert.equal(serialized.includes('phone'),false);assert.equal(serialized.includes('emailaddress'),false);assert.equal(serialized.includes('messagebody'),false);});
