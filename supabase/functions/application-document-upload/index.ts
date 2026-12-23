import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

const DOCUMENT_TYPES = new Set(["card", "house", "med", "consent", "other"]);
const ALLOWED_STATUSES = new Set(["draft", "submitted", "under_review"]);
const MIME_EXTENSIONS: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/bmp": "bmp",
  "image/tiff": "tif",
  "image/heic": "heic",
  "image/heif": "heif",
  "image/avif": "avif",
};

type Profile = {
  user_id: string;
  app_role: string;
  tambon_id: string | null;
  permission_overrides: Record<string, unknown> | null;
  is_active: boolean;
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS_HEADERS });

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

// Keep this aligned with private.v67_has_permission(). Admin is always allowed;
// for Registrar, an explicit boolean override takes precedence over role defaults.
function hasPermission(profile: Profile, permission: string): boolean {
  if (!profile.is_active) return false;
  if (profile.app_role === "admin") return true;
  const overrides = profile.permission_overrides && typeof profile.permission_overrides === "object"
    ? profile.permission_overrides
    : {};
  if (Object.prototype.hasOwnProperty.call(overrides, permission)) {
    return overrides[permission] === true;
  }
  return profile.app_role === "registrar" &&
    (permission === "applications.create" || permission === "documents.create");
}

function detectMime(bytes: Uint8Array): string | null {
  const starts = (...values: number[]) =>
    values.every((value, index) => bytes[index] === value);
  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.slice(start, start + length));

  if (bytes.length >= 5 && ascii(0, 5) === "%PDF-") return "application/pdf";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (bytes.length >= 6 && ["GIF87a", "GIF89a"].includes(ascii(0, 6))) return "image/gif";
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (starts(0x42, 0x4d)) return "image/bmp";
  if (starts(0x49, 0x49, 0x2a, 0x00) || starts(0x4d, 0x4d, 0x00, 0x2a)) return "image/tiff";

  if (bytes.length >= 12 && ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (["heic", "heix", "hevc", "hevx"].includes(brand)) return "image/heic";
    if (["mif1", "msf1"].includes(brand)) return "image/heif";
    if (["avif", "avis"].includes(brand)) return "image/avif";
  }
  return null;
}

