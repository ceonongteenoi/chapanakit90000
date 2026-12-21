import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const ROLES = new Set(["admin", "treasurer", "registrar", "auditor", "collector"]);

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

async function listAllUsers(admin: ReturnType<typeof createClient>) {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const users = data.users || [];
    all.push(...users);
    if (users.length < 200) break;
  }
  return all;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });

    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
    if (!url || !serviceKey) return reply(500, { error: "Server auth configuration is missing" });

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: callerData, error: callerError } = await admin.auth.getUser(token);
    const caller = callerData?.user;
    if (callerError || !caller) return reply(401, { error: "Session ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" });

    // Canonical authorization: never trust role or active claims in Auth app_metadata.
    const { data: callerProfiles, error: callerProfileError } = await admin
      .from("v67_profiles")
      .select("user_id,app_role,is_active")
      .eq("user_id", caller.id)
      .limit(2);
    if (callerProfileError) {
      return reply(503, { error: "ไม่สามารถตรวจสอบสิทธิ์ผู้ดูแลระบบได้" });
    }
    if (!Array.isArray(callerProfiles) || callerProfiles.length !== 1) {
      return reply(403, { error: "ไม่พบข้อมูลสิทธิ์ผู้ดูแลระบบที่ชัดเจน" });
    }
    const callerProfile = callerProfiles[0];
    if (callerProfile.user_id !== caller.id || callerProfile.app_role !== "admin" || callerProfile.is_active !== true) {
      return reply(403, { error: "เฉพาะผู้ดูแลระบบ v67 ที่เปิดใช้งานเท่านั้น" });
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");

    if (action === "list") {
      const allUsers = await listAllUsers(admin);
      const users = allUsers.map((u) => ({
        id: u.id,
        email: u.email || "",
        role: u.app_metadata?.app_role || "",
        active: u.app_metadata?.app_active === true && !u.banned_until,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
      }));
      return reply(200, { users });
    }

    if (action === "create") {
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      const role = String(body.role || "");
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: "รูปแบบอีเมลไม่ถูกต้อง" });
      if (password.length < 12) return reply(400, { error: "รหัสผ่านเริ่มต้นต้องมีอย่างน้อย 12 ตัวอักษร" });
      if (!ROLES.has(role)) return reply(400, { error: "บทบาทไม่ถูกต้อง" });

      const { data, error } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { app_role: role, app_active: true },
      });
      if (error) throw error;
      return reply(200, { user: {
        id: data.user.id, email: data.user.email || email, role, active: true,
        created_at: data.user.created_at, last_sign_in_at: null,
      }});
    }

    if (action === "update") {
      const userId = String(body.user_id || "");
      const role = String(body.role || "");
      const active = body.active === true;
      if (!userId) return reply(400, { error: "ไม่พบรหัสผู้ใช้" });
      if (!ROLES.has(role)) return reply(400, { error: "บทบาทไม่ถูกต้อง" });
      if (userId === caller.id) return reply(400, { error: "ไม่อนุญาตให้เปลี่ยนบทบาทหรือระงับบัญชีผู้ดูแลที่กำลังใช้งานอยู่" });

      const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(userId);
      if (targetError || !targetData.user) return reply(404, { error: "ไม่พบบัญชีผู้ใช้" });
      const target = targetData.user;
      const oldMeta = target.app_metadata || {};
      const wasActiveAdmin = oldMeta.app_role === "admin" && oldMeta.app_active === true && !target.banned_until;
      const remainsActiveAdmin = role === "admin" && active;
      if (wasActiveAdmin && !remainsActiveAdmin) {
        const allUsers = await listAllUsers(admin);
        const activeAdmins = allUsers.filter((u) =>
          u.app_metadata?.app_role === "admin" &&
          u.app_metadata?.app_active === true &&
          !u.banned_until
        );
        if (activeAdmins.length <= 1) return reply(400, { error: "ต้องเหลือผู้ดูแลระบบที่เปิดใช้งานอย่างน้อย 1 บัญชี" });
      }

      const { data, error } = await admin.auth.admin.updateUserById(userId, {
        app_metadata: { ...oldMeta, app_role: role, app_active: active },
        ban_duration: active ? "none" : "876000h",
      });
      if (error) throw error;
      return reply(200, { user: {
        id: data.user.id, email: data.user.email || "", role,
        active: active && !data.user.banned_until,
        created_at: data.user.created_at, last_sign_in_at: data.user.last_sign_in_at || null,
      }});
    }

    return reply(400, { error: "คำสั่งไม่ถูกต้อง" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาด";
    return reply(400, { error: message.slice(0, 240) });
  }
});
