const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);
const ITEM_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt", "updatedAt", "applicantName", "funds"]);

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

function nullableTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function normalizeListResult(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.ok !== true ||
      !Array.isArray(data.items) || data.items.length > 100 ||
      !Number.isInteger(data.totalCount) || data.totalCount < 0 ||
      !Number.isInteger(data.limit) || data.limit < 1 || data.limit > 100 ||
      !Number.isInteger(data.offset) || data.offset < 0 || data.offset > 5000 ||
      data.items.length > data.limit ||
      Object.keys(data).some(key => !["ok", "items", "totalCount", "limit", "offset"].includes(key))) return null;

  const applications = [];
  for (const row of data.items) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !ITEM_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        !(row.applicationNo === null || (typeof row.applicationNo === "string" && row.applicationNo.length <= 80)) ||
        !STATUSES.has(row.status) ||
        !(row.tambonId === null || UUID_RE.test(row.tambonId || "")) ||
        !nullableTimestamp(row.submittedAt) || !nullableTimestamp(row.createdAt) ||
        !nullableTimestamp(row.updatedAt) ||
        typeof row.applicantName !== "string" || row.applicantName.length > 160 ||
        !Array.isArray(row.funds) || row.funds.length > 10) return null;

    const funds = [];
    for (const fund of row.funds) {
      if (!fund || typeof fund !== "object" || Array.isArray(fund) ||
          Object.keys(fund).some(key => !["id", "name"].includes(key)) ||
          !UUID_RE.test(fund.id || "") ||
          typeof fund.name !== "string" || fund.name.length > 120) return null;
      funds.push({ id: fund.id, name: fund.name });
    }
    applications.push({
      id: row.id, applicationNo: row.applicationNo, status: row.status,
      tambonId: row.tambonId, submittedAt: row.submittedAt, createdAt: row.createdAt,
      updatedAt: row.updatedAt, applicantName: row.applicantName, funds,
    });
  }
  return { applications, totalCount: data.totalCount, limit: data.limit, offset: data.offset };
}

/**
 * V103.97 caller-JWT-only endpoint candidate for the V103.96 RPC.
 * Do not deploy until the migration is reviewed/applied in a controlled
 * Supabase environment and real Auth/PostgREST integration tests pass.
 */
export function createApplicationListHandler({ createClient, env }) {
  if (typeof createClient !== "function" || typeof env !== "function") {
    throw new Error("Supabase client factory and environment reader are required");
  }
  return async function handleApplicationList(req) {
    const origin = req.headers.get("Origin") || "";
    const allowedOrigins = parseOrigins(env("APPLICATION_LIST_ALLOWED_ORIGINS"));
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
    if (!allowedOrigins) return json(503, { error: "Application list service is not configured" }, headers);
    if (origin && !allowedOrigins.has(origin)) return json(403, { error: "Origin is not approved" }, headers);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json(405, { error: "Method not allowed" }, headers);

    try {
      const token = (req.headers.get("Authorization") || "").match(/^Bearer\\s+(\\S+)$/i)?.[1] || "";
      if (!token) return json(401, { error: "Authentication required" }, headers);
      const contentType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") return json(415, { error: "Content-Type must be application/json" }, headers);

      const bounded = await readBodyWithinLimit(req, MAX_BODY_BYTES);
      if (bounded.tooLarge) return json(413, { error: "Request is too large" }, headers);
      if (bounded.invalidEncoding) return json(400, { error: "Invalid request encoding" }, headers);
      let body;
      try { body = JSON.parse(bounded.text); } catch { return json(400, { error: "Invalid JSON" }, headers); }

      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["request_id", "tambon_filter", "status_filter", "limit", "offset"].includes(key)) ||
          !UUID_RE.test(body.request_id || "") ||
          !(body.tambon_filter === undefined || body.tambon_filter === null || UUID_RE.test(body.tambon_filter)) ||
          !(body.status_filter === undefined || body.status_filter === null || STATUSES.has(body.status_filter)) ||
          !(body.limit === undefined || (Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 100)) ||
          !(body.offset === undefined || (Number.isInteger(body.offset) && body.offset >= 0 && body.offset <= 5000))) {
        return json(400, { error: "Invalid application list request" }, headers);
      }

      const url = env("SUPABASE_URL") || "";
      const publicKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !publicKey) return json(503, { error: "Application list service is not configured" }, headers);
      const db = createClient(url, publicKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401, { error: "Session is invalid or expired" }, headers);

      const { data, error } = await db.rpc("v10396_read_application_list", {
        p_request_id: body.request_id,
        p_tambon_filter: body.tambon_filter ?? null,
        p_status_filter: body.status_filter ?? null,
        p_limit: body.limit ?? 50,
        p_offset: body.offset ?? 0,
      });
      if (error || !data || data.ok !== true) return json(403, { error: "Application list access was denied" }, headers);
      const normalized = normalizeListResult(data);
      if (!normalized) return json(502, { error: "Application list response was invalid" }, headers);
      return json(200, normalized, headers);
    } catch {
      return json(500, { error: "Application list request could not be completed" }, headers);
    }
  };
}
