import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const APPLICATION_COLUMNS =
  "id,legacy_id,application_no,applicant_member_id,applicant_data,tambon_id,status,submitted_at,decided_at,decision_note,created_at,updated_at";

const TOP_LEVEL_FIELDS = new Set([
  "applyDate", "idc", "idExpiry", "prefix", "first", "last", "dob",
  "spouse", "nationality", "houseNo", "moo", "soi", "road", "district",
  "province", "phone", "tambon", "addr", "agent", "funds", "health",
  "couple", "consent", "readAck", "readAckAt", "notes", "beneficiaries",
  "fee", "channel", "applicationType", "existingMemberId",
]);

const BENEFICIARY_FIELDS = new Set([
  "prefix", "name", "rel", "addr", "phone", "idc", "age", "pairApplicant",
]);
const FEE_FIELDS = new Set(["amount", "paid", "date", "method"]);

function safeString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  return value.slice(0, max);
}

function pickStrings(value: unknown, allowed: Set<string>, max: number): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of allowed) {
    const v = source[key];
    if (typeof v === "string") out[key] = v.slice(0, max);
    else if (typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) out[key] = v;
  }
  return out;
}

function isValidThaiId(value: unknown): boolean {
  const id = typeof value === "string" ? value.replace(/\D/g, "") : "";
  if (!/^\d{13}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(id[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

function maskThaiId(value: unknown): string {
  const id = typeof value === "string" ? value.replace(/\D/g, "") : "";
  if (!id) return "";
  return id.slice(0, 3) + "-•••••-•••-" + id.slice(-1);
}

function sanitizeApplicantData(value: unknown, revealIdCard: boolean, revealHealth: boolean): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const src = value as Record<string, unknown>;
  const out: Record<string, unknown> = {};

  for (const key of TOP_LEVEL_FIELDS) {
    const v = src[key];
    if (v === undefined || v === null) continue;
    // Health answers are sensitive personal data; omit them unless the active profile is authorized.
    if (key === "health" && !revealHealth) continue;

    if (["funds"].includes(key) && Array.isArray(v)) {
      out[key] = v.filter(x => typeof x === "string").slice(0, 20).map(x => x.slice(0, 80));
    } else if (key === "beneficiaries" && Array.isArray(v)) {
      out[key] = v.slice(0, 10).map(x => {
        const beneficiary = pickStrings(x, BENEFICIARY_FIELDS, 500);
        if (typeof beneficiary.idc === "string") {
          const normalized = beneficiary.idc.replace(/\D/g, "");
          beneficiary.idc = revealIdCard ? normalized.slice(0, 13) : maskThaiId(normalized);
          if (!revealIdCard) {
            beneficiary.idcMasked = true;
            beneficiary.idcValid = isValidThaiId(normalized);
          }
        }
        return beneficiary;
      });
    } else if (key === "fee") {
      const fee = pickStrings(v, FEE_FIELDS, 120);
      if (typeof fee.amount === "string" || typeof fee.amount === "number") {
        const amount = Number(fee.amount);
        if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) delete fee.amount;
        else fee.amount = amount;
      }
      out[key] = fee;
    } else if (key === "health") {
      if (typeof v === "object" && !Array.isArray(v)) {
        const health: Record<string, boolean> = {};
        for (const [k, flag] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
          if (/^[\p{L}\p{N}_ -]{1,80}$/u.test(k) && typeof flag === "boolean") health[k] = flag;
        }
        out[key] = health;
      }
    } else if (["couple", "consent", "readAck"].includes(key) && typeof v === "boolean") {
      out[key] = v;
    } else if (key === "moo" && (typeof v === "number" || typeof v === "string")) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0 && n <= 999) out[key] = n;
    } else if (key === "idc" && typeof v === "string") {
      const normalized = v.replace(/\D/g, "");
      out[key] = revealIdCard ? normalized.slice(0, 13) : maskThaiId(normalized);
      if (!revealIdCard) {
        out.idcMasked = true;
        out.idcValid = isValidThaiId(normalized);
      }
    } else if (typeof v === "string") {
      const max = key === "notes" ? 1000 : 500;
      out[key] = v.slice(0, max);
    }
  }

  return out;
}

function projectApplication(row: Record<string, unknown>, revealIdCard: boolean, revealHealth: boolean) {
  const raw = row.applicant_data;
  const sanitized = sanitizeApplicantData(raw, revealIdCard, revealHealth);
  return {
    id: row.id,
    legacy_id: row.legacy_id,
    application_no: row.application_no,
    applicant_member_id: row.applicant_member_id,
    applicant_data: sanitized,
    tambon_id: row.tambon_id,
    status: row.status,
    submitted_at: row.submitted_at,
    decided_at: row.decided_at,
    decision_note: row.decision_note,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!url || !anonKey) return reply(500, { error: "Server configuration missing" });

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });

    // This client deliberately uses the caller's JWT and the public key only.
    // RLS remains the authority for which application rows this user can read.
    const userDb = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userDb.auth.getUser(token);
    if (authError || !auth?.user) return reply(401, { error: "เซสชันไม่ถูกต้องหรือหมดอายุ" });

    // Field-level access is narrower than application-row access. Admin and registrar
    // roles may process full IDs by default; an explicit profile override can grant or deny it.
    const { data: profile, error: profileError } = await userDb.from("v67_profiles")
      .select("app_role,permission_overrides,is_active")
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (profileError || !profile || profile.is_active !== true) {
      return reply(403, { error: "ไม่พบโปรไฟล์เจ้าหน้าที่ที่ใช้งานได้" });
    }
    const override = profile.permission_overrides?.["applications.idcard.read"];
    const defaultSensitiveReader = ["admin", "registrar"].includes(String(profile.app_role || ""));
    const revealIdCard = typeof override === "boolean" ? override : defaultSensitiveReader;
    // Health answers are more sensitive than ordinary application identifiers.
    // Default to admin-only; every other role requires an explicit profile-level grant.
    const healthOverride = profile.permission_overrides?.["applications.health.read"];
    const revealHealth = typeof healthOverride === "boolean"
      ? healthOverride
      : profile.app_role === "admin";

    const rows: Record<string, unknown>[] = [];
    const pageSize = 250;
    for (let start = 0; ; start += pageSize) {
      const { data, error } = await userDb.from("v67_applications")
        .select(APPLICATION_COLUMNS)
        .order("created_at", { ascending: false })
        .range(start, start + pageSize - 1);
      if (error) {
        console.error("application read rejected", error.code || "unknown");
        return reply(error.code === "42501" ? 403 : 400, { error: "ไม่สามารถอ่านใบสมัครตามสิทธิ์ของบัญชีนี้ได้" });
      }
      rows.push(...(data || []));
      if (!data || data.length < pageSize) break;
      if (rows.length >= 5000) return reply(413, { error: "จำนวนใบสมัครเกินขอบเขตการอ่าน กรุณาใช้ตัวกรองช่วงข้อมูล" });
    }

    return reply(200, {
      ok: true,
      idCardMasked: !revealIdCard,
      applications: rows.map(row => projectApplication(row, revealIdCard, revealHealth)),
    });
  } catch (error) {
    console.error("application read failed", error instanceof Error ? error.message : "unknown");
    return reply(500, { error: "เกิดข้อผิดพลาดในการอ่านใบสมัคร" });
  }
});
