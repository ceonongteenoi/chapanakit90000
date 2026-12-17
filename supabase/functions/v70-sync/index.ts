// Reviewed source baseline for Supabase Production v70-sync v7, with repository-only safeguards for hard deletes and unconfirmed financial statuses.
// This file is NOT the deployed Edge Function; Production remains unchanged until a separately approved rollout.
// Keep environment secrets in Supabase secrets; never commit service-role keys.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.119.2";
import { evaluateGenericRefundStatusUpdate } from "./payment-refund-guard.mjs";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
};

const TABLES: Record<string, {
  table: string;
  insert: string[];
  update: string[];
  select: string;
  deleteAllowed: boolean;
}> = {
  application: {
    table: "v67_applications",
    insert: ["legacy_id","application_no","applicant_member_id","applicant_data","tambon_id","status","submitted_at","decision_note"],
    update: ["applicant_data","tambon_id","status","submitted_at","decided_at","decision_note"],
    select: "id,legacy_id,application_no,applicant_member_id,tambon_id,status,submitted_at,decided_at,decision_note,created_at,updated_at",
    deleteAllowed: false,
  },
  member: {
    table: "v67_members",
    insert: ["member_code","prefix","first_name","last_name","full_name","id_card_last4","date_of_birth","phone","address","tambon_id","applied_at","coverage_start","deceased_at","consent_at","notes"],
    update: ["prefix","first_name","last_name","full_name","id_card_last4","date_of_birth","phone","address","tambon_id","member_status","applied_at","coverage_start","deceased_at","consent_at","notes"],
    select: "id,member_code,prefix,first_name,last_name,full_name,id_card_last4,date_of_birth,phone,address,tambon_id,member_status,applied_at,coverage_start,deceased_at,consent_at,notes,created_at,updated_at,created_by,updated_by",
    deleteAllowed: false,
  },
  payment: {
    table: "v67_payments",
    insert: ["receipt_no","member_id","fund_id","payment_type","payment_period","amount","payment_method","payment_status","paid_at","notes"],
    update: ["payment_status","payment_method","notes","void_reason"],
    select: "id,receipt_no,member_id,fund_id,payment_type,payment_period,amount,payment_method,payment_status,paid_at,collector_id,voided_at,voided_by,void_reason,created_at,updated_at",
    deleteAllowed: false,
  },
  expense: {
    table: "v67_expenses",
    insert: ["expense_no","fund_id","claim_id","amount","payee","expense_type","expense_date","notes"],
    update: ["amount","payee","expense_type","expense_date","status","notes"],
    select: "id,expense_no,fund_id,claim_id,amount,payee,expense_type,expense_date,status,approved_by,paid_by,notes,created_by,created_at,updated_at",
    deleteAllowed: false,
  },
  claim: {
    table: "v67_claims",
    insert: ["claim_no","member_id","fund_id","death_date","cause_code","requested_amount","notes"],
    update: ["approved_amount","claim_status","notes"],
    select: "id,claim_no,member_id,fund_id,tambon_id,death_date,cause_code,requested_amount,approved_amount,claim_status,submitted_at,approved_at,paid_at,created_by,updated_by,notes,created_at,updated_at",
    deleteAllowed: false,
  },
  member_fund: {
    table: "v67_member_funds",
    insert: ["member_id","fund_id","status","joined_at"],
    update: ["status","joined_at"],
    select: "id,member_id,fund_id,status,joined_at,created_at",
    deleteAllowed: false,
  },
  beneficiary: {
    table: "v67_member_beneficiaries",
    insert: ["member_id","full_name","relationship","phone","age","id_card_last4"],
    update: ["full_name","relationship","phone","age","id_card_last4"],
    select: "id,member_id,full_name,relationship,phone,age,id_card_last4,created_at,legacy_source_key",
    deleteAllowed: false,
  },
  donation: {
    table: "v70_donations",
    insert: ["receipt_no","legacy_member_id","fund_id","donation_date","amount","payment_method","payment_status","collector_name","notes"],
    update: ["payment_status","payment_method","collector_name","notes"],
    select: "id,receipt_no,legacy_member_id,fund_id,donation_date,amount,payment_method,payment_status,collector_name,notes,created_at,updated_at",
    deleteAllowed: false,
  },
};

const ALLOWED_STATUS: Record<string, Record<string, string[]>> = {
  application: { status: ["draft","submitted","under_review","approved","rejected","cancelled"] },
  member: { member_status: ["pending","active","suspended","deceased","archived"] },
  payment: {
    payment_type: ["entry","annual_due","levy","other"],
    payment_status: ["pending","paid","voided","refunded"],
  },
  expense: { status: ["pending","approved","paid","rejected","voided"] },
  claim: { claim_status: ["draft","submitted","under_review","approved","rejected","paid","cancelled"] },
  member_fund: { status: ["active","inactive","ended"] },
  donation: { payment_status: ["pending","paid","voided","refunded"] },
};

