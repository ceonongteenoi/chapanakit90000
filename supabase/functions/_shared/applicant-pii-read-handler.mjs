import { revealApplicantPiiAfterAuthorization } from "./audited-applicant-pii-reveal.mjs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PURPOSES = new Set(["application_review", "correction_review", "member_request"]);
const MAX_BODY_BYTES = 4096;

function json(status, body, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}

function parseOrigins(value) {
  return new Set(String(value || "").split(",").map(x => x.trim()).filter(Boolean));
}

async function readBodyWithinLimit(req, maxBytes) {
  const declaredLength = Number(req.headers.get("Content-Length") || 0);
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { tooLarge: true };
  }
  if (!req.body) return { text: "" };

  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      try { await reader.cancel(); } catch { /* stream is already aborted */ }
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

/**
 * Testable handler factory for a caller-JWT-only applicant PII read endpoint.
 * It deliberately accepts an injected Supabase client factory; production Edge
 * Function wiring supplies createClient from supabase-js.
 */
export function createApplicantPiiReadHandler({ createClient, env }) {
  if (typeof createClient !== "function" || typeof env !== "function") {
    throw new Error("Supabase client factory and environment reader are required");
  }

  return async function handleApplicantPiiRead(req) {
    const origin = req.headers.get("Origin") || "";
    const origins = parseOrigins(env("APPROVED_WEB_ORIGINS"));
    if (origin && !origins.has(origin)) {
      return json(403, { error: "Origin is not approved" }, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Vary": "Origin",
      });
    }

    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
      "Vary": "Origin",
      ...(origin ? {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      } : {}),
    };

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return json(405, { error: "Method not allowed" }, headers);

    try {
      const token = (req.headers.get("Authorization") || "").match(/^Bearer\s+(.+)$/i)?.[1] || "";
      if (!token) return json(401, { error: "Authentication required" }, headers);

      const url = env("SUPABASE_URL") || "";
      const anonKey = env("SUPABASE_ANON_KEY") || env("SUPABASE_PUBLISHABLE_KEY") || "";
      const rawKeyring = env("APPLICANT_PII_KEYRING_JSON") || "";
      if (!url || !anonKey || !rawKeyring) {
        return json(503, { error: "Applicant PII service is not configured" }, headers);
      }

      const contentType = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") {
        return json(415, { error: "Content-Type must be application/json" }, headers);
      }

      const boundedBody = await readBodyWithinLimit(req, MAX_BODY_BYTES);
      if (boundedBody.tooLarge) {
        return json(413, { error: "Request is too large" }, headers);
      }
      if (boundedBody.invalidEncoding) {
        return json(400, { error: "Invalid request encoding" }, headers);
      }
      let body;
      try { body = JSON.parse(boundedBody.text); } catch {
        return json(400, { error: "Invalid JSON" }, headers);
      }
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["application_id", "request_id", "purpose_code"].includes(key)) ||
          !UUID_RE.test(body.application_id || "") || !UUID_RE.test(body.request_id || "") ||
          !PURPOSES.has(body.purpose_code)) {
        return json(400, { error: "Invalid PII read request" }, headers);
      }

      let keyring;
      try { keyring = JSON.parse(rawKeyring); } catch {
        return json(503, { error: "Applicant PII keyring is not configured correctly" }, headers);
      }

      // The anon key is public; the caller's JWT is the only authorization
      // identity sent to Supabase. Never substitute a service-role key here.
      const userDb = createClient(url, anonKey, {
        global: { headers: { Authorization: "Bearer " + token } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: authData, error: authError } = await userDb.auth.getUser(token);
      if (authError || !authData?.user?.id) {
        return json(401, { error: "Session is invalid or expired" }, headers);
      }

      const { data, error } = await userDb.rpc("v10383_read_encrypted_applicant_pii", {
        p_application_id: body.application_id,
        p_request_id: body.request_id,
        p_purpose_code: body.purpose_code,
      });
      if (error) return json(403, { error: "Applicant PII access was denied" }, headers);

      try {
        const result = await revealApplicantPiiAfterAuthorization({
          applicationId: body.application_id,
          requestId: body.request_id,
          purposeCode: body.purpose_code,
          keyring,
          authorizeRead: async () => data,
        });
        return json(200, {
          ok: true,
          result: {
            application_id: result.applicationId,
            national_id: result.nationalId,
            last4: result.last4,
            audit_request_id: result.auditRequestId,
          },
        }, headers);
      } catch {
        // Do not disclose whether the application exists, key version, or
        // cryptographic failure details to the caller.
        return json(403, { error: "Applicant PII access was denied" }, headers);
      }
    } catch {
      return json(500, { error: "Applicant PII request could not be completed" }, headers);
    }
  };
}
