import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { normalizeMemberUsername, validateMemberPassword, memberCredentialIsActivated } from "./member-credentials.mjs";
import { getTrustedClientIp, MEMBER_PORTAL_RATE_LIMITS } from "./member-portal-rate-limit.mjs";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (status:number, body:Record<string,unknown>, extraHeaders:Record<string,string> = {}) =>
  new Response(JSON.stringify(body), {status, headers:{...cors,...extraHeaders}});
const encoder = new TextEncoder();
const ITERATIONS = 310000;
const SESSION_HOURS = 12;
const IDLE_MINUTES = 30;
const GENERIC = "ข้อมูลยืนยันตัวตนไม่ถูกต้อง หรือยังไม่ได้เปิดใช้งานรหัสสมาชิก";
const DUMMY_SALT = new Uint8Array(16);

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
  return new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:salt.slice().buffer,iterations},key,256));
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
async function enforcePublicRateLimit(req:Request, db:any, action:string, serviceKey:string) {
  const policy = MEMBER_PORTAL_RATE_LIMITS[action as keyof typeof MEMBER_PORTAL_RATE_LIMITS];
  if (!policy) return {blocked:false};
  const clientIp = getTrustedClientIp(req.headers);
  // Fail closed until the hosted Supabase gateway supplies its trusted client-IP header.
  if (!clientIp) return {blocked:true,status:503,message:"ระบบตรวจสอบความปลอดภัยยังไม่พร้อม กรุณาลองใหม่ภายหลัง"};
  const hmacKey = await crypto.subtle.importKey(
    "raw", encoder.encode(serviceKey), {name:"HMAC",hash:"SHA-256"}, false, ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign(
    "HMAC", hmacKey, encoder.encode(action + ":" + clientIp)
  ));
  const keyHash = Array.from(digest, b => b.toString(16).padStart(2,"0")).join("");
  const {data,error} = await db.rpc("v67_member_portal_check_ip_rate_limit", {
    p_key_hash:keyHash, p_limit:policy.limit, p_window_seconds:policy.windowSeconds
  });
  if (error) throw error;
  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result.allowed !== "boolean") throw new Error("Invalid member portal rate limit response");
  return result.allowed
    ? {blocked:false}
    : {blocked:true,status:429,retryAfter:Math.max(1,Number(result.retry_after_seconds)||1),message:"มีคำขอเข้าสู่ระบบมากเกินไป กรุณารอสักครู่แล้วลองใหม่"};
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
  if(error) throw error;
  if(!session||session.revoked_at) return {error:"เซสชันสมาชิกไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่"};
  const now=Date.now();
  if(new Date(session.expires_at).getTime()<=now) {
    const {error:revokeError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()}).eq("id",session.id);
    if(revokeError) throw revokeError;
    return {error:"เซสชันสมาชิกหมดอายุ กรุณาเข้าสู่ระบบใหม่"};
  }
  if(session.last_seen_at && now-new Date(session.last_seen_at).getTime()>IDLE_MINUTES*60*1000) {
    const {error:revokeError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()}).eq("id",session.id);
    if(revokeError) throw revokeError;
    return {error:"ไม่มีการใช้งานเกิน 30 นาที กรุณาเข้าสู่ระบบใหม่"};
  }
  const {data:member,error:memberError}=await db.from("v67_members")
    .select("id,member_code,prefix,first_name,last_name,full_name,phone,member_status,applied_at,coverage_start,tambon_id")
    .eq("id",session.member_id).maybeSingle();
  if(memberError) throw memberError;
  if(!member) return {error:"ไม่พบข้อมูลสมาชิก"};
  const {data:credential,error:credentialError}=await db.from("v67_member_portal_credentials")
    .select("username").eq("member_id",session.member_id).maybeSingle();
  if(credentialError) throw credentialError;
  const {error:touchError}=await db.from("v67_member_portal_sessions").update({last_seen_at:new Date().toISOString()}).eq("id",session.id);
  if(touchError) throw touchError;
  return {session,member,username:credential?.username||null};
}
async function getTambon(db:any,tambonId:string|null) {
  if(!tambonId) return null;
  const {data,error}=await db.from("v67_tambons").select("name").eq("id",tambonId).maybeSingle();
  if(error) throw error;
  return data?.name||null;
}
async function recordPortalEvent(db:any,event:Record<string,unknown>) {
  const {error}=await db.from("v67_member_portal_events").insert(event);
  if(error) throw error;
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
async function verifyPin(db:any,memberId:string,pin:string) {
  const {data:cred,error}=await db.from("v67_member_portal_credentials")
    .select("member_id,pin_salt,pin_hash,iterations,failed_attempts,locked_until")
    .eq("member_id",memberId).maybeSingle();
  if(error) throw error;
  if(!cred) {
    await derive(pin,DUMMY_SALT,ITERATIONS);
    return {ok:false,missing:true};
  }
  if(cred.locked_until && new Date(cred.locked_until).getTime()>Date.now()) {
    await derive(pin,DUMMY_SALT,ITERATIONS);
    return {ok:false,locked:true};
  }
  const computed=await derive(pin,unb64(cred.pin_salt),cred.iterations||ITERATIONS);
  if(!equal(computed,unb64(cred.pin_hash))) {
    const {data,error:rateError}=await db.rpc("v67_member_portal_record_failed_attempt",{p_member_id:memberId});
    if(rateError) throw rateError;
    const result=Array.isArray(data)?data[0]:data;
    return {ok:false,locked:!!result?.is_locked};
  }
  const {data:allowed,error:successError}=await db.rpc("v67_member_portal_record_success",{p_member_id:memberId});
  if(successError) throw successError;
  if(allowed!==true) return {ok:false,locked:true};
  return {ok:true,cred};
}

async function verifyPassword(db:any, username:string, password:string) {
  const {data:cred,error}=await db.from("v67_member_portal_credentials")
    .select("member_id,username,password_salt,password_hash,password_iterations,failed_attempts,locked_until")
    .eq("username",username).maybeSingle();
  if(error) throw error;
  if(!cred||!memberCredentialIsActivated(cred)) {
    await derive(password,DUMMY_SALT,ITERATIONS);
    return {ok:false,missing:true};
  }
  if(cred.locked_until && new Date(cred.locked_until).getTime()>Date.now()) {
    await derive(password,DUMMY_SALT,ITERATIONS);
    return {ok:false,locked:true};
  }
  const computed=await derive(password,unb64(cred.password_salt),cred.password_iterations||ITERATIONS);
  if(!equal(computed,unb64(cred.password_hash))) {
    const {data,error:rateError}=await db.rpc("v67_member_portal_record_failed_attempt",{p_member_id:cred.member_id});
    if(rateError) throw rateError;
    const result=Array.isArray(data)?data[0]:data;
    return {ok:false,locked:!!result?.is_locked};
  }
  const {data:allowed,error:successError}=await db.rpc("v67_member_portal_record_success",{p_member_id:cred.member_id});
  if(successError) throw successError;
  if(allowed!==true) return {ok:false,locked:true};
  return {ok:true,cred};
}

export function createMemberPortalHandler(deps: {
  createClient?: (...args:any[])=>any;
  env?: (name:string)=>string|undefined;
} = {}) {
  const clientFactory = deps.createClient || createClient;
  const readEnv = deps.env || ((name:string)=>Deno.env.get(name));
  return async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return reply(405,{error:"Method not allowed"});
  try {
    const url=readEnv("SUPABASE_URL")||"";
    const secretMapRaw=readEnv("SUPABASE_SECRET_KEYS");
    const secretMap=secretMapRaw?JSON.parse(secretMapRaw):{};
    const serviceKey=secretMap.default||readEnv("SUPABASE_SERVICE_ROLE_KEY")||readEnv("SUPABASE_SECRET_KEY")||"";
    if(!url||!serviceKey) return reply(500,{error:"Server configuration missing"});
    const db=clientFactory(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const body=await req.json().catch(()=>({}));
    const action=String(body.action||"");
    if(action==="member_login"||action==="member_activate") {
      const limited=await enforcePublicRateLimit(req,db,action,serviceKey);
      if(limited.blocked) return reply(limited.status||503,{error:limited.message||"ระบบไม่พร้อมใช้งาน"},limited.retryAfter?{"Retry-After":String(limited.retryAfter)}:{});
    }

    if(action==="member_activate") {
      const idCard=String(body.id_card||"").replace(/\D/g,"");
      const pin=String(body.pin||"");
      const username=normalizeMemberUsername(body.username);
      const password=String(body.password||"");
      if(!/^\d{13}$/.test(idCard)||!/^\d{6}$/.test(pin)||!username||!validateMemberPassword(password))
        return reply(400,{error:"กรุณาตรวจสอบข้อมูลยืนยันตัวตน Username และ Password"});
      const idCardHash=await sha256Hex(idCard);
      const {data:member,error:memberErr}=await db.from("v67_members")
        .select("id,member_code,prefix,first_name,last_name,full_name,phone,member_status,applied_at,coverage_start,tambon_id")
        .eq("id_card_hash",idCardHash).maybeSingle();
      if(memberErr) throw memberErr;
      if(!member) { await derive(pin,DUMMY_SALT,ITERATIONS); return reply(401,{error:GENERIC}); }
      const verified=await verifyPin(db,member.id,pin);
      if(!verified.ok) {
        return reply(401,{error:GENERIC});
      }
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const hash=await derive(password,salt,ITERATIONS);
      // Retire the one-time activation PIN in the same credential-row update.
      const retiredSalt=crypto.getRandomValues(new Uint8Array(16));
      const retiredHash=crypto.getRandomValues(new Uint8Array(32));
      const {data:saved,error:saveError}=await db.from("v67_member_portal_credentials").update({
        username,password_salt:b64(salt),password_hash:b64(hash),password_iterations:ITERATIONS,
        activated_at:new Date().toISOString(),password_updated_at:new Date().toISOString(),
        pin_salt:b64(retiredSalt),pin_hash:b64(retiredHash),iterations:ITERATIONS,
        last_login_at:new Date().toISOString()
      }).eq("member_id",member.id).is("username",null).or("locked_until.is.null,locked_until.lte."+new Date().toISOString()).select("member_id").maybeSingle();
      if(saveError) {
        if(saveError.code==="23505") return reply(409,{error:"Username นี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น"});
        throw saveError;
      }
      if(!saved) return reply(409,{error:"บัญชีนี้เปิดใช้งานแล้ว หรือข้อมูลไม่ตรงกัน"});
      const [paymentsResult,tambon]=await Promise.all([
        db.from("v67_payments").select("id,receipt_no,payment_type,payment_period,amount,payment_method,payment_status,paid_at",{count:"exact"})
          .eq("member_id",member.id).eq("payment_status","paid").order("paid_at",{ascending:false}).range(0,49),
        getTambon(db,member.tambon_id)
      ]);
      if(paymentsResult.error) throw paymentsResult.error;
      const issued=await issueSession(db,member.id);
      await recordPortalEvent(db,{
        action:"member_activate",member_id:member.id,member_code:member.member_code,
        metadata:{channel:"member_portal",credential_type:"username_password"}
      });
      return reply(200,{session_token:issued.token,expires_at:issued.expiresAt,
        member:{...memberShape(member,tambon),username},payments:paymentsResult.data||[],payments_total:paymentsResult.count||0});
    }

    if(action==="member_login") {
      const username=normalizeMemberUsername(body.username);
      const password=String(body.password||"");
      if(!username||!validateMemberPassword(password)) return reply(401,{error:GENERIC});
      const verified=await verifyPassword(db,username,password);
      if(!verified.ok) {
        return reply(401,{error:GENERIC});
      }
      const {data:member,error:memberErr}=await db.from("v67_members")
        .select("id,member_code,prefix,first_name,last_name,full_name,phone,member_status,applied_at,coverage_start,tambon_id")
        .eq("id",verified.cred.member_id).maybeSingle();
      if(memberErr) throw memberErr;
      if(!member) return reply(401,{error:GENERIC});
      const [paymentsResult,tambon]=await Promise.all([
        db.from("v67_payments").select("id,receipt_no,payment_type,payment_period,amount,payment_method,payment_status,paid_at",{count:"exact"})
          .eq("member_id",member.id).eq("payment_status","paid").order("paid_at",{ascending:false}).range(0,49),
        getTambon(db,member.tambon_id)
      ]);
      if(paymentsResult.error) throw paymentsResult.error;
      const issued=await issueSession(db,member.id);
      await recordPortalEvent(db,{
        action:"member_login",member_id:member.id,member_code:member.member_code,
        metadata:{channel:"member_portal",credential_type:"username_password"}
      });
      return reply(200,{session_token:issued.token,expires_at:issued.expiresAt,
        member:{...memberShape(member,tambon),username:verified.cred.username},payments:paymentsResult.data||[],payments_total:paymentsResult.count||0});
    }

    if(["member_me","member_payments","member_change_password","member_change_username","member_logout"].includes(action)) {
      const auth:any=await getMemberSession(req,db);
      if(auth.error) return reply(401,{error:auth.error});
      const {session,member}=auth as any;

      if(action==="member_me") {
        return reply(200,{member:{...memberShape(member,await getTambon(db,member.tambon_id)),username:auth.username},expires_at:session.expires_at});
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
      if(action==="member_change_password") {
        const currentPassword=String(body.current_password||"");
        const newPassword=String(body.new_password||"");
        if(!validateMemberPassword(currentPassword)||!validateMemberPassword(newPassword)||currentPassword===newPassword)
          return reply(400,{error:"กรุณาตรวจสอบรหัสผ่านเดิมและรหัสผ่านใหม่ (อย่างน้อย 6 ตัวอักษร)"});
        const {data:currentCredential,error:credentialError}=await db.from("v67_member_portal_credentials")
          .select("username").eq("member_id",member.id).maybeSingle();
        if(credentialError) throw credentialError;
        const verified=await verifyPassword(db,String(currentCredential?.username||""),currentPassword);
        if(!verified.ok) return reply(401,{error:GENERIC});
        const salt=crypto.getRandomValues(new Uint8Array(16));
        const hash=await derive(newPassword,salt,ITERATIONS);
        const {error:saveError}=await db.from("v67_member_portal_credentials").update({
          password_salt:b64(salt),password_hash:b64(hash),password_iterations:ITERATIONS,
          password_updated_at:new Date().toISOString()
        }).eq("member_id",member.id);
        if(saveError) throw saveError;
        const {error:revokeError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
          .eq("member_id",member.id).neq("id",session.id).is("revoked_at",null);
        if(revokeError) throw revokeError;
        await recordPortalEvent(db,{
          action:"password_change",member_id:member.id,member_code:member.member_code,metadata:{channel:"member_portal"}
      });
        return reply(200,{ok:true});
      }
      if(action==="member_change_username") {
        const currentPassword=String(body.current_password||"");
        const username=normalizeMemberUsername(body.username);
        if(!validateMemberPassword(currentPassword)||!username) return reply(400,{error:"กรุณาตรวจสอบ Username และรหัสผ่านปัจจุบัน"});
        const {data:current,error:credentialError}=await db.from("v67_member_portal_credentials").select("username").eq("member_id",member.id).maybeSingle();
        if(credentialError) throw credentialError;
        const verified=await verifyPassword(db,String(current?.username||""),currentPassword);
        if(!verified.ok) return reply(401,{error:GENERIC});
        const {error:saveError}=await db.from("v67_member_portal_credentials").update({username}).eq("member_id",member.id);
        if(saveError) {
          if(saveError.code==="23505") return reply(409,{error:"Username นี้ถูกใช้แล้ว กรุณาเลือกชื่ออื่น"});
          throw saveError;
        }
        const {error:revokeError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
          .eq("member_id",member.id).neq("id",session.id).is("revoked_at",null);
        if(revokeError) throw revokeError;
        await recordPortalEvent(db,{
          action:"username_change",member_id:member.id,member_code:member.member_code,metadata:{channel:"member_portal"}
      });
        return reply(200,{ok:true,username});
      }
      if(action==="member_logout") {
        const {error:logoutError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
          .eq("id",session.id);
        if(logoutError) throw logoutError;
        await recordPortalEvent(db,{
          action:"member_logout",member_id:member.id,member_code:member.member_code,
          metadata:{channel:"member_portal"}
      });
        return reply(200,{ok:true});
      }
    }

    const accessToken=bearer(req);
    if(!accessToken) return reply(401,{error:"กรุณาเข้าสู่ระบบเจ้าหน้าที่"});
    const {data:auth,error:authError}=await db.auth.getUser(accessToken);
    if(authError) throw authError;
    if(!auth?.user) return reply(401,{error:"เซสชันเจ้าหน้าที่ไม่ถูกต้อง"});
    const {data:profile,error:profileError}=await db.from("v67_profiles")
      .select("user_id,app_role,tambon_id,is_active").eq("user_id",auth.user.id).maybeSingle();
    if(profileError) throw profileError;
    if(!profile||profile.is_active!==true||!["admin","registrar"].includes(profile.app_role))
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
      if(error) throw error;
      if(!member) return reply(404,{error:"ไม่พบสมาชิก หรือไม่มีสิทธิ์จัดการสมาชิกนี้"});
      const pin=randomPin();
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const hash=await derive(pin,salt,ITERATIONS);
      // Revoke existing sessions first. If revocation fails, do not replace the credential.
      // If the subsequent upsert fails, the member must sign in again, which is the safer failure mode.
      const {error:revokeError}=await db.from("v67_member_portal_sessions").update({revoked_at:new Date().toISOString()})
        .eq("member_id",member.id).is("revoked_at",null);
      if(revokeError) throw revokeError;
      const {error:saveError}=await db.from("v67_member_portal_credentials").upsert({
        member_id:member.id,pin_salt:b64(salt),pin_hash:b64(hash),iterations:ITERATIONS,
        username:null,password_salt:null,password_hash:null,password_iterations:null,activated_at:null,password_updated_at:null,
        failed_attempts:0,locked_until:null,pin_updated_at:new Date().toISOString(),created_by:auth.user.id
      },{onConflict:"member_id"});
      if(saveError) throw saveError;
      await recordPortalEvent(db,{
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
  };
}

if (import.meta.main) Deno.serve(createMemberPortalHandler());