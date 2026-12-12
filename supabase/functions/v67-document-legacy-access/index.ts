import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS });
const LEGACY_TOKEN = /^b:[0-9a-z]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
function safeStoragePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 1 || value.length > 1024) return false;
  if (value.startsWith("/") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return false;
  return value.split("/").every(part => part.length > 0 && part !== "." && part !== "..");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
    if (!url || !anonKey || !serviceKey) return reply(500, { error: "Server configuration missing" });

    const authorization = req.headers.get("Authorization") || "";
    const match = authorization.match(/^Bearer\s+(.+)$/i);
    if (!match) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });
    const accessToken = match[1];

    const declaredLength = req.headers.get("content-length");
    if (declaredLength && (!/^\\d+$/.test(declaredLength) || Number(declaredLength) > 4096)) {
      return reply(413, { error: "คำขอมีขนาดใหญ่เกินกำหนด" });
    }

    let body: Record<string, unknown>;
    try {
      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).byteLength > 4096) {
        return reply(413, { error: "คำขอมีขนาดใหญ่เกินกำหนด" });
      }
      const parsed: unknown = JSON.parse(rawBody);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return reply(400, { error: "ข้อมูลคำขอไม่ถูกต้อง" });
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return reply(400, { error: "ข้อมูลคำขอไม่ถูกต้อง" });
    }

    const legacyToken = body.legacy_token;
    if (typeof legacyToken !== "string" || legacyToken.length > 256 || !LEGACY_TOKEN.test(legacyToken)) {
      return reply(400, { error: "รหัสเอกสารเดิมไม่ถูกต้อง" });
    }

    // Authenticate the caller before any privileged lookup.
    const userDb = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + accessToken } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userDb.auth.getUser(accessToken);
    if (authError || !auth?.user) return reply(401, { error: "เซสชันไม่ถูกต้องหรือหมดอายุ" });

    // Only the digest is queried/stored; the raw legacy token is never persisted or logged.
    const tokenDigest = await sha256Hex(legacyToken);
    const serviceDb = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: mapping, error: mappingError } = await serviceDb
      .from("v99_legacy_document_map")
      .select("document_id")
      .eq("token_sha256", tokenDigest)
      .maybeSingle();

    if (mappingError) {
      console.error("legacy document map lookup failed", mappingError.code || "unknown");
      return reply(503, { error: "ไม่สามารถเปิดเอกสารได้ในขณะนี้" });
    }
    if (!mapping || typeof mapping.document_id !== "string" || !UUID.test(mapping.document_id)) {
      return reply(404, { error: "ไม่พบเอกสารหรือไม่มีสิทธิ์เข้าถึง" });
    }

    // Critical boundary: resolve the candidate row again with the caller JWT.
    // The mapping table never grants access; v67_documents RLS remains authoritative.
    const { data: document, error: documentError } = await userDb.from("v67_documents")
      .select("id,storage_bucket,storage_path")
      .eq("id", mapping.document_id)
      .maybeSingle();
    if (documentError) {
      console.error("legacy document authorization rejected", documentError.code || "unknown");
      return reply(503, { error: "ไม่สามารถตรวจสอบสิทธิ์เอกสารได้" });
    }
    if (!document) return reply(404, { error: "ไม่พบเอกสารหรือไม่มีสิทธิ์เข้าถึง" });
    if (document.storage_bucket !== "docs" || !safeStoragePath(document.storage_path)) {
      console.error("legacy document storage mapping rejected");
      return reply(409, { error: "เอกสารยังไม่มีตำแหน่งจัดเก็บที่รองรับ" });
    }

    // Sign only the path from the RLS-authorized row. Never accept a path from the caller.
    const { data: signed, error: signError } = await serviceDb.storage
      .from("docs").createSignedUrl(document.storage_path, 120);
    if (signError || !signed?.signedUrl) {
      console.error("legacy document signing failed");
      return reply(502, { error: "ไม่สามารถสร้างลิงก์เอกสารชั่วคราวได้" });
    }
    return reply(200, { ok: true, signed_url: signed.signedUrl, expires_in: 120 });
  } catch (error) {
    console.error("legacy document access failed", error instanceof Error ? error.name : "unknown");
    return reply(500, { error: "เกิดข้อผิดพลาดในการเปิดเอกสาร" });
  }
});
