import { toApplicationSummary, type ApplicationRow } from "../_shared/application-read-dto.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });

const ALLOWED_ROLES = new Set(["admin", "executive", "auditor", "registrar"]);
const SUMMARY_COLUMNS = "id,application_no,status,submitted_at,decided_at,created_at,updated_at";

export function createApplicationReadHandler(deps: {
  createClient?: (...args: any[]) => any;
  env?: (name: string) => string | undefined;
} = {}) {
  const clientFactory = deps.createClient;
  const readEnv = deps.env || ((name: string) => Deno.env.get(name));

  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

    try {
      const authorization = req.headers.get("Authorization") || "";
      const match = authorization.match(/^Bearer\s+(\S+)$/i);
      if (!match) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });
      const token = match[1];

      const url = readEnv("SUPABASE_URL") || "";
      const publicKey = readEnv("SUPABASE_ANON_KEY") || readEnv("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !publicKey) return reply(503, { error: "ระบบอ่านข้อมูลยังไม่พร้อมใช้งาน" });

      // Use the caller's JWT for every query. Never use service_role here:
      // Postgres RLS remains the row-scope authority.
      if (!clientFactory) return reply(503, { error: "ระบบอ่านข้อมูลยังไม่พร้อมใช้งาน" });
      const db = clientFactory(url, publicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });

      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return reply(401, { error: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" });

      const { data: profile, error: profileError } = await db
        .from("v67_profiles")
        .select("user_id,app_role,is_active")
        .eq("user_id", authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || profile.is_active !== true || profile.user_id !== authData.user.id) {
        return reply(403, { error: "บัญชีนี้ไม่มีสิทธิ์ใช้งานข้อมูลใบสมัคร" });
      }
      if (!ALLOWED_ROLES.has(profile.app_role)) {
        return reply(403, { error: "บทบาทนี้ไม่มีสิทธิ์อ่านข้อมูลใบสมัคร" });
      }

      const body = await req.json().catch(() => ({}));
      const requestedLimit = Number(body?.limit);
      const limit = Number.isInteger(requestedLimit) && requestedLimit > 0
        ? Math.min(requestedLimit, 100)
        : 50;

      const { data: rows, error: applicationsError } = await db
        .from("v67_applications")
        .select(SUMMARY_COLUMNS)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (applicationsError) throw applicationsError;

      const applications = (Array.isArray(rows) ? rows : [])
        .map((row: ApplicationRow) => toApplicationSummary(row));

      return reply(200, { applications, count: applications.length, limit });
    } catch (_error) {
      // Do not return database details, query text, or personal data to clients.
      return reply(500, { error: "ไม่สามารถอ่านข้อมูลใบสมัครได้ในขณะนี้" });
    }
  };
}

Deno.serve(createApplicationReadHandler());
