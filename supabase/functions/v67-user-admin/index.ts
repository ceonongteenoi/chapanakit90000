import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const ROLES = new Set(["admin","executive","treasurer","registrar","collector","auditor","member"]);
const PERMISSIONS = new Set([
  "members.read","members.create","members.update","applications.read","applications.create",
  "applications.update","applications.health.read","payments.read","payments.create","payments.update","claims.read",
  "claims.create","expenses.read","expenses.create","expenses.update","funds.read",
  "reports.read","audit.read","approvals.decide","documents.read","documents.create",
  "member_portal.read"
]);
const reply = (status:number, body:Record<string,unknown>) =>
  new Response(JSON.stringify(body), {status, headers:cors});
const cleanOverrides = (v:unknown) => {
  const src = v && typeof v === "object" && !Array.isArray(v) ? v as Record<string,unknown> : {};
  const out:Record<string,boolean> = {};
  for (const [k,val] of Object.entries(src)) {
    if (PERMISSIONS.has(k) && typeof val === "boolean") out[k] = val;
  }
  return out;
};
async function listUsers(admin:any) {
  const out:any[]=[];
  for(let page=1;page<=50;page++){
    const {data,error}=await admin.auth.admin.listUsers({page,perPage:200});
    if(error) throw error;
    const users=data.users||[]; out.push(...users);
    if(users.length<200) break;
  }
  return out;
}
Deno.serve(async(req:Request)=>{
  if(req.method==="OPTIONS") return new Response("ok",{headers:cors});
  if(req.method!=="POST") return reply(405,{error:"Method not allowed"});
  try {
    const url=Deno.env.get("SUPABASE_URL")||"";
    const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SECRET_KEY")||"";
    if(!url||!serviceKey) return reply(500,{error:"Server configuration missing"});
    const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
    if(!token) return reply(401,{error:"กรุณาเข้าสู่ระบบใหม่"});
    const admin=createClient(url,serviceKey,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data:auth,error:authErr}=await admin.auth.getUser(token);
    if(authErr||!auth?.user) return reply(401,{error:"เซสชันไม่ถูกต้อง"});
    const caller=auth.user;
    const {data:callerProfile,error:profileErr}=await admin.from("v67_profiles")
      .select("user_id,app_role,is_active").eq("user_id",caller.id).maybeSingle();
    if(profileErr||!callerProfile||callerProfile.app_role!=="admin"||callerProfile.is_active!==true)
      return reply(403,{error:"เฉพาะผู้ดูแลระบบ v67 ที่เปิดใช้งานเท่านั้น"});
    const body=await req.json().catch(()=>({}));
    const action=String(body.action||"");
    if(action==="list"){
      const [usersResult,profilesResult]=await Promise.all([
        listUsers(admin),
        admin.from("v67_profiles").select("user_id,display_name,app_role,tambon_id,permission_overrides,is_active,created_at,updated_at")
      ]);
      if(profilesResult.error) throw profilesResult.error;
      const profiles=new Map((profilesResult.data||[]).map((p:any)=>[p.user_id,p]));
      const users=usersResult.map((u:any)=>{
        const p=profiles.get(u.id);
        return {id:u.id,email:u.email||"",display_name:p?.display_name||"",role:p?.app_role||"member",
          tambon_id:p?.tambon_id||null,permission_overrides:p?.permission_overrides||{},
          active:p?.is_active===true&&!u.banned_until,created_at:p?.created_at||u.created_at,
          last_sign_in_at:u.last_sign_in_at||null};
      });
      return reply(200,{users});
    }
    if(action==="create"){
      const email=String(body.email||"").trim().toLowerCase();
      const password=String(body.password||"");
      const role=String(body.role||"member");
      const displayName=String(body.display_name||"").trim();
      const tambonId=body.tambon_id?String(body.tambon_id):null;
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400,{error:"รูปแบบอีเมลไม่ถูกต้อง"});
      if(password.length<6) return reply(400,{error:"รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"});
      if(!ROLES.has(role)) return reply(400,{error:"บทบาทไม่ถูกต้อง"});
      if(role==="admin"&&caller.id===String(body.user_id||"")) return reply(400,{error:"ไม่อนุญาตให้สร้างบัญชีซ้ำ"});
      if(tambonId){
        const {data:t,error:e}=await admin.from("v67_tambons").select("id").eq("id",tambonId).maybeSingle();
        if(e||!t) return reply(400,{error:"ไม่พบตำบลที่ระบุ"});
      }
      const {data:newAuth,error:createErr}=await admin.auth.admin.createUser({
        email,password,email_confirm:true,user_metadata:{display_name:displayName},
        app_metadata:{app_role:role,app_active:true}
      });
      if(createErr||!newAuth?.user) throw createErr||new Error("สร้างบัญชีไม่สำเร็จ");
      const {error:insertErr}=await admin.from("v67_profiles").upsert({
        user_id:newAuth.user.id,display_name:displayName,app_role:role,tambon_id:tambonId,
        permission_overrides:cleanOverrides(body.permission_overrides),is_active:true
      },{onConflict:"user_id"});
      if(insertErr){
        await admin.auth.admin.deleteUser(newAuth.user.id);
        throw insertErr;
      }
      await admin.from("v67_audit_events").insert({
        actor_id:caller.id,actor_role:"admin",action:"account.create",entity_type:"profile",
        entity_id:newAuth.user.id,changed_fields:["display_name","app_role","tambon_id","permission_overrides","is_active"],
        metadata:{target_email:email}
      });
      return reply(200,{user:{id:newAuth.user.id,email,display_name:displayName,role,tambon_id:tambonId,active:true}});
    }
    if(action==="update"||action==="disable"){
      const userId=String(body.user_id||"");
      if(!userId) return reply(400,{error:"ไม่พบรหัสบัญชี"});
      if(userId===caller.id && (action==="disable"||body.role&&body.role!=="admin"||body.active===false))
        return reply(400,{error:"ไม่สามารถลดสิทธิ์หรือระงับบัญชีผู้ดูแลที่กำลังใช้งานอยู่"});
      const {data:target,error:getErr}=await admin.from("v67_profiles")
        .select("user_id,display_name,app_role,tambon_id,permission_overrides,is_active")
        .eq("user_id",userId).maybeSingle();
      if(getErr||!target) return reply(404,{error:"ไม่พบบัญชีใน v67_profiles"});
      if(body.password && String(body.password).length<6)
        return reply(400,{error:"รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร"});
      const patch:Record<string,unknown>={};
      const nextRole=String(body.role!==undefined?body.role:target.app_role);
      const nextActive=action==="disable"?false:(body.active!==undefined?body.active===true:target.is_active===true);
      if(target.app_role==="admin"&&target.is_active===true&&!(nextRole==="admin"&&nextActive)){
        const {count,error:countErr}=await admin.from("v67_profiles").select("user_id",{count:"exact",head:true}).eq("app_role","admin").eq("is_active",true);
        if(countErr) throw countErr;
        if((count||0)<=1) return reply(400,{error:"ต้องเหลือผู้ดูแลระบบที่เปิดใช้งานอย่างน้อย 1 บัญชี"});
      }
      if(action==="disable") patch.is_active=false;
      if(body.display_name!==undefined) patch.display_name=String(body.display_name).trim().slice(0,120);
      if(body.role!==undefined){
        if(!ROLES.has(String(body.role))) return reply(400,{error:"บทบาทไม่ถูกต้อง"});
        patch.app_role=String(body.role);
      }
      if(body.tambon_id!==undefined){
        const id=body.tambon_id?String(body.tambon_id):null;
        if(id){
          const {data:t,error:e}=await admin.from("v67_tambons").select("id").eq("id",id).maybeSingle();
          if(e||!t) return reply(400,{error:"ไม่พบตำบลที่ระบุ"});
        }
        patch.tambon_id=id;
      }
      if(body.permission_overrides!==undefined) patch.permission_overrides=cleanOverrides(body.permission_overrides);
      if(body.active!==undefined) patch.is_active=body.active===true;
      const {data:targetAuth,error:targetAuthErr}=await admin.auth.admin.getUserById(userId);
      if(targetAuthErr||!targetAuth?.user) throw targetAuthErr||new Error("ไม่พบบัญชี Auth เป้าหมาย");
      const previousAppMetadata=targetAuth.user.app_metadata||{};
      const nextAppMetadata={...previousAppMetadata,app_role:nextRole,app_active:nextActive};

      const {data:updated,error:updateErr}=await admin.from("v67_profiles").update(patch).eq("user_id",userId).select().single();
      if(updateErr) throw updateErr;

      const {error:authSyncErr}=await admin.auth.admin.updateUserById(userId,{
        app_metadata:nextAppMetadata,
        ban_duration:updated.is_active?"none":"876000h"
      });
      if(authSyncErr){
        const {error:rollbackErr}=await admin.from("v67_profiles").update({
          display_name:target.display_name,app_role:target.app_role,tambon_id:target.tambon_id,
          permission_overrides:target.permission_overrides,is_active:target.is_active
        }).eq("user_id",userId);
        if(rollbackErr) console.error("Profile rollback failed after Auth metadata sync error",rollbackErr);
        throw new Error("ซิงค์สิทธิ์ Auth ไม่สำเร็จ จึงพยายามคืนค่าโปรไฟล์เดิมแล้ว");
      }
      if(updated.is_active===false) await admin.auth.admin.signOut(userId,"global").catch(()=>{});
      if(body.password){
        const {error:pwErr}=await admin.auth.admin.updateUserById(userId,{password:String(body.password)});
        if(pwErr) throw pwErr;
        await admin.auth.admin.signOut(userId,"global").catch(()=>{});
      }
      await admin.from("v67_audit_events").insert({
        actor_id:caller.id,actor_role:"admin",action:action==="disable"?"account.disable":"account.update",
        entity_type:"profile",entity_id:userId,changed_fields:[...Object.keys(patch),"auth_app_role","auth_app_active"],
        metadata:{target_role:updated.app_role,target_active:updated.is_active,
          auth_metadata_synced:true}
      });
      return reply(200,{user:{id:userId,display_name:updated.display_name,role:updated.app_role,
        tambon_id:updated.tambon_id,permission_overrides:updated.permission_overrides,active:updated.is_active}});
    }
    return reply(400,{error:"คำสั่งไม่ถูกต้อง"});
  } catch(error) {
    console.error(error);
    return reply(500,{error:"เกิดข้อผิดพลาดในการจัดการบัญชี"});
  }
});