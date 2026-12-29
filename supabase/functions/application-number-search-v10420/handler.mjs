const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);
const ROOT_KEYS = new Set(["ok", "items", "limit"]);
const ITEM_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt"]);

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

function normalizeSupabaseUrl(value) {
  try {
    const parsed = new URL(value);
    const localHttp = parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if ((parsed.protocol !== "https:" && !localHttp) || parsed.username || parsed.password ||
        parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
    return parsed.origin;
  } catch { return null; }
}

function validQuery(value) {
  return typeof value === "string" && value === value.trim() &&
    value.length >= 3 && value.length <= 40 &&
    !/[%_\\\s]/.test(value);
}

function validTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function normalizeSearchResult(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.ok !== true ||
      Object.keys(data).some(key => !ROOT_KEYS.has(key)) ||
      !Array.isArray(data.items) || data.items.length > 20 ||
      !Number.isInteger(data.limit) || data.limit < 1 || data.limit > 20 ||
      data.items.length > data.limit) return null;

  const items = [];
  for (const row of data.items) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !ITEM_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        typeof row.applicationNo !== "string" || !row.applicationNo.trim() || row.applicationNo.length > 80 ||
        !STATUSES.has(row.status) ||
        !(row.tambonId === null || UUID_RE.test(row.tambonId || "")) ||
        !validTimestamp(row.submittedAt) || !validTimestamp(row.createdAt)) return null;
    items.push({
      id: row.id,
      applicationNo: row.applicationNo,
      status: row.status,
      tambonId: row.tambonId,
      submittedAt: row.submittedAt,
      createdAt: row.createdAt,
    });
  }
  return { items, limit: data.limit };
}

/**
 * V104.20 caller-JWT-only Edge candidate for V104.19 application-number search.
 * Application number is the only searchable field; no applicant_data is read or returned.
 * Do not deploy until controlled Supabase Auth/PostgREST integration tests pass.
 */
export function createApplicationNumberSearchHandler({ createClient, env }) {
  if (typeof createClient !== "function" || typeof env !== "function") {
    throw new Error("Supabase client factory and environment reader are required");
  }
  return async function handleApplicationNumberSearch(req) {
    const origin = req.headers.get("Origin") || "";
    const allowedOrigins = parseOrigins(env("APPLICATION_NUMBER_SEARCH_ALLOWED_ORIGINS"));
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
    if (!allowedOrigins) return json(503, { error: "Application search service is not configured" }, headers);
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

      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["request_id", "query", "limit"].includes(key)) ||
          !UUID_RE.test(body.request_id || "") || !validQuery(body.query) ||
          !(body.limit === undefined || (Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 20))) {
        return json(400, { error: "Invalid application-number search request" }, headers);
      }

      const url = normalizeSupabaseUrl(env("SUPABASE_URL") || "");
      const publicKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !isPublicSupabaseKey(publicKey)) return json(503, { error: "Application search service is not configured" }, headers);
      const db = createClient(url, publicKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401, { error: "Session is invalid or expired" }, headers);

      const { data, error } = await db.rpc("v10419_search_applications_by_number", {
        p_request_id: body.request_id,
        p_query: body.query,
        p_limit: body.limit ?? 10,
      });
      if (error || !data || data.ok !== true) return json(403, { error: "Application search access was denied" }, headers);
      const normalized = normalizeSearchResult(data);
      if (!normalized) return json(502, { error: "Application search response was invalid" }, headers);
      return json(200, normalized, headers);
    } catch {
      return json(500, { error: "Application search request could not be completed" }, headers);
    }
  };
}