const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: CORS });

function stable(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stable).join(",") + "]";
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().map(k => JSON.stringify(k) + ":" + stable(obj[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, "0")).join("");
}

function validatePayload(entity: string, operation: string, value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("payload ต้องเป็น object");
  const rules = TABLES[entity];
  const allowed = operation === "insert" ? rules.insert : rules.update;
  const payload = value as Record<string, unknown>;
  const keys = Object.keys(payload);
  if (operation === "delete") {
    if (keys.length) throw new Error("คำสั่งลบต้องไม่มี payload");
    return {};
  }
  if (!keys.length) throw new Error("ไม่มีข้อมูลสำหรับบันทึก");
  for (const key of keys) {
    if (!allowed.includes(key)) throw new Error("ไม่อนุญาตให้แก้ไข field: " + key);
    const field = payload[key];
    if (field === undefined || typeof field === "function") throw new Error("ค่าข้อมูลไม่ถูกต้อง: " + key);
    if (typeof field === "string" && field.length > 12000) throw new Error("ข้อมูลยาวเกินกำหนด: " + key);
    if (key === "address" && (!field || typeof field !== "object" || Array.isArray(field))) throw new Error("address ต้องเป็น object");
    if ((key === "age") && field !== null && (!Number.isInteger(field) || Number(field) < 0 || Number(field) > 120)) throw new Error("อายุต้องอยู่ระหว่าง 0 ถึง 120 ปี");
    if (key === "id_card_last4" && field !== null && !/^\d{4}$/.test(String(field))) throw new Error("เลขบัตร 4 ตัวท้ายต้องเป็นตัวเลข 4 หลัก");
    const enumValues = ALLOWED_STATUS[entity]?.[key];
    if (enumValues && !enumValues.includes(String(field))) throw new Error("สถานะไม่ถูกต้อง: " + key);
  }
  return { ...payload };
}

