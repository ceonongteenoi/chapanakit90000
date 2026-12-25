/**
 * V103.84 server-side reveal adapter.
 * Calls the audited caller-JWT RPC before loading a key or decrypting.
 * Never log decrypted identity, key material, or ciphertext.
 */
import { decryptApplicantPiiWithKeyring } from "../_shared/applicant-pii-keyring.mjs";

const BASE_HEADERS = {
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "Vary": "Origin",
};
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PURPOSES = new Set(["application_review", "correction_review", "member_request"]);
const MAX_BODY_BYTES = 4096;

const reply = (status, body, headers) =>
  new Response(JSON.stringify(body), { status, headers });

function parseAllowedOrigins(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const values = raw.split(",").map(value => value.trim());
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

function validEnvelope(data, applicationId) {
  return data && typeof data === "object" &&
    data.status === "allowed" &&
    typeof data.application_id === "string" &&
    data.application_id.toLowerCase() === applicationId.toLowerCase() &&
    UUID_RE.test(data.encryption_aad_request_id || "") &&
    UUID_RE.test(data.audit_request_id || "") &&
    typeof data.ciphertext_base64 === "string" &&
    typeof data.nonce_base64 === "string" &&
    /^[A-Za-z0-9_-]{1,24}$/.test(data.encryption_key_version || "") &&
    /^\d{4}$/.test(data.last4 || "");
}

export function createApplicantPiiReadHandler(deps = {}) {
  const createClient = deps.createClient;
  const readEnv = deps.env || (name => Deno.env.get(name));
  const loadKeyring = deps.loadKeyring;
  const decrypt = deps.decrypt || decryptApplicantPiiWithKeyring;

  return async req => {
    const headers = new Headers(BASE_HEADERS);
    const origins = parseAllowedOrigins(readEnv("APPLICANT_PII_READ_ALLOWED_ORIGINS"));
    if (!origins) return reply(503, { error: "บริการข้อมูลส่วนบุคคลยังไม่ได้ตั้งค่า" }, headers);

    const origin = req.headers.get("Origin");
    if (origin && !origins.has(origin)) {
      return reply(403, { error: "Origin นี้ไม่ได้รับอนุญาต" }, headers);
    }
    if (origin) headers.set("Access-Control-Allow-Origin", origin);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (req.method !== "POST") return reply(405, { error: "Method not allowed" }, headers);

    try {
      const match = (req.headers.get("Authorization") || "").match(/^Bearer\s+(\S+)$/i);
      if (!match) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" }, headers);
      const token = match[1];

      const raw = await req.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
        return reply(413, { error: "คำขอมีขนาดเกินกำหนด" }, headers);
      }
      let body;
      try {
        body = JSON.parse(raw);
      } catch {
        return reply(400, { error: "รูปแบบคำขอไม่ถูกต้อง" }, headers);
      }
      if (!body || typeof body !== "object" || Array.isArray(body) ||
          Object.keys(body).some(key => !["application_id", "request_id", "purpose_code"].includes(key))) {
        return reply(400, { error: "ข้อมูลคำขอไม่ถูกต้อง" }, headers);
      }
      const applicationId = String(body.application_id || "");
      const requestId = String(body.request_id || "");
      const purposeCode = String(body.purpose_code || "");
      if (!UUID_RE.test(applicationId) || !UUID_RE.test(requestId) || !PURPOSES.has(purposeCode)) {
        return reply(400, { error: "รหัสใบสมัคร คำขอ หรือวัตถุประสงค์ไม่ถูกต้อง" }, headers);
      }

      const url = readEnv("SUPABASE_URL") || "";
      const anonKey = readEnv("SUPABASE_ANON_KEY") || readEnv("SUPABASE_PUBLISHABLE_KEY") || "";
      if (!url || !anonKey || typeof createClient !== "function") {
        return reply(503, { error: "บริการข้อมูลส่วนบุคคลยังไม่พร้อมใช้งาน" }, headers);
      }

      // All database calls use the caller JWT and public key. Never use service_role.
      const db = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: "Bearer " + token } },
      });
      const { data: authData, error: authError } = await db.auth.getUser(token);
      if (authError || !authData?.user?.id) {
        return reply(401, { error: "เซสชันไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่" }, headers);
      }

      const { data, error } = await db.rpc("v10383_read_encrypted_applicant_pii", {
        p_application_id: applicationId,
        p_request_id: requestId,
        p_purpose_code: purposeCode,
      });
      if (error) {
        const code = String(error.code || "");
        return reply(code === "42501" || code === "PGRST301" ? 403 : 503,
          { error: "ไม่สามารถอนุญาตการเปิดดูข้อมูลได้" }, headers);
      }

      if (data?.status === "denied") {
        return reply(403, { error: "บัญชีนี้ไม่มีสิทธิ์เปิดดูข้อมูลส่วนบุคคล", reason: data.reason }, headers);
      }
      if (data?.status === "not_found") {
        return reply(404, { error: "ไม่พบใบสมัครที่ระบุ" }, headers);
      }
      if (data?.status === "request_conflict") {
        return reply(409, { error: "รหัสคำขอนี้ถูกใช้กับข้อมูลหรือวัตถุประสงค์อื่นแล้ว" }, headers);
      }
      if (!validEnvelope(data, applicationId)) {
        return reply(503, { error: "ข้อมูลเข้ารหัสจากระบบตรวจสอบไม่ผ่าน" }, headers);
      }

      // Only after the database has persisted an allowed audit decision do we
      // load the server keyring and decrypt using the ORIGINAL submission request ID.
      if (typeof loadKeyring !== "function") {
        return reply(503, { error: "ระบบกุญแจเข้ารหัสยังไม่พร้อมใช้งาน" }, headers);
      }
      let keyring;
      try {
        keyring = await loadKeyring();
      } catch {
        return reply(503, { error: "ระบบกุญแจเข้ารหัสยังไม่พร้อมใช้งาน" }, headers);
      }
      const applicantId = await decrypt({
        ciphertextBase64: data.ciphertext_base64,
        nonceBase64: data.nonce_base64,
        encryptionKeyVersion: data.encryption_key_version,
        last4: data.last4,
      }, data.encryption_aad_request_id, keyring);
      if (typeof applicantId !== "string" || !applicantId.length) {
        return reply(503, { error: "ข้อมูลที่ถอดรหัสไม่ผ่านการตรวจสอบ" }, headers);
      }

      return reply(200, {
        application_id: applicationId,
        applicant_national_id: applicantId,
        last4: data.last4,
        audit_request_id: data.audit_request_id,
      }, headers);
    } catch {
      // Never expose errors that may contain key, ciphertext, or personal data.
      return reply(500, { error: "ไม่สามารถเปิดดูข้อมูลส่วนบุคคลได้ในขณะนี้" }, headers);
    }
  };
}