function safeFileStem(name: string): string {
  const base = name.split(/[\\/]/).pop() || "attachment";
  const withoutExtension = base.replace(/\.[^.]*$/, "");
  const safe = withoutExtension.normalize("NFKC")
    .replace(/[^\p{L}\p{N}_-]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return safe || "attachment";
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.match(/^Bearer\s+(.+)$/i)?.[1] || "";
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });

    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!url || !serviceKey) return reply(500, { error: "Server configuration is missing" });

    const configuredLimit = Number(Deno.env.get("APPLICATION_DOCUMENT_MAX_BYTES") || "");
    if (!Number.isSafeInteger(configuredLimit) || configuredLimit <= 0) {
      return reply(503, { error: "ยังไม่ได้กำหนดขนาดไฟล์แนบสูงสุดสำหรับระบบ" });
    }

    const declaredLength = Number(req.headers.get("content-length") || 0);
    if (declaredLength > 0 && declaredLength > configuredLimit + 256 * 1024) {
      return reply(413, { error: "คำขอมีขนาดใหญ่เกินขอบเขตที่กำหนด" });
    }

    const admin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    const caller = authData?.user;
    if (authError || !caller) return reply(401, { error: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" });

    const { data: profile, error: profileError } = await admin
      .from("v67_profiles")
      .select("user_id,app_role,tambon_id,permission_overrides,is_active")
      .eq("user_id", caller.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || profile.user_id !== caller.id || profile.is_active !== true) {
      return reply(403, { error: "บัญชีนี้ไม่มีโปรไฟล์เจ้าหน้าที่ที่เปิดใช้งาน" });
    }
    if (!["admin", "registrar"].includes(profile.app_role) ||
        !hasPermission(profile, "applications.create") ||
        !hasPermission(profile, "documents.create")) {
      return reply(403, { error: "ไม่มีสิทธิ์แนบเอกสารใบสมัคร" });
    }

    const form = await req.formData();
    const applicationId = String(form.get("application_id") || "").trim();
    const documentType = String(form.get("document_type") || "").trim();
    const file = form.get("file");
    if (!isUuid(applicationId)) return reply(400, { error: "รหัสใบสมัครไม่ถูกต้อง" });
    if (!DOCUMENT_TYPES.has(documentType)) return reply(400, { error: "ประเภทเอกสารไม่ถูกต้อง" });
    if (!(file instanceof File)) return reply(400, { error: "ไม่พบไฟล์แนบ" });
    if (file.size <= 0) return reply(400, { error: "ไฟล์ว่าง ไม่สามารถแนบได้" });
    if (file.size > configuredLimit) return reply(413, { error: "ไฟล์มีขนาดเกินขีดจำกัดที่กำหนด" });

    const { data: application, error: applicationError } = await admin
      .from("v67_applications")
      .select("id,tambon_id,status")
      .eq("id", applicationId)
      .maybeSingle();
    if (applicationError) throw applicationError;
    if (!application) return reply(404, { error: "ไม่พบใบสมัครในฐานข้อมูลกลาง" });
    if (!ALLOWED_STATUSES.has(application.status)) {
      return reply(409, { error: "สถานะใบสมัครไม่อนุญาตให้เพิ่มเอกสาร" });
    }
    if (profile.app_role === "registrar" &&
        (!profile.tambon_id || application.tambon_id !== profile.tambon_id)) {
      return reply(403, { error: "ใบสมัครอยู่นอกเขตตำบลที่บัญชีนี้รับผิดชอบ" });
    }

    const { data: links, error: linksError } = await admin
      .from("v67_application_funds")
      .select("fund_id")
      .eq("application_id", applicationId);
    if (linksError) throw linksError;
    const fundIds = Array.from(new Set((links || []).map((row: { fund_id: string }) => row.fund_id)));
    if (!fundIds.length) return reply(409, { error: "ใบสมัครยังไม่เชื่อมโยงกองทุน จึงยังแนบเอกสารไม่ได้" });

    const { data: funds, error: fundsError } = await admin
      .from("v67_funds")
      .select("id,tambon_id,is_active,accepts_applications")
      .in("id", fundIds);
    if (fundsError) throw fundsError;
    if (!funds || funds.length !== fundIds.length ||
        funds.some((fund: { is_active: boolean; accepts_applications: boolean }) =>
          fund.is_active !== true || fund.accepts_applications !== true)) {
      return reply(409, { error: "พบกองทุนที่ไม่พร้อมรับสมัครหรือไม่สามารถยืนยันความสัมพันธ์ได้" });
    }
    if (profile.app_role === "registrar" &&
        funds.some((fund: { tambon_id: string | null }) => fund.tambon_id !== application.tambon_id)) {
      return reply(403, { error: "ใบสมัครมีความสัมพันธ์กับกองทุนนอกเขตตำบลที่รับผิดชอบ" });
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.length !== file.size) return reply(400, { error: "อ่านขนาดไฟล์ไม่ครบถ้วน" });
    const mimeType = detectMime(bytes);
    if (!mimeType) return reply(415, { error: "ชนิดไฟล์ไม่รองรับ หรือข้อมูลไฟล์ไม่ตรงกับชนิดที่แจ้ง" });
    const claimedMime = file.type.toLowerCase();
    if (claimedMime && claimedMime !== "application/octet-stream" &&
        claimedMime !== mimeType && !(claimedMime === "image/jpg" && mimeType === "image/jpeg")) {
      return reply(415, { error: "ชนิดไฟล์ที่แจ้งไม่ตรงกับข้อมูลจริงของไฟล์" });
    }

    const digest = await sha256Hex(bytes);
    const extension = MIME_EXTENSIONS[mimeType];
    const fileName = safeFileStem(file.name) + "." + extension;
    const storagePath = `applications/${applicationId}/${documentType}/${digest}-${fileName}`;

    const { data: existing, error: existingError } = await admin
      .from("v67_documents")
      .select("id,application_id,document_type,storage_bucket,storage_path,mime_type,file_size")
      .eq("storage_bucket", "docs")
      .eq("storage_path", storagePath)
      .maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      if (existing.application_id === applicationId &&
          existing.document_type === documentType &&
          existing.mime_type === mimeType &&
          Number(existing.file_size) === bytes.length) {
        const prefix = `applications/${applicationId}/${documentType}`;
        const objectName = storagePath.slice(prefix.length + 1);
        const { data: objects, error: listError } = await admin.storage
          .from("docs")
          .list(prefix, { limit: 5, search: objectName });
        if (listError) throw listError;
        if (!(objects || []).some((object: { name: string }) => object.name === objectName)) {
          return reply(409, { error: "พบทะเบียนเอกสารเดิม แต่ไม่พบไฟล์จริง กรุณาให้ผู้ดูแลตรวจสอบ" });
        }
        return reply(200, {
          document: {
            id: existing.id,
            application_id: applicationId,
            document_type: documentType,
            storage_bucket: "docs",
            storage_path: storagePath,
            mime_type: mimeType,
            file_size: bytes.length,
          },
          idempotent: true,
        });
      }
      return reply(409, { error: "พบข้อมูลเอกสารซ้ำที่มีรายละเอียดไม่ตรงกัน" });
    }

    const { count, error: countError } = await admin
      .from("v67_documents")
      .select("id", { count: "exact", head: true })
      .eq("application_id", applicationId)
      .eq("storage_bucket", "docs");
    if (countError) throw countError;
    if ((count || 0) >= 5) return reply(409, { error: "ใบสมัครนี้แนบเอกสารครบ 5 ไฟล์แล้ว" });

    const blob = new Blob([bytes], { type: mimeType });
    const { error: uploadError } = await admin.storage
      .from("docs")
      .upload(storagePath, blob, {
        contentType: mimeType,
        cacheControl: "3600",
        upsert: false,
      });
    if (uploadError) {
      console.error("application-document-upload storage error", uploadError.message);
      return reply(502, { error: "อัปโหลดไฟล์ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง" });
    }

    const { data: document, error: metadataError } = await admin
      .from("v67_documents")
      .insert({
        application_id: applicationId,
        document_type: documentType,
        storage_bucket: "docs",
        storage_path: storagePath,
        mime_type: mimeType,
        file_size: bytes.length,
        uploaded_by: caller.id,
      })
      .select("id,application_id,document_type,storage_bucket,storage_path,mime_type,file_size")
      .single();

    if (metadataError || !document) {
      const { error: cleanupError } = await admin.storage.from("docs").remove([storagePath]);
      if (cleanupError) {
        console.error("application-document-upload compensation failed", {
          path: storagePath,
          error: cleanupError.message,
        });
      }
      console.error("application-document-upload metadata error", metadataError?.message || "missing document row");
      return reply(500, { error: "อัปโหลดไฟล์แล้ว แต่บันทึกทะเบียนเอกสารไม่สำเร็จ ระบบพยายามยกเลิกไฟล์ที่อัปโหลดแล้ว" });
    }

    return reply(201, {
      document: {
        id: document.id,
        application_id: applicationId,
        document_type: documentType,
        storage_bucket: "docs",
        storage_path: storagePath,
        mime_type: mimeType,
        file_size: bytes.length,
      },
      idempotent: false,
    });
  } catch (error) {
    console.error("application-document-upload failed", error);
    return reply(500, { error: "เกิดข้อผิดพลาดในการจัดการเอกสารแนบ" });
  }
});
