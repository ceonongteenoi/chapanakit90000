const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const ROOT_KEYS = new Set(["ok", "monthStart", "timezone", "totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount", "byTambon"]);
const TAMBON_KEYS = new Set(["tambonId", "tambonName", "totalCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount"]);
const COUNT_KEYS = ["totalCount", "monthlyCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount", "unassignedCount"];

function json(status, body, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}

function parseOrigins(raw) {
  if (!String(raw || "").trim()) return null;
  const values = String(raw).split(",").map(value => value.trim());
  if (values.some(value => !value)) return null;
  const origins = new Set();
  for (const value of values) {
    try {
      const parsed = new URL(value);
      const localHttp = parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
      if (parsed.origin !== value || (parsed.protocol !== "https:" && !localHttp) || parsed.username || parsed.password) return null;
      origins.add(parsed.origin);
    } catch { return null; }
  }
  return origins.size ? origins : null;
}

function isPublicSupabaseKey(value) {
  const key = String(value || "").trim();
  if (!key || key.startsWith("sb_secret_") || key.toLowerCase().includes("service_role")) return false;
  const parts = key.split(".");
  if (parts.length === 3) {
    try {
      const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
      const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
      if (payload?.role && payload.role !== "anon") return false;
    } catch { return false; }
  }
  return key.startsWith("sb_publishable_") || parts.length === 3;
}

async function readBodyWithinLimit(req, maxBytes) {
  const declared = Number(req.headers.get("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) return { tooLarge: true };
  if (!req.body) return { text: "" };
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream already closed */ }
      return { tooLarge: true };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) }; }
  catch { return { invalidEncoding: true }; }
}

function validCount(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 1000000000;
}

function normalizeAggregate(data, expectedMonth, expectedTimezone) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.ok !== true ||
      Object.keys(data).some(key => !ROOT_KEYS.has(key)) ||
      data.monthStart !== expectedMonth || data.timezone !== expectedTimezone ||
      COUNT_KEYS.some(key => !validCount(data[key])) ||
      !Array.isArray(data.byTambon) || data.byTambon.length > 100) return null;
  const byTambon = [];
  for (const item of data.byTambon) {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).some(key => !TAMBON_KEYS.has(key)) ||
        !UUID_RE.test(item.tambonId || "") ||
        typeof item.tambonName !== "string" || !item.tambonName.trim() || item.tambonName.length > 120 ||
        ["totalCount", "submittedCount", "underReviewCount", "approvedCount", "rejectedCount", "cancelledCount", "draftCount"].some(key => !validCount(item[key]))) return null;
    byTambon.push({
      tambonId: item.tambonId, tambonName: item.tambonName,
      totalCount: item.totalCount, submittedCount: item.submittedCount,
      underReviewCount: item.underReviewCount, approvedCount: item.approvedCount,
      rejectedCount: item.rejectedCount, cancelledCount: item.cancelledCount,
      draftCount: item.draftCount,
    });
  }
  return {
    monthStart: data.monthStart, timezone: data.timezone,
    totalCount: data.totalCount, monthlyCount: data.monthlyCount,
    submittedCount: data.submittedCount, underReviewCount: data.underReviewCount,
    approvedCount: data.approvedCount, rejectedCount: data.rejectedCount,
    cancelledCount: data.cancelledCount, draftCount: data.draftCount,
    unassignedCount: data.unassignedCount, byTambon,
  };
}

function normalizeSupabaseUrl(value) {
  try {
    const parsed = new URL(value);
    const localHttp = parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if ((parsed.protocol !== "https:" && !localHttp) || parsed.username || parsed.password ||
        parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch { return null; }
}

/**
 * V104.11 caller-JWT-only Edge candidate for the audited V104.10 aggregate RPC.
 * It accepts aggregate query parameters only and returns an exact PII-free allowlist.
 * Do not deploy until controlled Supabase integration tests pass.
 */
export function createDashboardAggregateHandler({ createClient, env }) {
  if (typeof createClient !== "function" || typeof env !== "function") {
    throw new Error("Supabase client factory and environment reader are required");
  }
  return async function handleDashboardAggregate(req) {
    const origin = req.headers.get("Origin") || "";
    const allowedOrigins = parseOrigins(env("DASHBOARD_AGGREGATE_ALLOWED_ORIGINS"));
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "Vary": "Origin",
      ...(origin && allowedOrigins?.has(origin) ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      } : {}),
    };
    if (!allowedOrigins) return json(503, { error: "Dashboard aggregate service is not configured" }, headers);
    if (origin && !allowedOrigins.has(origin)) return json(403, { error: "Origin is not approved" }, headers);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json(405, { error: "Method not allowed" }, headers);

    try {
      const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1] || "";
      if (!token) return json(401, { error: "Authentication required" }, headers);
      const contentType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") return json(415, { error: "Content-Type must be application/json" }, headers);

      const bounded = await readBodyWithinLimit(req, MAX_BODY_BYTES);
      if (bounded.tooLarge) return json(413, { error: "Request is too large" }, headers);
      if (bounded.invalidEncoding) return json(400, { error: "Invalid request encoding" }, headers);
      let body;
      try { body = JSON.parse(bounded.text); } catch { return json(400, { error: "Invalid JSON" }, headers); }

      const validMonth = typeof body?.month === "string" && /^\d{4}-(0[1-9]|1[0-2])-01$/.test(body.month) &&
        body.month >= "2000-01-01" && body.month <= "2100-12-01";
      const validTimezone = typeof body?.timezone === "string" && body.timezone.length > 0 && body.timezone.length <= 64;
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["request_id", "month", "timezone", "tambon_filter"].includes(key)) ||
          !UUID_RE.test(body.request_id || "") || !validMonth || !validTimezone ||
          !(body.tambon_filter === undefined || body.tambon_filter === null || UUID_RE.test(body.tambon_filter))) {
        return json(400, { error: "Invalid dashboard aggregate request" }, headers);
      }

      const url = normalizeSupabaseUrl(env("SUPABASE_URL") || "");
      const publicKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !isPublicSupabaseKey(publicKey)) return json(503, { error: "Dashboard aggregate service is not configured" }, headers);
      const db = createClient(url, publicKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401, { error: "Session is invalid or expired" }, headers);

      const { data, error } = await db.rpc("v10410_read_dashboard_aggregate", {
        p_request_id: body.request_id,
        p_month: body.month,
        p_timezone: body.timezone,
        p_tambon_filter: body.tambon_filter ?? null,
      });
      if (error || !data || data.ok !== true) return json(403, { error: "Dashboard aggregate access was denied" }, headers);
      const normalized = normalizeAggregate(data, body.month, body.timezone);
      if (!normalized) return json(502, { error: "Dashboard aggregate response was invalid" }, headers);
      return json(200, normalized, headers);
    } catch {
      return json(500, { error: "Dashboard aggregate request could not be completed" }, headers);
    }
  };
}
