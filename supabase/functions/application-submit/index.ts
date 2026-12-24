import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 128 * 1024;
const BLOCKED_BINARY_FIELDS = new Set([
  "card", "docs", "sig", "signature", "dataUrl", "imageData", "attachment",
  "attachments", "file", "files", "storage_path", "bucket",
]);

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });

function validateApplicantData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("applicant_data ต้องเป็น object");
  }
  const data = { ...(value as Record<string, unknown>) };
  const inspect = (node: unknown, depth = 0): void => {
    if (depth > 12) throw new Error("โครงสร้างข้อมูลใบสมัครซับซ้อนเกินกำหนด");
    if (Array.isArray(node)) {
      for (const item of node) inspect(item, depth + 1);
      return;
    }
    if (node && typeof node === "object") {
      for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
        if (BLOCKED_BINARY_FIELDS.has(key)) {
          throw new Error("ไฟล์ รูปบัตร และลายเซ็นต้องส่งผ่านระบบเอกสาร ไม่ใช่ข้อมูลใบสมัคร JSON");
        }
        inspect(child, depth + 1);
      }
    }
  };
  inspect(data);
  // The canonical fund relationship is stored in v67_application_funds, never in client JSON.
  delete data.funds;
  const encoded = JSON.stringify(data);
  if (new TextEncoder().encode(encoded).byteLength > 64 * 1024) {
    throw new Error("ข้อมูลใบสมัครมีขนาดเกิน 64 KB");
  }
  return data;
}

function mapDatabaseError(error: { code?: string; message?: string }): number {
  const code = String(error?.code || "");
  if (code === "42501" || code === "PGRST301") return 403;
  if (code === "23505") return 409;
  if (["22023", "22007", "22008", "22P02", "23503", "23514"].includes(code)) return 422;
  return 400;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1] || "";
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบก่อนยื่นใบสมัคร" });

    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!url || !anonKey) return reply(503, { error: "ระบบยื่นใบสมัครยังไม่ได้ตั้งค่าการเชื่อมต่อ" });

    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
      return reply(413, { error: "คำขอมีขนาดเกินกำหนด" });
    }

    let body: any;
    try {
      body = JSON.parse(raw);
    } catch {
      return reply(400, { error: "รูปแบบ JSON ไม่ถูกต้อง" });
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return reply(400, { error: "ข้อมูลคำขอไม่ถูกต้อง" });
    }
    const allowedKeys = new Set([
      "request_id", "applicant_member_id", "applicant_data", "tambon_name", "fund_keys",
    ]);
    if (Object.keys(body).some(key => !allowedKeys.has(key))) {
      return reply(400, { error: "มี field ที่ไม่รองรับในคำขอ" });
    }

    const requestId = String(body.request_id || "");
    const tambonName = String(body.tambon_name || "").trim();
    const fundKeys = body.fund_keys;
    if (!UUID_RE.test(requestId)) return reply(400, { error: "request_id ต้องเป็น UUID" });
    if (!tambonName || tambonName.length > 120) return reply(400, { error: "กรุณาระบุตำบลตามข้อมูลในระบบ" });
    if (!Array.isArray(fundKeys) || fundKeys.length < 1 || fundKeys.length > 10 ||
        fundKeys.some((key: unknown) => typeof key !== "string" || !/^F[1-9][0-9]{0,3}$/.test(key))) {
      return reply(400, { error: "fund_keys ต้องเป็นรหัสกองทุนเดิมที่ระบบรองรับ" });
    }
    if (new Set(fundKeys).size !== fundKeys.length) {
      return reply(400, { error: "ไม่สามารถเลือกกองทุนซ้ำได้" });
    }
    const applicantMemberId = body.applicant_member_id == null ? null : String(body.applicant_member_id);
    if (applicantMemberId !== null && !UUID_RE.test(applicantMemberId)) {
      return reply(400, { error: "applicant_member_id ต้องเป็น UUID หรือ null" });
    }

    const applicantData = validateApplicantData(body.applicant_data);

    // The caller JWT is passed through to Postgres. No service-role key is used.
    const userDb = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await userDb.auth.getUser(token);
    if (authError || !authData?.user) {
      return reply(401, { error: "เซสชันไม่ถูกต้องหรือหมดอายุ กรุณาเข้าสู่ระบบใหม่" });
    }

    const { data, error } = await userDb.rpc("v67_submit_application_by_legacy_keys", {
      p_request_id: requestId,
      p_applicant_member_id: applicantMemberId,
      p_applicant_data: applicantData,
      p_tambon_name: tambonName,
      p_fund_keys: fundKeys,
    });

    if (error) {
      return reply(mapDatabaseError(error), {
        error: "ฐานข้อมูลไม่อนุญาตให้ยื่นใบสมัคร หรือข้อมูลกองทุน/ตำบลไม่ตรงกับทะเบียนกลาง",
        code: String(error.code || "application_submit_rejected").slice(0, 64),
      });
    }

    return reply(200, { ok: true, result: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาดในการยื่นใบสมัคร";
    return reply(400, { error: message.slice(0, 240) });
  }
});
