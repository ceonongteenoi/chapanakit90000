import assert from "node:assert/strict";
import fs from "node:fs";

const fn = fs.readFileSync(new URL("../supabase/functions/v67-document-legacy-access/index.ts", import.meta.url), "utf8");
const directFn = fs.readFileSync(new URL("../supabase/functions/v67-document-access/index.ts", import.meta.url), "utf8");
const sql = fs.readFileSync(new URL("../docs/v99-legacy-document-map-proposal.sql", import.meta.url), "utf8");

const digest = fn.indexOf("const tokenDigest = await sha256Hex(legacyToken)");
const lookup = fn.indexOf('.from("v99_legacy_document_map")');
const callerRls = fn.indexOf('userDb.from("v67_documents")');
const sign = fn.indexOf("createSignedUrl(document.storage_path, 120)");
assert.ok(digest >= 0 && digest < lookup, "ต้อง hash legacy token ก่อนค้นหา mapping");
assert.ok(lookup < callerRls, "ต้องค้นหา mapping ก่อนตรวจ document row");
assert.ok(callerRls < sign, "ต้องผ่าน RLS ของ caller ก่อนลงนาม URL");
assert.ok(fn.includes('auth.getUser(accessToken)'), "ต้องยืนยันตัวตนก่อน lookup");
assert.ok(fn.includes('!LEGACY_TOKEN.test(legacyToken)'), "ต้องตรวจรูปแบบ token");
assert.ok(fn.includes('.eq("token_sha256", tokenDigest)'), "lookup ต้องใช้ digest ไม่ใช่ raw token");
assert.ok(fn.includes('.eq("id", mapping.document_id)'), "ต้องตรวจ document_id ผ่าน caller JWT");
assert.ok(fn.includes('document.storage_bucket !== "docs"'), "ต้องจำกัด bucket");
assert.ok(fn.includes("safeStoragePath(document.storage_path)"), "ต้องตรวจ path จาก DB");
assert.ok(!fn.includes("body.storage_path") && !fn.includes("body.document_id"), "ห้ามรับ path หรือ document id จาก caller");
assert.ok(!fn.includes("console.log(legacyToken)") && !fn.includes("console.error(legacyToken)"), "ห้าม log token");
assert.ok(fn.includes('if (!mapping || typeof mapping.document_id !== "string"'), "unknown mapping ต้องตอบ not-found");
assert.ok(fn.includes('if (!document) return reply(404'), "RLS-hidden document ต้องตอบ not-found");
assert.ok(sql.includes("enable row level security"), "mapping table ต้องเปิด RLS");
assert.ok(sql.includes("revoke all on table public.v99_legacy_document_map from anon, authenticated"), "ห้าม browser roles อ่าน mapping");
assert.ok(sql.includes("grant select on table public.v99_legacy_document_map to service_role"), "service role ต้องอ่าน mapping ได้");
assert.ok(sql.includes("document_id uuid not null unique"), "mapping ต้องเป็น one-to-one ต่อ document");

console.log("V99 legacy document resolver static security tests: PASS");

assert.ok(fn.includes('Number(declaredLength) > 4096'), "ต้องจำกัด Content-Length");
assert.ok(fn.includes('byteLength > 4096'), "ต้องจำกัดขนาด body จริงแม้ไม่มี Content-Length");
assert.ok(fn.includes('return reply(413'), "คำขอเกินขนาดต้องถูกปฏิเสธ");
assert.ok(!fn.includes("signError?.message"), "ห้าม log รายละเอียด error จาก Storage signer");
assert.ok(!fn.includes("document.id);"), "ห้าม log document identifier");
assert.ok(fn.includes('error instanceof Error ? error.name : "unknown"'), "catch log ได้เฉพาะชนิด error ไม่ใช่ข้อความ");

assert.ok(directFn.includes('Number(declaredLength) > 4096'), "direct resolver ต้องจำกัด Content-Length");
assert.ok(directFn.includes('byteLength > 4096'), "direct resolver ต้องจำกัด body จริง");
assert.ok(!directFn.includes("signError?.message"), "direct resolver ห้าม log Storage error details");
assert.ok(!directFn.includes("document.id);"), "direct resolver ห้าม log document identifier");
assert.ok(directFn.includes('error instanceof Error ? error.name : "unknown"'), "direct resolver log เฉพาะชนิด error");
