import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const marker='/* V100.44: presentation-only login polish.';
const start=html.indexOf(marker);
const end=html.indexOf('</script>',start);
assert.ok(start>=0&&end>start,'V100.44 login interaction script must exist');
const source=html.slice(start,end);

function makeClassList(){
  const values=new Set();
  return {add:value=>values.add(value),remove:value=>values.delete(value),contains:value=>values.has(value)};
}
function setup(original){
  const attributes=new Map();
  const handlers={};
  let insertedControl=null;
  const password={
    type:'password',classList:makeClassList(),focused:false,
    focus(){this.focused=true;},
    addEventListener(name,fn){this['on'+name]=fn;},
    insertAdjacentElement(position,node){insertedControl=node;},
  };
  const submit={disabled:false,textContent:'เข้าสู่ระบบ',classList:makeClassList()};
  const msg={textContent:'',className:'',attributes:new Map(),setAttribute(k,v){this.attributes.set(k,v);}};
  const login={hidden:false};
  const form={querySelector(selector){
    if(selector==='input[name="p"]')return password;
    if(selector==='button[type="submit"]')return submit;
    return null;
  }};
  const overlays=[];
  const timers=[];
  const document={
    getElementById(id){return id==='staffForm'?form:id==='lmsg'?msg:id==='login'?login:null;},
    createElement(tag){
      return {tagName:tag,className:'',textContent:'',innerHTML:'',attributes,
        setAttribute(k,v){this.attributes.set(k,v);},
        addEventListener(name,fn){this['on'+name]=fn;},
        remove(){this.removed=true;}};
    },
    body:{appendChild(node){overlays.push(node);}}
  };
  const F={staffLogin:original};
  vm.runInNewContext(source,{document,F,setTimeout:(fn,ms)=>timers.push({fn,ms})});
  return {F,form,password,submit,msg,login,overlays,timers,handlers,toggle:insertedControl};
}

{
  const env=setup(async()=>{});
  assert.ok(env.toggle,'password visibility button must be inserted');
  assert.equal(env.toggle.textContent,'แสดง');
  assert.equal(env.toggle.attributes.get('aria-pressed'),'false');
  env.toggle.onclick();
  assert.equal(env.password.type,'text');
  assert.equal(env.toggle.textContent,'ซ่อน');
  assert.equal(env.toggle.attributes.get('aria-pressed'),'true');
  assert.equal(env.password.focused,true,'password field regains focus after toggling');
  env.toggle.onclick();
  assert.equal(env.password.type,'password');
  assert.equal(env.toggle.textContent,'แสดง');
  assert.equal(env.toggle.attributes.get('aria-pressed'),'false');
}
{
  let calls=0;
  const env=setup(async()=>{calls++;env.msg.textContent='รหัสผ่านไม่ถูกต้อง';});
  await env.F.staffLogin(env.form);
  assert.equal(calls,1,'the original authentication handler must be invoked once');
  assert.equal(env.password.classList.contains('login-invalid'),true,'failed login must mark the password field');
  assert.equal(env.submit.disabled,false,'submit must be re-enabled after an ordinary login failure');
  assert.equal(env.submit.classList.contains('login-busy'),false,'loading state must be cleared after failure');
  assert.equal(env.overlays.length,0,'failed login must not show a success overlay');
}
{
  const env=setup(async()=>{throw new Error('network failure');});
  await env.F.staffLogin(env.form);
  assert.equal(env.msg.textContent,'ไม่สามารถตรวจสอบรหัสผ่านได้ กรุณาลองอีกครั้ง');
  assert.equal(env.msg.className,'bn bad');
  assert.equal(env.password.classList.contains('login-invalid'),true);
  assert.equal(env.submit.disabled,false,'submit must be re-enabled after a thrown error');
}
{
  const env=setup(async()=>{env.login.hidden=true;});
  await env.F.staffLogin(env.form);
  assert.equal(env.overlays.length,1,'successful authentication must show one success overlay');
  assert.equal(env.overlays[0].attributes.get('role'),'status');
  assert.equal(env.overlays[0].attributes.get('aria-live'),'polite');
  assert.equal(env.submit.disabled,true,'submit remains locked while the authenticated workspace replaces login');
  assert.equal(env.timers.length,1,'success overlay must have a bounded lifetime');
  env.timers[0].fn();
  assert.equal(env.overlays[0].removed,true,'success overlay must remove itself');
}
console.log('V100.45 login runtime QA passed: original handler, failure recovery, thrown-error recovery and success feedback.');
