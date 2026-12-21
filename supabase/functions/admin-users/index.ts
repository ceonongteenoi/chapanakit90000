import { createClient } from 'npm:@supabase/supabase-js@2';

const ROLES = ['admin', 'treasurer', 'registrar', 'collector', 'auditor'];
const PERMISSIONS = ['member.view','member.create','member.edit','member.archive','intake.scan','app.view','app.edit','app.decide','fin.view','fin.receive','fin.void','fin.expense','claim.view','claim.create','claim.verify','claim.approve','claim.pay','levy.manage','report.export','audit.view','settings.manage','users.manage','backup.manage'];
const OVERRIDABLE = PERMISSIONS.filter((p) => p !== 'users.manage');
const cleanOverrides = (value: any) => {
  const src = value && typeof value === 'object' ? value : {};
  const allow = Array.isArray(src.allow) ? [...new Set(src.allow.filter((p: unknown) => typeof p === 'string' && OVERRIDABLE.includes(p)))].slice(0, OVERRIDABLE.length) : [];
  const deny = Array.isArray(src.deny) ? [...new Set(src.deny.filter((p: unknown) => typeof p === 'string' && OVERRIDABLE.includes(p) && !allow.includes(p)))].slice(0, OVERRIDABLE.length) : [];
  return { allow, deny };
};
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const fail = (message: string, status = 400) => json({ error: message }, status);

const url = Deno.env.get('SUPABASE_URL')!;
const secretMapRaw = Deno.env.get('SUPABASE_SECRET_KEYS');
const secretMap = secretMapRaw ? JSON.parse(secretMapRaw) : {};
const serviceKey = secretMap.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
if (!url || !serviceKey) throw new Error('Missing Supabase server credentials');

const admin = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const isActiveAdmin = (u: any) =>
  u?.app_metadata?.app_role === 'admin' &&
  u?.app_metadata?.app_active === true &&
  !u?.banned_until;
const view = (u: any) => ({
  id: u.id,
  email: u.email || '',
  role: u.app_metadata?.app_role || '',
  active: u.app_metadata?.app_active === true && !!u.app_metadata?.app_role && !u.banned_until,
  name: u.app_metadata?.display_name || '',
  tambon: u.app_metadata?.tambon || 'รวม 4 ตำบล',
  permission_overrides: cleanOverrides(u.app_metadata?.permission_overrides),
  last_sign_in_at: u.last_sign_in_at || null,
  created_at: u.created_at,
});
const pwOk = (p: unknown) =>
  typeof p === 'string' && p.length >= 10 && /[A-Za-z]/.test(p) && /\d/.test(p);

