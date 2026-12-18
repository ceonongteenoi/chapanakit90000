import { toApplicationSummary, type ApplicationRow } from "../_shared/application-read-dto.ts";

const baseHeaders = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
  "Vary": "Origin",
};

const reply = (status: number, body: Record<string, unknown>, headers: HeadersInit) =>
  new Response(JSON.stringify(body), { status, headers });

const DETAIL_READ_ROLES = new Set(["admin", "registrar"]);
const SUMMARY_ONLY_ROLES = new Set(["executive", "auditor"]);
const SUMMARY_COLUMNS = "id,application_no,status,submitted_at,decided_at,created_at,updated_at";

function hasApplicationReadPermission(profile: { app_role: string; permission_overrides?: unknown }): boolean {
  if (profile.app_role === "admin") return true;
  if (profile.app_role !== "registrar") return false;
  const overrides = profile.permission_overrides;
  if (overrides && typeof overrides === "object" && !Array.isArray(overrides) &&
      Object.prototype.hasOwnProperty.call(overrides, "applications.read")) {
    const value = (overrides as Record<string, unknown>)["applications.read"];
    // Match the database helper: only exact true/false values are meaningful;
    // malformed overrides deny rather than silently falling back to role defaults.
    return value === true || value === "true";
  }
  // The current role default grants applications.read to Registrar.
  return true;
}

function parseAllowedOrigins(raw: string | undefined): Set<string> | null {
  if (!raw?.trim()) return null;
  const values = raw.split(",").map((value) => value.trim());
  if (values.some((value) => !value)) return null;

  const origins = new Set<string>();
  for (const value of values) {
    try {
      const parsed = new URL(value);
      const localHttp = parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
      if (
        parsed.origin !== value ||
        (parsed.protocol !== "https:" && !localHttp) ||
        parsed.username ||
        parsed.password
      ) return null;
      origins.add(parsed.origin);
    } catch {
      return null;
    }
  }
  return origins.size ? origins : null;
}

export function createApplicationReadHandler(deps: {
  createClient?: (...args: any[]) => any;
  env?: (name: string) => string | undefined;
} = {}) {
  const clientFactory = deps.createClient;
  const readEnv = deps.env || ((name: string) => Deno.env.get(name));

  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("Origin");
    const allowedOrigins = parseAllowedOrigins(readEnv("APPLICATION_READ_ALLOWED_ORIGINS"));
    const headers = new Headers(baseHeaders);
    if (!allowedOrigins) {
      return reply(503, { error: "ระบบอ่านข้อมูลยังไม่พร้อมใช้งาน" }, headers);
    }
    const originAllowed = !origin || allowedOrigins.has(origin);
    if (origin && originAllowed) headers.set("Access-Control-Allow-Origin", origin);

    // CORS is only a browser boundary; JWT validation and database authorization
    // remain mandatory for every request, including requests without an Origin.
    if (!originAllowed) {
      return reply(403, { error: "Origin นี้ไม่ได้รับอนุญาต" }, headers);
    }
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply(405, { error: "Method not allowed" }, headers);

    try {
      const authorization = req.headers.get("Authorization") || "";
      const match = authorization.match(/^Bearer\s+(\S+)$/i);
      if (!match) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" }, headers);
      const token = match[1];

      const url = readEnv("SUPABASE_URL") || "";
      const publicKey = readEnv("SUPABASE_ANON_KEY") || readEnv("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !publicKey) return reply(503, { error: "ระบบอ่านข้อมูลยังไม่พร้อมใช้งาน" }, headers);

      // Use the caller's JWT for every query. Never use service_role here:
      // Postgres RLS remains the row-scope authority.
      if (!clientFactory) return reply(503, { error: "ระบบอ่านข้อมูลยังไม่พร้อมใช้งาน" }, headers);
      const db = clientFactory(url, publicKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: `Bearer ${token}` } },
      });

      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return reply(401, { error: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" }, headers);

      const { data: profile, error: profileError } = await db
        .from("v67_profiles")
        .select("user_id,app_role,is_active,permission_overrides")
        .eq("user_id", authData.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profile || profile.is_active !== true || profile.user_id !== authData.user.id) {
        return reply(403, { error: "บัญชีนี้ไม่มีสิทธิ์ใช้งานข้อมูลใบสมัคร" }, headers);
      }
      // Executive and Auditor must use a separate summary-only endpoint.
      // The current caller-JWT RLS policy intentionally denies their direct SELECT;
      // do not turn that denial into a misleading successful empty result.
      if (SUMMARY_ONLY_ROLES.has(profile.app_role)) {
        return reply(503, { error: "บริการสรุปข้อมูลสำหรับบทบาทนี้ยังไม่พร้อมใช้งาน" }, headers);
      }
      if (!DETAIL_READ_ROLES.has(profile.app_role) || !hasApplicationReadPermission(profile)) {
        return reply(403, { error: "บทบาทนี้ไม่มีสิทธิ์อ่านข้อมูลใบสมัคร" }, headers);
      }

      let body: any;
      try {
        body = await req.json();
      } catch {
        return reply(400, { error: "รูปแบบคำขอไม่ถูกต้อง" }, headers);
      }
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

      return reply(200, { applications, count: applications.length, limit }, headers);
    } catch (_error) {
      // Do not return database details, query text, or personal data to clients.
      return reply(500, { error: "ไม่สามารถอ่านข้อมูลใบสมัครได้ในขณะนี้" }, headers);
    }
  };
}
