import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { readJsonBody } from "../_shared/request-guards.js";
import { corsForRequest } from "../_shared/cors-allowlist.js";

const reply = (status:number, body:Record<string,unknown>) =>
  new Response(JSON.stringify(body), {status, headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const encoder = new TextEncoder();
const ITERATIONS = 310000;
const SESSION_HOURS = 12;
const IDLE_MINUTES = 30;
const GENERIC = "ข้อมูลยืนยันตัวตนไม่ถูกต้อง หรือยังไม่ได้เปิดใช้งานรหัสสมาชิก";

function b64(bytes:Uint8Array) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+","-").replaceAll("/","_").replaceAll("=","");
}
function unb64(s:string) {
  const x = s.replaceAll("-","+").replaceAll("_","/");
  const raw = atob(x + "=".repeat((4-x.length%4)%4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
async function derive(pin:string, salt:Uint8Array, iterations:number) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:saltBuffer,iterations},key,256));
}
function equal(a:Uint8Array,b:Uint8Array) {
  if(a.length!==b.length) return false;
  let d=0; for(let i=0;i<a.length;i++) d|=a[i]^b[i]; return d===0;
}
async function sha256Hex(value:string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(digest, b => b.toString(16).padStart(2,"0")).join("");
}
function randomPin() {
  const a = new Uint32Array(1); crypto.getRandomValues(a);
  return String(100000 + (a[0] % 900000));
}
function randomSessionToken() {
  return "mp_" + b64(crypto.getRandomValues(new Uint8Array(32)));
}
function bearer(req:Request) {
  return (req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"").trim();
}
async function issueSession(db:any, memberId:string) {
  const raw=randomSessionToken();
  const expiresAt=new Date(Date.now()+SESSION_HOURS*60*60*1000).toISOString();
  const {data,error}=await db.from("v67_member_portal_sessions").insert({
    member_id:memberId,token_hash:await sha256Hex(raw),expires_at:expiresAt,
    last_seen_at:new Date().toISOString()
  }).select("id").single();
  if(error) throw error;
  return {token:raw,expiresAt,sessionId:data.id};
}
async function getMemberSession(req:Request,db:any) {
  const raw=bearer(req);
  if(!raw.startsWith("mp_")) return {error:"กรุณาเข้าสู่ระบบสมาชิก"};
  const hash=await sha256Hex(raw);
  const {data:session,error}=await db.from("v67_member_portal_sessions")
    .select("id,member_id,expires_at,last_seen_at,revoked_at")
    .eq("token_hash",hash).maybeSingle();
  if(error||!session||session.revoked_at) return {error:"เซสชันสมาชิกไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่"};
  const now=Date.now();
  if(new Date(session.expires_at).getTime()<=now) {
    await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()}).eq("id",session.id);
    return {error:"เซสชันสมาชิกหมดอายุ กรุณาเข้าสู่ระบบใหม่"};
  }
  if(session.last_seen_at && now-new Date(session.last_seen_at).getTime()>IDLE_MINUTES*60*1000) {
    await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()}).eq("id",session.id);
    return {error:"ไม่มีการใช้งานเกิน 30 นาที กรุณาเข้าสู่ระบบใหม่"};
  }
  const {data:member,error:memberError}=await db.from("v67_members")
    .select("id,member_code,prefix,first_name,last_name,full_name,phone,member_status,applied_at,coverage_start,tambon_id")
    .eq("id",session.member_id).maybeSingle();
  if(memberError||!member) return {error:"ไม่พบข้อมูลสมาชิก"};
  await db.from("v67_member_portal_sessions").update({last_seen_at:new Date().toISOString()}).eq("id",session.id);
  return {session,member};
}
async function getTambon(db:any,tambonId:string|null) {
  if(!tambonId) return null;
  const {data}=await db.from("v67_tambons").select("name").eq("id",tambonId).maybeSingle();
  return data?.name||null;
}
function memberShape(m:any,tambon:string|null) {
  return {
    member_code:m.member_code,
    full_name:m.full_name||[m.prefix,m.first_name,m.last_name].filter(Boolean).join(" "),
    member_status:m.member_status,
    phone:m.phone||null,
    applied_at:m.applied_at,
    coverage_start:m.coverage_start,
    tambon
  };
}
async function recordPinAttempt(db:any,memberId:string,pinValid:boolean) {
  const {data,error}=await db.rpc("record_member_pin_attempt",{
    p_member_id:memberId,
    p_pin_valid:pinValid
  }).maybeSingle();
  if(error) throw error;
  if(!data) throw new Error("Atomic PIN counter returned no credential row");
  return data;
}
async function verifyPin(db:any,memberId:string,pin:string) {
  const {data:cred,error}=await db.from("v67_member_portal_credentials")
    .select("member_id,pin_salt,pin_hash,iterations,locked_until")
    .eq("member_id",memberId).maybeSingle();
  if(error||!cred) return {ok:false,missing:true};
  if(cred.locked_until && new Date(cred.locked_until).getTime()>Date.now())
    return {ok:false,locked:true};
  const computed=await derive(pin,unb64(cred.pin_salt),cred.iterations||ITERATIONS);
  const pinValid=equal(computed,unb64(cred.pin_hash));
  // The database serializes this state transition under the credential row lock.
  const attempt=await recordPinAttempt(db,memberId,pinValid);
  if(attempt.locked) return {ok:false,locked:true};
  if(!pinValid || !attempt.accepted) return {ok:false,locked:false};
  return {ok:true,cred};
}