function httpStatus(error: any): number {
  const code = String(error?.code || "");
  if (code === "42501" || code === "PGRST301") return 403;
  if (code === "PGRST116") return 404;
  if (code === "23505") return 409;
  if (code === "23503" || code === "23514" || code === "22P02" || code === "22007" || code === "22003") return 422;
  return 400;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { status: 204, headers: CORS });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > 256 * 1024) return reply(413, { error: "คำขอมีขนาดใหญ่เกินกำหนด" });

  let admin: any = null;
  let ledgerId: string | null = null;
  let writeStarted = false;
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || Deno.env.get("SUPABASE_SECRET_KEY") || "";
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || "";
    if (!url || !serviceKey || !anonKey) return reply(500, { error: "Server configuration missing" });

    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply(401, { error: "กรุณาเข้าสู่ระบบใหม่" });

    admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await admin.auth.getUser(token);
    if (authError || !auth?.user) return reply(401, { error: "เซสชันไม่ถูกต้องหรือหมดอายุ" });

    const actor = auth.user;
    const { data: profile, error: profileError } = await admin.from("v67_profiles")
      .select("user_id,app_role,is_active,tambon_id")
      .eq("user_id", actor.id)
      .maybeSingle();

    if (profileError || !profile || profile.is_active !== true) {
      return reply(403, { error: "บัญชีนี้ไม่มีสิทธิ์ใช้งานระบบหรือถูกระงับแล้ว" });
    }

    let body: any;
    try {
      const rawBody = await req.text();
      if (new TextEncoder().encode(rawBody).byteLength > 256 * 1024) return reply(413, { error: "คำขอมีขนาดใหญ่เกินกำหนด" });
      body = JSON.parse(rawBody);
    } catch {
      return reply(400, { error: "รูปแบบ JSON ไม่ถูกต้อง" });
    }

    const operationKey = String(body.operation_key || "");
    const entity = String(body.entity_type || "");
    const operation = String(body.operation_type || "");
    const entityId = body.entity_id == null ? null : String(body.entity_id);

    if (!/^[A-Za-z0-9._:-]{8,128}$/.test(operationKey)) return reply(400, { error: "operation_key ต้องยาว 8–128 ตัวและใช้ a-z, A-Z, 0-9, ., _, :, -" });
    if (!Object.prototype.hasOwnProperty.call(TABLES, entity)) return reply(400, { error: "entity_type ไม่ถูกต้อง" });
    if (!["insert","update","delete"].includes(operation)) return reply(400, { error: "operation_type ไม่ถูกต้อง" });
    if ((operation === "insert" && entityId) || (operation !== "insert" && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entityId || ""))) {
      return reply(400, { error: "entity_id ไม่ถูกต้องตามชนิดคำสั่ง" });
    }
    if (operation === "delete" && !TABLES[entity].deleteAllowed) {
      return reply(405, { error: "รายการนี้ห้ามลบถาวร ให้ใช้การเปลี่ยนสถานะหรือยกเลิกรายการแทน" });
    }

    const payload = validatePayload(entity, operation, body.payload || {});
    const refundStatusGuard = evaluateGenericRefundStatusUpdate({ operation, entity, payload });
    if (!refundStatusGuard.allowed) {
      return reply(409, { error: refundStatusGuard.message, code: refundStatusGuard.code });
    }
    if (operation === "update" && entity === "payment" && payload.payment_status === "voided" && !String(payload.void_reason || "").trim()) {
      return reply(422, { error: "กรุณาระบุเหตุผลก่อนยกเลิกรายการชำระ" });
    }
    if (operation === "update" && entity === "payment" && payload.payment_status !== "voided" && payload.void_reason !== undefined) {
      return reply(422, { error: "ระบุเหตุผลได้เฉพาะเมื่อยกเลิกรายการชำระ" });
    }
    if (operation === "insert" && entity === "payment" && payload.payment_status !== undefined && !["pending","paid"].includes(String(payload.payment_status))) {
      return reply(422, { error: "สร้างรายการชำระได้เฉพาะสถานะรอตรวจสอบหรือชำระแล้ว" });
    }
    if (operation === "insert" && entity === "donation" && payload.payment_status !== undefined && !["pending","paid"].includes(String(payload.payment_status))) {
      return reply(422, { error: "สร้างรายการบริจาคได้เฉพาะสถานะรอตรวจสอบหรือชำระแล้ว" });
    }
    const hash = await sha256(stable({ entity_type: entity, operation_type: operation, entity_id: entityId, payload }));

    const { data: ledger, error: ledgerError } = await admin.from("v70_sync_operations").insert({
      user_id: actor.id,
      operation_key: operationKey,
      entity_type: entity,
      operation_type: operation,
      entity_id: entityId,
      payload_hash: hash,
      status: "pending",
    }).select("id,user_id,operation_key,entity_type,operation_type,entity_id,payload_hash,status,response,updated_at").single();

    let activeLedger = ledger;
    if (ledgerError) {
      if (ledgerError.code !== "23505") {
        console.error("sync ledger insert failed", ledgerError.code);
        return reply(500, { error: "ไม่สามารถเริ่มบันทึกรายการ Sync ได้" });
      }
      const { data: existing, error: existingError } = await admin.from("v70_sync_operations")
        .select("id,user_id,operation_key,entity_type,operation_type,entity_id,payload_hash,status,response,error_code,updated_at")
        .eq("user_id", actor.id).eq("operation_key", operationKey).maybeSingle();
      if (existingError || !existing) return reply(500, { error: "ไม่สามารถตรวจสอบสถานะคำสั่งซ้ำได้" });
      if (existing.payload_hash !== hash || existing.entity_type !== entity || existing.operation_type !== operation) {
        return reply(409, { error: "operation_key นี้ถูกใช้กับข้อมูลคนละชุดแล้ว กรุณาสร้าง key ใหม่" });
      }
      if (existing.status === "completed") return reply(200, { ok: true, replayed: true, result: existing.response });
      if (existing.status === "failed") return reply(409, { error: "คำสั่งนี้เคยล้มเหลวแล้ว กรุณาตรวจสอบข้อมูลและส่งเป็นคำสั่งใหม่", code: existing.error_code || "previous_failure" });
      return reply(409, { error: "คำสั่งนี้กำลังประมวลผลหรือยังยืนยันผลไม่ได้ กรุณาอย่าส่งซ้ำด้วย key ใหม่", code: "operation_pending" });
    }

    ledgerId = activeLedger.id;
    const userDb = createClient(url, anonKey, {
      global: { headers: { Authorization: "Bearer " + token } },
      auth: { persistSession: false, autoRefreshToken: false },
    });

    let writePayload: Record<string, unknown> = { ...payload };
    const table = TABLES[entity].table;

    if (operation === "insert") {
      if (entity === "member") {
        writePayload.created_by = actor.id;
        writePayload.updated_by = actor.id;
        if (!writePayload.member_status) writePayload.member_status = "pending";
      } else if (entity === "payment") {
        writePayload.collector_id = actor.id;
        // Missing confirmation must never be interpreted as money received.
        if (!writePayload.payment_status) writePayload.payment_status = "pending";
      } else if (entity === "expense") {
        writePayload.created_by = actor.id;
        if (!writePayload.status) writePayload.status = "pending";
      } else if (entity === "claim") {
        const memberId = String(writePayload.member_id || "");
        if (!memberId) throw new Error("ต้องระบุสมาชิกของคำร้อง");
        const { data: member, error: memberError } = await userDb.from("v67_members")
          .select("tambon_id").eq("id", memberId).maybeSingle();
        if (memberError || !member) throw new Error("ไม่พบสมาชิกหรือไม่มีสิทธิ์เข้าถึงสมาชิกนี้");
        writePayload.tambon_id = member.tambon_id;
        writePayload.created_by = actor.id;
        writePayload.updated_by = actor.id;
        writePayload.claim_status = writePayload.claim_status || "submitted";
        writePayload.submitted_at = writePayload.submitted_at || new Date().toISOString();
      } else if (entity === "application") {
        writePayload.created_by = actor.id;
        writePayload.updated_by = actor.id;
      } else if (entity === "member_fund") {
        if (!writePayload.status) writePayload.status = "active";
      } else if (entity === "donation") {
        // Missing confirmation must never be interpreted as money received.
        if (!writePayload.payment_status) writePayload.payment_status = "pending";
      }
    } else if (operation === "update") {
      if (entity === "member" || entity === "claim" || entity === "application") {
        writePayload.updated_at = new Date().toISOString();
        writePayload.updated_by = actor.id;
      }
      if (entity === "payment" && writePayload.payment_status === "voided") {
        writePayload.voided_at = new Date().toISOString();
        writePayload.voided_by = actor.id;
      } else if (entity === "payment" && writePayload.payment_status !== undefined) {
        writePayload.voided_at = null;
        writePayload.voided_by = null;
        writePayload.void_reason = null;
      }
      if (entity === "expense" && writePayload.status === "approved") {
        writePayload.approved_by = actor.id;
      }
      if (entity === "expense" && writePayload.status === "paid") {
        writePayload.paid_by = actor.id;
      }
      if (entity === "claim" && writePayload.claim_status === "approved") {
        writePayload.approved_at = writePayload.approved_at || new Date().toISOString();
      }
      if (entity === "claim" && writePayload.claim_status === "paid") {
        writePayload.paid_at = writePayload.paid_at || new Date().toISOString();
      }
    }

    let result: any = null;
    let writeError: any = null;
    writeStarted = true;
    if (operation === "insert") {
      const response = await userDb.from(table).insert(writePayload).select(TABLES[entity].select).single();
      result = response.data;
      writeError = response.error;
    } else if (operation === "update") {
      const response = await userDb.from(table).update(writePayload).eq("id", entityId)
        .select(TABLES[entity].select).maybeSingle();
      result = response.data;
      writeError = response.error;
      if (!writeError && !result) writeError = { code: "PGRST116", message: "ไม่พบข้อมูลหรือไม่มีสิทธิ์แก้ไขรายการนี้" };
    } else {
      const response = await userDb.from(table).delete().eq("id", entityId).select("id").maybeSingle();
      result = response.data;
      writeError = response.error;
      if (!writeError && !result) writeError = { code: "PGRST116", message: "ไม่พบข้อมูลหรือไม่มีสิทธิ์ลบรายการนี้" };
    }

    if (writeError) {
      const status = httpStatus(writeError);
      const safeCode = String(writeError.code || "write_rejected").slice(0, 64);
      await admin.from("v70_sync_operations").update({
        status: "failed",
        error_code: safeCode,
        updated_at: new Date().toISOString(),
      }).eq("id", activeLedger.id);
      return reply(status, { error: "ฐานข้อมูลปฏิเสธการบันทึก กรุณาตรวจสิทธิ์ ข้อมูลที่กรอก และขอบเขตตำบล", code: safeCode });
    }

    const completedAt = new Date().toISOString();
    const { error: finishError } = await admin.from("v70_sync_operations").update({
      entity_id: result?.id || entityId,
      status: "completed",
      response: result,
      error_code: null,
      completed_at: completedAt,
      updated_at: completedAt,
    }).eq("id", activeLedger.id);

    if (finishError) {
      console.error("sync ledger completion failed", finishError.code);
      return reply(503, { error: "บันทึกข้อมูลแล้ว แต่ยังยืนยันสถานะ Sync ไม่สำเร็จ กรุณาตรวจสอบประวัติคำสั่งก่อนส่งใหม่", code: "ledger_finalize_pending", operation_key: operationKey });
    }

    return reply(200, { ok: true, replayed: false, result });
  } catch (error) {
    if (ledgerId && !writeStarted && admin) {
      try {
        await admin.from("v70_sync_operations").update({
          status: "failed",
          error_code: "validation_or_prewrite_error",
          updated_at: new Date().toISOString(),
        }).eq("id", ledgerId);
      } catch {
        // Leave the ledger pending when its own status update cannot be confirmed.
      }
    }
    const message = error instanceof Error ? error.message : "เกิดข้อผิดพลาด";
    return reply(400, { error: message.slice(0, 240) });
  }
});