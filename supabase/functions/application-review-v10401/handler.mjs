const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 4096;
const STATUSES = new Set(["draft", "submitted", "under_review", "approved", "rejected", "cancelled"]);
const ROOT_KEYS = new Set(["id", "applicationNo", "status", "tambonId", "tambonName", "submittedAt", "createdAt", "updatedAt", "applicant", "funds", "beneficiaries"]);
const APPLICANT_KEYS = new Set(["prefix", "firstName", "lastName", "idLast4", "dateOfBirth", "phone", "address", "moo", "tambon", "consent"]);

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

function nullableTimestamp(value) {
  return value === null || (typeof value === "string" && value.length <= 40 && Number.isFinite(Date.parse(value)));
}

function boundedString(value, max, nullable = false) {
  return (nullable && value === null) || (typeof value === "string" && value.length <= max);
}

function normalizeReviewResult(data) {
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      Object.keys(data).some(key => !["ok", "application"].includes(key)) || data.ok !== true) return null;
  const a = data.application;
  if (!a || typeof a !== "object" || Array.isArray(a) ||
      Object.keys(a).some(key => !ROOT_KEYS.has(key)) ||
      !UUID_RE.test(a.id || "") ||
      !boundedString(a.applicationNo, 80) ||
      !STATUSES.has(a.status) ||
      !UUID_RE.test(a.tambonId || "") ||
      !boundedString(a.tambonName, 120) ||
      !nullableTimestamp(a.submittedAt) || !nullableTimestamp(a.createdAt) || !nullableTimestamp(a.updatedAt) ||
      !Array.isArray(a.funds) || a.funds.length > 10 ||
      !Array.isArray(a.beneficiaries) || a.beneficiaries.length > 10) return null;

  const p = a.applicant;
  if (!p || typeof p !== "object" || Array.isArray(p) ||
      Object.keys(p).some(key => !APPLICANT_KEYS.has(key)) ||
      !boundedString(p.prefix, 40) || !boundedString(p.firstName, 100) ||
      !boundedString(p.lastName, 100) ||
      !(p.idLast4 === null || (typeof p.idLast4 === "string" && /^\d{4}$/.test(p.idLast4))) ||
      !boundedString(p.dateOfBirth, 10) || !/^(?:\\d{4}-\\d{2}-\\d{2})?$/.test(p.dateOfBirth) || !boundedString(p.phone, 32) ||
      !boundedString(p.address, 300) || !boundedString(p.moo, 40) ||
      !boundedString(p.tambon, 120) || typeof p.consent !== "boolean") return null;

  const funds = [];
  for (const f of a.funds) {
    if (!f || typeof f !== "object" || Array.isArray(f) ||
        Object.keys(f).some(key => !["id", "name"].includes(key)) ||
        !UUID_RE.test(f.id || "") || !boundedString(f.name, 120)) return null;
    funds.push({ id: f.id, name: f.name });
  }

  const beneficiaries = [];
  for (const b of a.beneficiaries) {
    if (!b || typeof b !== "object" || Array.isArray(b) ||
        Object.keys(b).some(key => !["position", "name", "relationship", "age"].includes(key)) ||
        !Number.isInteger(b.position) || b.position < 1 || b.position > 10 ||
        !boundedString(b.name, 160) || !boundedString(b.relationship, 80) ||
        !boundedString(b.age, 4)) return null;
    beneficiaries.push({ position: b.position, name: b.name, relationship: b.relationship, age: b.age });
  }

  return {
    application: {
      id: a.id, applicationNo: a.applicationNo, status: a.status, tambonId: a.tambonId,
      tambonName: a.tambonName, submittedAt: a.submittedAt, createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      applicant: {
        prefix: p.prefix, firstName: p.firstName, lastName: p.lastName, idLast4: p.idLast4,
        dateOfBirth: p.dateOfBirth, phone: p.phone, address: p.address, moo: p.moo,
        tambon: p.tambon, consent: p.consent,
      },
      funds, beneficiaries,
    },
  };
}

/**
 * V104.01 caller-JWT endpoint for V104.00 audited application review.
 * Do not deploy until migration replay, code review, and real Supabase integration pass.
 */
export function createApplicationReviewHandler({ createClient, env }) {
  if (typeof createClient !== "function" || typeof env !== "function") {
    throw new Error("Supabase client factory and environment reader are required");
  }
  return async function handleApplicationReview(req) {
    const origin = req.headers.get("Origin") || "";
    const allowedOrigins = parseOrigins(env("APPLICATION_REVIEW_ALLOWED_ORIGINS"));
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
    if (!allowedOrigins) return json(503, { error: "Application review service is not configured" }, headers);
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
          Object.keys(body).some(key => !["application_id", "request_id"].includes(key)) ||
          !UUID_RE.test(body.application_id || "") || !UUID_RE.test(body.request_id || "")) {
        return json(400, { error: "Invalid application review request" }, headers);
      }

      const url = env("SUPABASE_URL") || "";
      const publicKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      let parsedUrl;
      try { parsedUrl = new URL(url); } catch { return json(503, { error: "Application review service is not configured" }, headers); }
      const localHttp = parsedUrl.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsedUrl.hostname);
      if ((parsedUrl.protocol !== "https:" && !localHttp) || parsedUrl.pathname !== "/" ||
          parsedUrl.username || parsedUrl.password || parsedUrl.search || parsedUrl.hash ||
          !isPublicSupabaseKey(publicKey)) {
        return json(503, { error: "Application review service is not configured" }, headers);
      }

      const db = createClient(parsedUrl.origin, publicKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) return json(401, { error: "Session is invalid or expired" }, headers);

      const { data, error } = await db.rpc("v10400_read_application_review", {
        p_application_id: body.application_id,
        p_request_id: body.request_id,
        p_purpose: "application_review",
      });
      if (error || !data || data.ok !== true) return json(403, { error: "Application review access was denied" }, headers);
      const normalized = normalizeReviewResult(data);
      if (!normalized) return json(502, { error: "Application review response was invalid" }, headers);
      return json(200, normalized, headers);
    } catch {
      return json(500, { error: "Application review request could not be completed" }, headers);
    }
  };
}