async function listAllUsers() {
  const all: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const users = data.users || [];
    all.push(...users);
    if (users.length < 200) break;
  }
  return all;
}
async function otherActiveAdmins(exceptId: string) {
  const users = await listAllUsers();
  return users.filter((u) => u.id !== exceptId && isActiveAdmin(u)).length;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail('Method not allowed', 405);

  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!token) return fail('ยังไม่ได้เข้าสู่ระบบ', 401);
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth?.user) return fail('เซสชันไม่ถูกต้องหรือหมดอายุ', 401);
  const me = auth.user;
  // Canonical authorization: Auth app_metadata is descriptive only, never an authority source.
  const { data: callerProfiles, error: callerProfileError } = await admin
    .from('v67_profiles')
    .select('user_id,app_role,is_active')
    .eq('user_id', me.id)
    .limit(2);
  if (callerProfileError) return fail('ไม่สามารถตรวจสอบสิทธิ์ผู้ดูแลระบบได้', 503);
  if (!Array.isArray(callerProfiles) || callerProfiles.length !== 1) {
    return fail('ไม่พบข้อมูลสิทธิ์ผู้ดูแลระบบที่ชัดเจน', 403);
  }
  const callerProfile = callerProfiles[0];
  if (callerProfile.user_id !== me.id || callerProfile.app_role !== 'admin' || callerProfile.is_active !== true) {
    return fail('ต้องเป็นผู้ดูแลระบบใน v67_profiles ที่เปิดใช้งานเท่านั้น', 403);
  }

  let body: any;
  try { body = await req.json(); } catch { return fail('ข้อมูลที่ส่งมาไม่ถูกต้อง'); }

  try {
    switch (body.action) {
      case 'list': {
        const users = await listAllUsers();
        return json({ users: users.map(view) });
      }
      case 'create': {
        const email = String(body.email || '').trim().toLowerCase();
        const name = String(body.name || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('อีเมลไม่ถูกต้อง');
        if (name.length < 2) return fail('กรอกชื่อเจ้าหน้าที่');
        if (!ROLES.includes(body.role)) return fail('บทบาทไม่ถูกต้อง');
        if (!pwOk(body.password)) return fail('รหัสผ่านต้องยาวอย่างน้อย 10 ตัว มีตัวอักษรและตัวเลข');
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password: body.password,
          email_confirm: true,
          app_metadata: {
            app_role: body.role,
            app_active: true,
            display_name: name,
            tambon: String(body.tambon || 'รวม 4 ตำบล').slice(0, 60),
            permission_overrides: { allow: [], deny: [] },
          },
        });
        if (error) return fail(error.message);
        return json({ user: view(data.user) });
      }
      case 'update': {
        const id = String(body.id || '');
        const { data: current, error: getErr } = await admin.auth.admin.getUserById(id);
        if (getErr || !current?.user) return fail('ไม่พบบัญชีนี้', 404);
        const target = current.user;
        const meta = { ...(target.app_metadata || {}) };
        if (body.role !== undefined) {
          if (!ROLES.includes(body.role)) return fail('บทบาทไม่ถูกต้อง');
          meta.app_role = body.role;
        }
        if (body.active !== undefined) meta.app_active = !!body.active;
        if (body.name !== undefined) {
          const name = String(body.name).trim();
          if (name.length < 2) return fail('กรอกชื่อเจ้าหน้าที่');
          meta.display_name = name;
        }
        if (body.tambon !== undefined) meta.tambon = String(body.tambon).slice(0, 60);
        if (body.permission_overrides !== undefined) {
          if (meta.app_role === 'admin') meta.permission_overrides = { allow: [], deny: [] };
          else meta.permission_overrides = cleanOverrides(body.permission_overrides);
        }
        const losingAdmin = isActiveAdmin(target) && !(meta.app_role === 'admin' && meta.app_active === true);
        if (losingAdmin) {
          if (id === me.id) return fail('ไม่สามารถลดสิทธิ์หรือระงับบัญชีของตัวเองได้');
          if ((await otherActiveAdmins(id)) < 1) return fail('ต้องเหลือผู้ดูแลระบบที่เปิดใช้งานอย่างน้อย 1 บัญชี');
        }
        const patch: Record<string, unknown> = { app_metadata: meta };
        if (body.active !== undefined) patch.ban_duration = body.active ? 'none' : '876000h';
        if (body.password !== undefined && body.password !== '') {
          if (!pwOk(body.password)) return fail('รหัสผ่านต้องยาวอย่างน้อย 10 ตัว มีตัวอักษรและตัวเลข');
          patch.password = body.password;
        }
        const { data, error } = await admin.auth.admin.updateUserById(id, patch);
        if (error) return fail(error.message);
        if (body.active === false || body.password !== undefined || body.role !== undefined || body.permission_overrides !== undefined) {
          await admin.auth.admin.signOut(id, 'global').catch(() => {});
        }
        return json({ user: view(data.user) });
      }
      case 'delete': {
        const id = String(body.id || '');
        if (!id) return fail('ไม่พบรหัสผู้ใช้');
        if (id === me.id) return fail('ไม่สามารถลบบัญชีของตัวเองได้');
        const { data: current, error: getErr } = await admin.auth.admin.getUserById(id);
        if (getErr || !current?.user) return fail('ไม่พบบัญชีนี้', 404);
        if (isActiveAdmin(current.user) && (await otherActiveAdmins(id)) < 1) {
          return fail('ต้องเหลือผู้ดูแลระบบที่เปิดใช้งานอย่างน้อย 1 บัญชี');
        }
        await admin.auth.admin.signOut(id, 'global').catch(() => {});
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) return fail(error.message);
        return json({ ok: true });
      }
      default:
        return fail('ไม่รู้จักคำสั่ง');
    }
  } catch (error) {
    console.error(error);
    return fail('เกิดข้อผิดพลาดในเซิร์ฟเวอร์', 500);
  }
});
