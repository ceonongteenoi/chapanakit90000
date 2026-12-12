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
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function safeStoragePath(value: unknown): value is string {
  if (typeof value !== "string" || value.length < 1 || value.length > 1024) return false;
  if (value.startsWith("/") || value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) return false;
  const segments = value.split("/");
  return segments.every(part => part.length > 0 && part !== "." && part !== "..");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
    if (!url || !anonKey || !serviceKey) return reply(500, { error: "Server configuration missing" });

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });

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
    const documentId = body.document_id;
    if (typeof documentId !== "string" || !UUID.test(documentId)) {
      return reply(400, { error: "รหัสเอกสารไม่ถูกต้อง" });
    }

    // Authorize the document row with the caller JWT. Never use the service client for this read.
    const userDb = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: auth, error: authError } = await userDb.auth.getUser(token);
    if (authError || !auth?.user) return reply(401, { error: "เซสชันไม่ถูกต้องหรือหมดอายุ" });

    const { data: document, error: documentError } = await userDb.from("v67_documents")
      .select("id,storage_bucket,storage_path")
      .eq("id", documentId)
      .maybeSingle();
    if (documentError) {
      console.error("document authorization rejected", documentError.code || "unknown");
      return reply(documentError.code === "42501" ? 403 : 400, {
        error: "ไม่สามารถตรวจสอบสิทธิ์เอกสารได้",
      });
    }
    // RLS-hidden and nonexistent IDs deliberately share the same response.
    if (!document) return reply(404, { error: "ไม่พบเอกสารหรือไม่มีสิทธิ์เข้าถึง" });
    if (document.storage_bucket !== "docs" || !safeStoragePath(document.storage_path)) {
      console.error("document storage mapping rejected");
      return reply(409, { error: "เอกสารยังไม่มีตำแหน่งจัดเก็บที่รองรับ" });
    }

    // Service role is used only after the caller's RLS-authorized document lookup.
    // The object key comes exclusively from the authorized database row, never from the request.
    const signer = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: signed, error: signError } = await signer.storage
      .from("docs")
      .createSignedUrl(document.storage_path, 120);
    if (signError || !signed?.signedUrl) {
      console.error("document signing failed");
      return reply(502, { error: "ไม่สามารถสร้างลิงก์เอกสารชั่วคราวได้" });
    }

    return reply(200, { ok: true, signed_url: signed.signedUrl, expires_in: 120 });
  } catch (error) {
    console.error("document access failed", error instanceof Error ? error.name : "unknown");
    return reply(500, { error: "เกิดข้อผิดพลาดในการเปิดเอกสาร" });
  }
});
