import { strict as assert } from "node:assert";
import { createMemberPortalHandler } from "../supabase/functions/member-portal/index.ts";

const encoder = new TextEncoder();
const b64 = (bytes:Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
const hex = (bytes:Uint8Array) => Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
async function hashText(value:string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",encoder.encode(value))));
}
async function derive(value:string,salt:Uint8Array,iterations:number) {
  const key=await crypto.subtle.importKey("raw",encoder.encode(value),"PBKDF2",false,["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:salt.slice().buffer,iterations},key,256));
}

class Query {
  op="select"; payload:any=null; filters:Array<(row:any)=>boolean>=[]; returning=false; one:"maybe"|"single"|null=null; rangeValue:[number,number]|null=null; limitValue:number|null=null;
  constructor(private db:FakeDb,private table:string){}
  select(_columns?:string,_options?:any){if(this.op!=="select")this.returning=true;return this;}
  insert(value:any){this.op="insert";this.payload=value;return this;}
  update(value:any){this.op="update";this.payload=value;return this;}
  upsert(value:any,_options?:any){this.op="upsert";this.payload=value;return this;}
  eq(key:string,value:any){this.filters.push(r=>r[key]===value);return this;}
  neq(key:string,value:any){this.filters.push(r=>r[key]!==value);return this;}
  is(key:string,value:any){this.filters.push(r=>value===null?r[key]===null||r[key]===undefined:r[key]===value);return this;}
  or(expression:string){
    const match=expression.match(/^locked_until\.is\.null,locked_until\.lte\.(.+)$/);
    if(match){const cutoff=Date.parse(match[1]);this.filters.push(r=>!r.locked_until||Date.parse(r.locked_until)<=cutoff);}
    return this;
  }
  order(_key:string,_options?:any){return this;}
  range(start:number,end:number){this.rangeValue=[start,end];return this;}
  limit(value:number){this.limitValue=value;return this;}
  maybeSingle(){this.one="maybe";return this.execute();}
  single(){this.one="single";return this.execute();}
  async execute():Promise<any>{
    const failureKey=this.table+":"+this.op;
    const injected=this.db.failures.get(failureKey);
    if(injected){this.db.failures.delete(failureKey);return {data:null,error:injected,count:null};}
    const rows=this.db.tables[this.table] ||= [];
    let selected:any[]=[];
    if(this.op==="insert"){
      const incoming=Array.isArray(this.payload)?this.payload:[this.payload];
      selected=incoming.map((r:any)=>({...r,id:r.id||crypto.randomUUID()}));
      rows.push(...selected);
      if(!this.returning)return {data:null,error:null,count:null};
    }else if(this.op==="upsert"){
      const incoming=Array.isArray(this.payload)?this.payload:[this.payload];
      selected=incoming.map((r:any)=>{
        const existing=rows.find(x=>x.member_id===r.member_id);
        if(existing){Object.assign(existing,r);return existing;}
        const created={...r,id:r.id||crypto.randomUUID()};rows.push(created);return created;
      });
      if(!this.returning)return {data:null,error:null,count:null};
    }else if(this.op==="update"){
      selected=rows.filter(r=>this.filters.every(fn=>fn(r)));
      selected.forEach(r=>Object.assign(r,this.payload));
      if(!this.returning)return {data:null,error:null,count:null};
    }else{
      selected=rows.filter(r=>this.filters.every(fn=>fn(r)));
    }
    const count=selected.length;
    if(this.rangeValue)selected=selected.slice(this.rangeValue[0],this.rangeValue[1]+1);
    if(this.limitValue!==null)selected=selected.slice(0,this.limitValue);
    if(this.one){
      if(selected.length>1)return {data:null,error:{message:"multiple rows"}};
      if(this.one==="single"&&selected.length===0)return {data:null,error:{message:"no rows"}};
      return {data:selected[0]||null,error:null,count};
    }
    return {data:selected,error:null,count};
  }
  then(resolve:any,reject:any){return this.execute().then(resolve,reject);}
}

class FakeDb {
  tables:Record<string,any[]>={};
  failures=new Map<string,any>();
  counters=new Map<string,{started:number,count:number}>();
  from(table:string){return new Query(this,table);}
  auth={getUser:async(_token:string)=>({data:{user:{id:"staff-test"}},error:null})};
  async rpc(name:string,args:any){
    const creds=this.tables.v67_member_portal_credentials||[];
    if(name==="v67_member_portal_check_ip_rate_limit"){
      const now=Date.now(), windowMs=args.p_window_seconds*1000;
      let entry=this.counters.get(args.p_key_hash);
      if(!entry||entry.started+windowMs<=now)entry={started:now,count:0};
      entry.count++;this.counters.set(args.p_key_hash,entry);
      return {data:[{allowed:entry.count<=args.p_limit,remaining:Math.max(args.p_limit-entry.count,0),retry_after_seconds:Math.max(1,Math.ceil((entry.started+windowMs-now)/1000)),request_count:entry.count}],error:null};
    }
    const memberId=args.p_member_id, row=creds.find(c=>c.member_id===memberId);
    if(!row)return {data:null,error:{message:"credential missing"}};
    if(name==="v67_member_portal_record_failed_attempt"){
      row.failed_attempts=(row.failed_attempts||0)+1;
      if(row.failed_attempts>=5)row.locked_until=new Date(Date.now()+15*60*1000).toISOString();
      return {data:[{is_locked:!!row.locked_until,failed_attempts:row.failed_attempts}],error:null};
    }
    if(name==="v67_member_portal_record_success"){
      if(row.locked_until&&Date.parse(row.locked_until)>Date.now())return {data:false,error:null};
      row.failed_attempts=0;row.locked_until=null;row.last_login_at=new Date().toISOString();
      return {data:true,error:null};
    }
    return {data:null,error:{message:"unexpected RPC "+name}};
  }
}

async function fixture(){
  const db=new FakeDb();
  const memberId=crypto.randomUUID(), idCard="1234567890123", pin="654321";
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const pinHash=await derive(pin,salt,100000);
  db.tables.v67_members=[{id:memberId,member_code:"T-0001",id_card_hash:await hashText(idCard),prefix:"นาย",first_name:"ทดสอบ",last_name:"ระบบ",full_name:"นาย ทดสอบ ระบบ",phone:null,member_status:"active",applied_at:null,coverage_start:null,tambon_id:null}];
  db.tables.v67_member_portal_credentials=[{member_id:memberId,pin_salt:b64(salt),pin_hash:b64(pinHash),iterations:100000,failed_attempts:0,locked_until:null,username:null,password_salt:null,password_hash:null,password_iterations:null,activated_at:null}];
  db.tables.v67_payments=[];db.tables.v67_tambons=[];db.tables.v67_member_portal_sessions=[];db.tables.v67_member_portal_events=[];
  const handler=createMemberPortalHandler({createClient:()=>db,env:(key:string)=>key==="SUPABASE_URL"?"https://example.supabase.co":key==="SUPABASE_SERVICE_ROLE_KEY"?"test-service-key":undefined});
  const request=async(action:string,body:any={},token?:string,ip="203.0.113.10")=>{
    const response=await handler(new Request("https://edge.test/member-portal",{method:"POST",headers:{"Content-Type":"application/json","cf-connecting-ip":ip,...(token?{Authorization:"Bearer "+token}:{})},body:JSON.stringify({action,...body})}));
    return {status:response.status,headers:response.headers,body:await response.json()};
  };
  return {db,memberId,idCard,pin,request};
}

Deno.test("member lifecycle: activate, login, change username/password, retain current session and logout",async()=>{
  const {db,idCard,pin,request}=await fixture();
  const activation=await request("member_activate",{id_card:idCard,pin,username:"member_01",password:"start123"});
  assert.equal(activation.status,200);
  assert.ok(activation.body.session_token.startsWith("mp_"));
  assert.equal(activation.body.member.username,"member_01");
  const credential=db.tables.v67_member_portal_credentials[0];
  assert.notEqual(credential.pin_hash,pin);
  assert.ok(credential.activated_at);
  assert.equal(credential.failed_attempts,0);

  const login=await request("member_login",{username:"MEMBER_01",password:"start123"});
  assert.equal(login.status,200);
  const session=login.body.session_token;
  const me=await request("member_me",{},session);
  assert.equal(me.status,200);
  assert.equal(me.body.member.username,"member_01");

  const usernameChange=await request("member_change_username",{current_password:"start123",username:"member_02"},session);
  assert.equal(usernameChange.status,200);
  assert.equal(usernameChange.body.username,"member_02");
  const afterUsernameChange=await request("member_me",{},session);
  assert.equal(afterUsernameChange.status,200);
  const oldLogin=await request("member_login",{username:"member_01",password:"start123"});
  assert.equal(oldLogin.status,401);
  const newLogin=await request("member_login",{username:"member_02",password:"start123"});
  assert.equal(newLogin.status,200);

  const passwordChange=await request("member_change_password",{current_password:"start123",new_password:"changed123"},session);
  assert.equal(passwordChange.status,200);
  const newPasswordLogin=await request("member_login",{username:"member_02",password:"changed123"});
  assert.equal(newPasswordLogin.status,200);
  const oldPasswordLogin=await request("member_login",{username:"member_02",password:"start123"});
  assert.equal(oldPasswordLogin.status,401);
  const logout=await request("member_logout",{},session);
  assert.equal(logout.status,200);
  const afterLogout=await request("member_me",{},session);
  assert.equal(afterLogout.status,401);

  const actions=db.tables.v67_member_portal_events.map(e=>e.action);
  for(const action of ["member_activate","member_login","username_change","password_change","member_logout"])assert.ok(actions.includes(action));
});

Deno.test("PIN reset does not replace credentials when session revocation fails",async()=>{
  const {db,memberId,request}=await fixture();
  const credential=db.tables.v67_member_portal_credentials[0];
  credential.username="member_01";
  credential.password_salt=b64(crypto.getRandomValues(new Uint8Array(16)));
  credential.password_hash=b64(await derive("start123",Uint8Array.from(atob(credential.password_salt.replaceAll("-","+").replaceAll("_","/")+"=".repeat((4-credential.password_salt.length%4)%4)),c=>c.charCodeAt(0)),100000));
  credential.password_iterations=100000;
  credential.activated_at=new Date().toISOString();
  db.tables.v67_profiles=[{user_id:"staff-test",app_role:"admin",tambon_id:null,is_active:true}];
  db.failures.set("v67_member_portal_sessions:update",{message:"simulated session revocation failure"});
  const result=await request("set_pin",{member_id:memberId},"staff-test-token");
  assert.equal(result.status,500);
  assert.equal(db.tables.v67_member_portal_credentials[0].username,"member_01");
  assert.ok(db.tables.v67_member_portal_credentials[0].activated_at);
});

Deno.test("member session fails closed when session activity update errors",async()=>{
  const {db,idCard,pin,request}=await fixture();
  const activation=await request("member_activate",{id_card:idCard,pin,username:"member_01",password:"start123"});
  assert.equal(activation.status,200);
  db.failures.set("v67_member_portal_sessions:update",{message:"simulated session write failure"});
  const result=await request("member_me",{},activation.body.session_token);
  assert.equal(result.status,500);
});

Deno.test("member profile lookup failures are not converted into missing-data responses",async()=>{
  const {db,idCard,pin,request}=await fixture();
  const activation=await request("member_activate",{id_card:idCard,pin,username:"member_01",password:"start123"});
  assert.equal(activation.status,200);
  db.tables.v67_members[0].tambon_id="tambon-test";
  db.failures.set("v67_tambons:select",{message:"simulated tambon lookup failure"});
  const result=await request("member_me",{},activation.body.session_token);
  assert.equal(result.status,500);
});

Deno.test("staff auth and profile lookup infrastructure failures return server errors",async()=>{
  const authCase=await fixture();
  authCase.db.auth.getUser=async()=>({data:{user:null},error:{message:"simulated auth service failure"}} as any);
  const authResult=await authCase.request("set_pin",{member_id:authCase.memberId},"staff-test-token");
  assert.equal(authResult.status,500);

  const profileCase=await fixture();
  profileCase.db.tables.v67_profiles=[{user_id:"staff-test",app_role:"admin",tambon_id:null,is_active:true}];
  profileCase.db.failures.set("v67_profiles:select",{message:"simulated profile lookup failure"});
  const profileResult=await profileCase.request("set_pin",{member_id:profileCase.memberId},"staff-test-token");
  assert.equal(profileResult.status,500);
});

Deno.test("staff PIN issuance does not report a missing member when the database lookup fails",async()=>{
  const {db,memberId,request}=await fixture();
  db.tables.v67_profiles=[{user_id:"staff-test",app_role:"admin",tambon_id:null,is_active:true}];
  db.failures.set("v67_members:select",{message:"simulated member lookup failure"});
  const result=await request("set_pin",{member_id:memberId},"staff-test-token");
  assert.equal(result.status,500);
});

Deno.test("failed passwords increment atomic lockout; correct password is rejected during lockout",async()=>{
  const {db,idCard,pin,request}=await fixture();
  const activation=await request("member_activate",{id_card:idCard,pin,username:"member_01",password:"start123"});
  assert.equal(activation.status,200);
  for(let i=0;i<5;i++){
    const failed=await request("member_login",{username:"member_01",password:"wrong123"});
    assert.equal(failed.status,401);
  }
  assert.equal(db.tables.v67_member_portal_credentials[0].failed_attempts,5);
  assert.ok(db.tables.v67_member_portal_credentials[0].locked_until);
  const correct=await request("member_login",{username:"member_01",password:"start123"});
  assert.equal(correct.status,401);
});

Deno.test("missing trusted IP fails closed and request rate limits return Retry-After",async()=>{
  // Use a separate handler for the missing-header case.
  const {db,request}=await fixture();
  const handler=createMemberPortalHandler({createClient:()=>db,env:(key:string)=>key==="SUPABASE_URL"?"https://example.supabase.co":key==="SUPABASE_SERVICE_ROLE_KEY"?"test-service-key":undefined});
  const noIp=await handler(new Request("https://edge.test/member-portal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"member_login",username:"member_01",password:"start123"})}));
  assert.equal(noIp.status,503);
  let limited:any;
  for(let i=0;i<21;i++)limited=await request("member_activate",{},"","203.0.113.11");
  assert.equal(limited.status,429);
  assert.ok(limited.headers.get("Retry-After"));
});