async function handleRequest(req:Request){
  if(req.method!=="POST") return reply(405,{error:"Method not allowed"});
  try {
    const parsedBody=await readJsonBody(req);
    if(!parsedBody.ok) return reply(parsedBody.status,{error:parsedBody.error});
    const body=parsedBody.value as any;
    const url=Deno.env.get("SUPABASE_URL")||"";
    const secretMapRaw=Deno.env.get("SUPABASE_SECRET_KEYS");
    const secretMap=secretMapRaw?JSON.parse(secretMapRaw):{};
    const serviceKey=secretMap.default||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SECRET_KEY")||"";
    if(!url||!serviceKey) return reply(500,{error:"Server configuration missing"});
    const db=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const action=String(body.action||"");

    if(action==="member_login") {
      const idCard=String(body.id_card||"").replace(/\D/g,"");
      const pin=String(body.pin||"");
      if(!/^\d{13}$/.test(idCard) || !/^\d{6}$/.test(pin)) return reply(401,{error:GENERIC});
      const idCardHash=await sha256Hex(idCard);
      const {data:member,error:memberErr}=await db.from("v67_members")
        .select("id,member_code,prefix,first_name,last_name,full_name,phone,member_status,applied_at,coverage_start,tambon_id")
        .eq("id_card_hash",idCardHash).maybeSingle();
      if(memberErr||!member) return reply(401,{error:GENERIC});
      const verified=await verifyPin(db,member.id,pin);
      if(!verified.ok) {
        if(verified.locked) return reply(429,{error:"รหัสถูกระงับชั่วคราวจากการกรอกผิดหลายครั้ง กรุณาลองใหม่ภายหลัง"});
        return reply(401,{error:GENERIC});
      }
      const [paymentsResult,tambon]=await Promise.all([
        db.from("v67_payments").select("id,receipt_no,payment_type,payment_period,amount,payment_method,payment_status,paid_at",{count:"exact"})
          .eq("member_id",member.id).eq("payment_status","paid").order("paid_at",{ascending:false}).range(0,49),
        getTambon(db,member.tambon_id)
      ]);
      if(paymentsResult.error) throw paymentsResult.error;
      const payments=paymentsResult.data||[];
      const issued=await issueSession(db,member.id);
      await db.from("v67_member_portal_events").insert({
        action:"member_login",member_id:member.id,member_code:member.member_code,metadata:{channel:"member_portal"}
      });
      return reply(200,{
        session_token:issued.token,expires_at:issued.expiresAt,
        member:memberShape(member,tambon),payments,
        payments_total:paymentsResult.count||0
      });
    }

    if(["member_me","member_payments","member_change_pin","member_logout"].includes(action)) {
      const auth:any=await getMemberSession(req,db);
      if(auth.error) return reply(401,{error:auth.error});
      const {session,member}=auth as any;

      if(action==="member_me") {
        return reply(200,{member:memberShape(member,await getTambon(db,member.tambon_id)),expires_at:session.expires_at});
      }
      if(action==="member_payments") {
        const offset=Math.max(0,Math.min(5000,Number.isInteger(body.offset)?body.offset:0));
        const limit=Math.max(1,Math.min(50,Number.isInteger(body.limit)?body.limit:50));
        const {data,error,count}=await db.from("v67_payments")
          .select("id,receipt_no,payment_type,payment_period,amount,payment_method,payment_status,paid_at",{count:"exact"})
          .eq("member_id",member.id).eq("payment_status","paid")
          .order("paid_at",{ascending:false}).range(offset,offset+limit-1);
        if(error) throw error;
        return reply(200,{payments:data||[],offset,total:count||0,limit});
      }
      if(action==="member_change_pin") {
        const currentPin=String(body.current_pin||"");
        const newPin=String(body.new_pin||"");
        if(!/^\d{6}$/.test(currentPin)||!/^\d{6}$/.test(newPin)||currentPin===newPin)
          return reply(400,{error:"กรุณาตรวจสอบรหัสเดิมและรหัสใหม่ 6 หลัก"});
        const verified=await verifyPin(db,member.id,currentPin);
        if(!verified.ok) {
          if(verified.locked) return reply(429,{error:"รหัสถูกระงับชั่วคราว กรุณาลองใหม่ภายหลัง"});
          return reply(401,{error:GENERIC});
        }
        const salt=crypto.getRandomValues(new Uint8Array(16));
        const hash=await derive(newPin,salt,ITERATIONS);
        const {error:saveError}=await db.from("v67_member_portal_credentials").update({
          pin_salt:b64(salt),pin_hash:b64(hash),iterations:ITERATIONS,
          failed_attempts:0,locked_until:null,pin_updated_at:new Date().toISOString()
        }).eq("member_id",member.id);
        if(saveError) throw saveError;
        await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
          .eq("member_id",member.id).neq("id",session.id).is("revoked_at",null);
        await db.from("v67_member_portal_events").insert({
          action:"pin_change",member_id:member.id,member_code:member.member_code,
          metadata:{channel:"member_portal"}
        });
        return reply(200,{ok:true,message:"เปลี่ยนรหัสยืนยันเรียบร้อยแล้ว"});
      }
      if(action==="member_logout") {
        await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
          .eq("id",session.id);
        await db.from("v67_member_portal_events").insert({
          action:"member_logout",member_id:member.id,member_code:member.member_code,
          metadata:{channel:"member_portal"}
        });
        return reply(200,{ok:true});
      }
    }

    const accessToken=bearer(req);
    if(!accessToken) return reply(401,{error:"กรุณาเข้าสู่ระบบเจ้าหน้าที่"});
    const {data:auth,error:authError}=await db.auth.getUser(accessToken);
    if(authError||!auth?.user) return reply(401,{error:"เซสชันเจ้าหน้าที่ไม่ถูกต้อง"});
    const {data:profile,error:profileError}=await db.from("v67_profiles")
      .select("user_id,app_role,tambon_id,is_active").eq("user_id",auth.user.id).maybeSingle();
    if(profileError||!profile||profile.is_active!==true||!["admin","registrar"].includes(profile.app_role))
      return reply(403,{error:"เฉพาะผู้ดูแลระบบหรือเจ้าหน้าที่ทะเบียนที่เปิดใช้งานเท่านั้น"});

    if(action==="search_members") {
      const q=String(body.query||"").trim().slice(0,80);
      if(q.length<2) return reply(200,{members:[]});
      const safe=q.replace(/[,%()]/g,"");
      let query=db.from("v67_members").select("id,member_code,full_name,member_status,tambon_id")
        .or("member_code.ilike.%"+safe+"%,full_name.ilike.%"+safe+"%")
        .order("member_code").limit(30);
      if(profile.app_role==="registrar") {
        if(!profile.tambon_id) return reply(403,{error:"บัญชีทะเบียนยังไม่ได้กำหนดตำบล"});
        query=query.eq("tambon_id",profile.tambon_id);
      }
      const {data,error}=await query;
      if(error) throw error;
      return reply(200,{members:data||[]});
    }
    if(action==="set_pin") {
      const memberId=String(body.member_id||"");
      if(!memberId) return reply(400,{error:"ไม่พบรหัสสมาชิก"});
      let q=db.from("v67_members").select("id,member_code,full_name,tambon_id").eq("id",memberId);
      if(profile.app_role==="registrar") {
        if(!profile.tambon_id) return reply(403,{error:"บัญชีทะเบียนยังไม่ได้กำหนดตำบล"});
        q=q.eq("tambon_id",profile.tambon_id);
      }
      const {data:member,error}=await q.maybeSingle();
      if(error||!member) return reply(404,{error:"ไม่พบสมาชิก หรือไม่มีสิทธิ์จัดการสมาชิกนี้"});
      const pin=randomPin();
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const hash=await derive(pin,salt,ITERATIONS);
      const {error:saveError}=await db.from("v67_member_portal_credentials").upsert({
        member_id:member.id,pin_salt:b64(salt),pin_hash:b64(hash),iterations:ITERATIONS,
        failed_attempts:0,locked_until:null,pin_updated_at:new Date().toISOString(),created_by:auth.user.id
      },{onConflict:"member_id"});
      if(saveError) throw saveError;
      // A staff-issued replacement PIN invalidates every previously issued member session.
      await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
        .eq("member_id",member.id).is("revoked_at",null);
      await db.from("v67_member_portal_events").insert({
        action:"pin_issue",member_id:member.id,member_code:member.member_code,
        actor_id:auth.user.id,metadata:{actor_role:profile.app_role}
      });
      return reply(200,{member_code:member.member_code,full_name:member.full_name,pin,
        notice:"แสดงรหัสครั้งนี้ครั้งเดียว โปรดส่งให้เจ้าของสมาชิกผ่านช่องทางที่ปลอดภัย"});
    }
    return reply(400,{error:"คำสั่งไม่ถูกต้อง"});
  } catch(error) {
    console.error(error);
    return reply(500,{error:"ระบบขัดข้องชั่วคราว กรุณาลองใหม่"});
  }
}

Deno.serve(async(req:Request)=>{
  const cors = corsForRequest(req, Deno.env.get("APP_ALLOWED_ORIGINS") || "");
  if(!cors.allowed) return new Response(JSON.stringify({error:"Origin not allowed"}),{status:403,headers:{"Content-Type":"application/json","Vary":"Origin"}});
  if(req.method==="OPTIONS") return new Response("ok",{status:204,headers:cors.headers});
  const response = await handleRequest(req);
  const headers = new Headers(response.headers);
  for(const [key,value] of Object.entries(cors.headers)) headers.set(key,value);
  return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
});
