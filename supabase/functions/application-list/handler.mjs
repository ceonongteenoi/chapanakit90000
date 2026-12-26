const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const DTO_KEYS = new Set([
  "id", "applicationNo", "status", "tambonId", "submittedAt", "createdAt",
  "updatedAt", "applicantName", "applicantIdLast4", "fundCount", "beneficiaryCount",
]);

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
      const localHttp = parsed.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
      if (parsed.origin !== value ||
          (parsed.protocol !== "https:" && !localHttp) ||
          parsed.username || parsed.password) return null;
      origins.add(parsed.origin);
    } catch {
      return null;
    }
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
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true }).decode(bytes) };
  } catch {
    return { invalidEncoding: true };
  }
}

function normalizeListResult(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) || data.status !== "allowed" ||
      !Array.isArray(data.items) || data.items.length > 100 ||
      !Number.isInteger(data.count) || data.count !== data.items.length) return null;

  const items = [];
  for (const row of data.items) {
    if (!row || typeof row !== "object" || Array.isArray(row) ||
        Object.keys(row).some(key => !DTO_KEYS.has(key)) ||
        !UUID_RE.test(row.id || "") ||
        typeof row.status !== "string" || row.status.length > 40 ||
        (row.tambonId !== null && !UUID_RE.test(row.tambonId || "")) ||
        !Number.isInteger(row.fundCount) || row.fundCount < 0 || row.fundCount > 20 ||
        !Number.isInteger(row.beneficiaryCount) || row.beneficiaryCount < 0 || row.beneficiaryCount > 10) {
      return null;
    }
    const nullableText = ["applicationNo", "submittedAt", "createdAt", "updatedAt", "applicantName", "applicantIdLast4"];
    if (nullableText.some(key => row[key] !== null && typeof row[key] !== "string")) return null;
    if (typeof row.applicantIdLast4 === "string" && !/^\d{4}$/.test(row.applicantIdLast4)) return null;
    items.push({
      id: row.id,
      applicationNo: row.applicationNo,
      status: row.status,
      tambonId: row.tambonId,
      submittedAt: row.submittedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      applicantName: row.applicantName,
      applicantIdLast4: row.applicantIdLast4,
      fundCount: row.fundCount,
      beneficiaryCount: row.beneficiaryCount,
    });
  }
  return { applications: items, count: items.length };
}

/**
 * Candidate caller-JWT-only application list endpoint.
 * The matching SQL RPC is currently a disposable fixture, not a live migration.
 * Do not deploy this function until the RPC is implemented and reviewed in the
 * target Supabase project and real Auth/PostgREST integration tests pass.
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
      const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i)?.[1] || "";
      if (!token) return json(401, { error: "Authentication required" }, headers);
      const contentType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") return json(415, { error: "Content-Type must be application/json" }, headers);

      const bounded = await readBodyWithinLimit(req, MAX_BODY_BYTES);
      if (bounded.tooLarge) return json(413, { error: "Request is too large" }, headers);
      if (bounded.invalidEncoding) return json(400, { error: "Invalid request encoding" }, headers);
      let body;
      try { body = JSON.parse(bounded.text); } catch {
        return json(400, { error: "Invalid JSON" }, headers);
      }
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["request_id", "tambon_filter", "limit"].includes(key)) ||
          !UUID_RE.test(body.request_id || "") ||
          !(body.tambon_filter === undefined || body.tambon_filter === null || UUID_RE.test(body.tambon_filter)) ||
          !(body.limit === undefined || (Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 100))) {
        return json(400, { error: "Invalid application list request" }, headers);
      }

      const url = env("SUPABASE_URL") || "";
      const publicKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !publicKey) return json(503, { error: "Application list service is not configured" }, headers);

      // The public anon/publishable key is paired with the caller JWT.
      // Never use a service-role key or service-role client in this endpoint.
      const db = createClient(url, publicKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401, { error: "Session is invalid or expired" }, headers);

      const { data, error } = await db.rpc("v10389_read_application_list_dto", {
        p_request_id: body.request_id,
        p_tambon_filter: body.tambon_filter ?? null,
        p_limit: body.limit ?? 50,
      });
      if (error || !data || data.status !== "allowed") {
        return json(403, { error: "Application list access was denied" }, headers);
      }
      const normalized = normalizeListResult(data);
      if (!normalized) return json(502, { error: "Application list response was invalid" }, headers);
      return json(200, normalized, headers);
    } catch {
      return json(500, { error: "Application list request could not be completed" }, headers);
    }
  };
}
