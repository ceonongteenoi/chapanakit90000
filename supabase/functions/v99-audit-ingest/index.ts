import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { normalizeAuditIntent } from "../../../src/audit/audit-event-contract.mjs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const MAX_BODY_BYTES = 8192;
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > MAX_BODY_BYTES) return reply(413, { error: "Request too large" });

    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1] || "";
    if (!token) return reply(401, { error: "Authentication required" });

    const url = Deno.env.get("SUPABASE_URL") || "";
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!url || !publicKey) return reply(503, { error: "Audit service unavailable" });

    // Keep the caller JWT on every database request so table reads remain RLS-scoped.
    const userDb = createClient(url, publicKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userDb.auth.getUser(token);
    if (authError || !auth?.user) return reply(401, { error: "Invalid session" });

    let raw: unknown;
    try {
      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
        return reply(413, { error: "Request too large" });
      }
      raw = JSON.parse(rawBody);
    } catch {
      return reply(400, { error: "Invalid JSON" });
    }
    const intent = normalizeAuditIntent(raw);
    if (!intent) return reply(400, { error: "Invalid audit event" });

    const { data: profile, error: profileError } = await userDb.from("v67_profiles")
      .select("app_role,permission_overrides,is_active")
      .eq("user_id", auth.user.id)
      .maybeSingle();
    if (profileError || !profile || profile.is_active !== true) {
      return reply(403, { error: "Active staff profile required" });
    }

    const table = intent.entity_type === "application" ? "v67_applications" : "v67_members";
    const { data: target, error: targetError } = await userDb.from(table)
      .select("id")
      .eq("id", intent.entity_id)
      .maybeSingle();
    if (targetError || !target) return reply(403, { error: "Record is unavailable to this account" });

    if (intent.action.endsWith(".idcard.reveal")) {
      const permissionKey = intent.entity_type === "application"
        ? "applications.idcard.read"
        : "members.idcard.read";
      const override = profile.permission_overrides?.[permissionKey];
      const allowed = typeof override === "boolean"
        ? override
        : ["admin", "registrar"].includes(String(profile.app_role || ""));
      if (!allowed) return reply(403, { error: "ID-card access is not permitted" });
    }

    // The database RPC is intentionally a hard dependency. It must derive actor,
    // role, tambon and event time from auth.uid()/database state and append to the
    // existing hash chain. It is not present in the current production schema.
    // Never fall back to direct table INSERT or a service-role client.
    const { error: appendError } = await userDb.rpc("v99_append_personal_data_audit", {
      p_action: intent.action,
      p_entity_type: intent.entity_type,
      p_entity_id: intent.entity_id,
      p_request_id: intent.request_id,
      p_metadata: intent.metadata,
    });
    if (appendError) {
      console.error("audit append unavailable", appendError.code || "unknown");
      return reply(503, { error: "Audit recording is not configured" });
    }

    return reply(202, { ok: true, recorded: true });
  } catch {
    // Do not log request bodies, identifiers, tokens, or exception text.
    return reply(500, { error: "Audit request failed" });
  }
});
