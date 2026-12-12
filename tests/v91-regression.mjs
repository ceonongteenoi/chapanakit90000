import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(([, attrs, body]) => !/\bsrc\s*=/.test(attrs) && !/\btype\s*=\s*["']application\/(?:ld\+)?json["']/i.test(attrs) && body.trim());

assert.ok(inlineScripts.length > 0, 'ต้องพบ inline JavaScript อย่างน้อยหนึ่งบล็อก');
for (let i = 0; i < inlineScripts.length; i++) {
  const [, , body] = inlineScripts[i];
  assert.doesNotThrow(() => new vm.Script(body, { filename: 'index.html:inline-' + (i + 1) }),
    'inline script block ' + (i + 1) + ' ต้อง parse ผ่าน');
}

const has = (pattern, message) => assert.match(html, pattern, message);

// Member filtering: search, archive, tambon/status/fund/payment, recent-date and stable sorting.
has(/function mFilter\s*\(\)/, 'ต้องมีตัวกรองทะเบียนสมาชิก');
has(/if\(f\.hideArch&&!f\.status\)a=a\.filter\(m=>m\.status!=='เก็บถาวร'\)/, 'ต้องซ่อนสมาชิกเก็บถาวรตามค่าเริ่มต้น');
has(/if\(f\.recent\)a=a\.filter\(m=>\{[\s\S]{0,300}ageDays>=0&&ageDays<=Number\(f\.recent\)/, 'ช่วงสมาชิกใหม่ต้องรวมวันปัจจุบันและตัดวันที่อนาคต/วันที่ผิด');
has(/String\(x\.id\)\.localeCompare\(String\(y\.id\)\)/, 'การเรียงสมาชิกต้องมี tie-breaker ที่คงที่');
has(/data-act="mReset"/, 'ต้องมีปุ่มล้างตัวกรองสมาชิก');

// Application queue/archive filtering and inclusive date boundaries.
has(/function aFilter\s*\(\)/, 'ต้องมีตัวกรองใบสมัคร');
has(/if\(f\.from\)a=a\.filter\(x=>dateKey\(x\.createdAt\)>=f\.from\)/, 'วันเริ่มต้นใบสมัครต้องเป็น inclusive');
has(/if\(f\.to\)a=a\.filter\(x=>dateKey\(x\.createdAt\)<=f\.to\)/, 'วันสิ้นสุดใบสมัครต้องเป็น inclusive');
has(/String\(x\.id\)\.localeCompare\(String\(y\.id\)\)/, 'การเรียงใบสมัครต้องมี tie-breaker ที่คงที่');

// Finance ledger: date/fund/type/kind/status/search filters, stable date order and bounded paging.
has(/function ledgerRows\s*\(\)/, 'ต้องมีตัวกรองสมุดรายวัน');
has(/if\(f\.from\)r=r\.filter\(x=>dateKey\(x\.date\)>=f\.from\)/, 'วันเริ่มต้นสมุดรายวันต้องเป็น inclusive');
has(/if\(f\.to\)r=r\.filter\(x=>dateKey\(x\.date\)<=f\.to\)/, 'วันสิ้นสุดสมุดรายวันต้องเป็น inclusive');
has(/if\(f\.voidState==='active'\)r=r\.filter\(x=>!x\.voided\)/, 'ต้องกรองรายการปกติได้');
has(/if\(f\.voidState==='void'\)r=r\.filter\(x=>!!x\.voided\)/, 'ต้องกรองรายการยกเลิกได้');
has(/const page=rows\.slice\(\(f\.page-1\)\*f\.size,f\.page\*f\.size\)/, 'สมุดรายวันต้องแบ่งหน้า');
has(/if\(f\.page>pages\)f\.page=pages/, 'เมื่อผลกรองลดลงต้องปรับหน้าปัจจุบันไม่ให้เกินหน้าสุดท้าย');

// Responsive layout and reduced-motion/print behavior.
has(/@media\(max-width:1100px\)/, 'ต้องมี breakpoint สำหรับ tablet/mobile');
has(/@media\(max-width:820px\)/, 'ต้องมี breakpoint สำหรับ mobile');
has(/@media\(max-width:520px\)/, 'ต้องมี breakpoint สำหรับจอแคบ');
has(/@media\(prefers-reduced-motion:reduce\)/, 'ต้องรองรับ reduced motion');
has(/@media print/, 'ต้องมี print stylesheet');

// The staff permission editor must expose and round-trip the dedicated health-data override.
const appHtml = html;
assert.ok(appHtml.includes("['applications.health.read','อ่านข้อมูลสุขภาพในใบสมัคร']"), 'ต้องมีตัวเลือกสิทธิ์อ่านข้อมูลสุขภาพในหน้าจัดการบัญชี');
assert.ok(appHtml.includes("'applications.health.read':['applications.health.read']"), 'ต้องแปลงสิทธิ์สุขภาพไปยัง permission_overrides ของโปรไฟล์ได้');

// Application privacy contract: the server read projection must gate health data by active-profile permission.
const applicationRead = fs.readFileSync(new URL('../supabase/functions/v67-application-read/index.ts', import.meta.url), 'utf8');
assert.ok(applicationRead.includes('applications.health.read'), 'ต้องมี permission สำหรับข้อมูลสุขภาพในใบสมัคร');
assert.ok(applicationRead.includes('if (key === "health" && !revealHealth) continue;'), 'ต้องตัดข้อมูลสุขภาพออกเมื่อไม่มีสิทธิ์');
assert.ok(applicationRead.includes('sanitizeApplicantData(raw, revealIdCard, revealHealth)'), 'ต้องส่งสิทธิ์ข้อมูลสุขภาพเข้าสู่ตัวกรองฝั่งเซิร์ฟเวอร์');
assert.ok(applicationRead.includes('profile.app_role === "admin"'), 'ข้อมูลสุขภาพต้องปิดเป็นค่าเริ่มต้นสำหรับทุกบทบาทที่ไม่ใช่ admin');
assert.ok(applicationRead.includes('typeof healthOverride === "boolean"'), 'สิทธิ์เฉพาะบัญชีต้องอนุญาตหรือปฏิเสธข้อมูลสุขภาพได้อย่างชัดเจน');

// Account editor must expose the separate health-data profile permission.
assert.match(html, /const UA_PROFILE_PERMS=[\s\S]{0,300}applications\.health\.read/, 'ต้องเพิ่มสิทธิ์ข้อมูลสุขภาพในรายการสิทธิ์เฉพาะบัญชี');
assert.match(html, /UA_PROFILE_PERMS\.map\(p=>/, 'หน้าจัดการบัญชีต้องแสดงสิทธิ์ข้อมูลสุขภาพ');
assert.match(html, /UA_PROFILE_PERMS\.forEach\(p=>/, 'การบันทึกสิทธิ์เฉพาะบัญชีต้องรวมสิทธิ์ข้อมูลสุขภาพ');
const userAdminFunction = fs.readFileSync(new URL('../supabase/functions/v67-user-admin/index.ts', import.meta.url), 'utf8');
assert.ok(userAdminFunction.includes('"applications.health.read"'), 'Edge Function จัดการบัญชีต้องยอมรับ permission override สำหรับข้อมูลสุขภาพ');
assert.ok(userAdminFunction.includes('cleanOverrides(body.permission_overrides)'), 'Edge Function ต้องกรองและบันทึก permission override ผ่าน allowlist');

// Field-level privacy must remain separate from row-level RLS and use the active profile.
assert.ok(applicationRead.includes('.eq("user_id", auth.user.id)'), 'ต้องอ่านสิทธิ์จากโปรไฟล์ของผู้ใช้ที่ยืนยันตัวตนแล้ว');
assert.ok(applicationRead.includes('profile.is_active !== true'), 'บัญชีที่ไม่ active ต้องอ่านใบสมัครไม่ได้');
assert.ok(applicationRead.includes('typeof override === "boolean" ? override : defaultSensitiveReader'), 'สิทธิ์เลขบัตรต้องรองรับ override แบบ allow/deny');
assert.ok(applicationRead.includes('typeof healthOverride === "boolean"'), 'สิทธิ์ข้อมูลสุขภาพต้องรองรับ override แบบ allow/deny');
assert.ok(!applicationRead.includes('SUPABASE_SERVICE_ROLE_KEY'), 'ฟังก์ชันอ่านใบสมัครต้องไม่ใช้ service-role ข้าม RLS');
assert.ok(userAdminFunction.includes('const ROLES = new Set(["admin","executive","treasurer","registrar","collector","auditor","member"])'), 'Edge Function ต้องจำกัดบทบาทไว้ 7 บทบาทที่กำหนด');
assert.ok(userAdminFunction.includes('typeof val === "boolean"'), 'permission override ต้องรับเฉพาะ boolean');


console.log('V91.3 regression checks: PASS');
console.log('Inline JavaScript blocks parsed: ' + inlineScripts.length);
console.log('Coverage: member filters, application date filters, finance ledger filters/pagination, responsive and print rules.');
console.log('Note: static regression only; browser interaction, Supabase RLS and multi-device sync require separate acceptance tests.');


// Storage authorization must use the same trusted role/active state as v67_profiles.
assert.match(userAdminFunction, /app_metadata:\{app_role:role,app_active:true\}/,
  'การสร้างบัญชีต้องกำหนด trusted Auth app_metadata ให้ตรงกับโปรไฟล์');
assert.match(userAdminFunction, /getUserById\(userId\)/,
  'การแก้ไขบัญชีต้องอ่าน app_metadata เดิมเพื่อรักษาคีย์ที่ไม่เกี่ยวข้อง');
assert.match(userAdminFunction, /app_role:nextRole,app_active:nextActive/,
  'การเปลี่ยนบทบาทหรือสถานะต้องซิงค์ app_role และ app_active');
assert.match(userAdminFunction, /if\(authSyncErr\)[\s\S]{0,650}rollbackErr/,
  'เมื่อซิงค์ Auth metadata ไม่สำเร็จ ต้องพยายามคืนค่า v67_profiles เดิม');
assert.match(userAdminFunction, /auth_metadata_synced:true/,
  'บันทึก audit ต้องระบุผลการซิงค์ Auth metadata');


// Document access must authorize the document row with the caller JWT before signing.
const documentAccess = fs.readFileSync(new URL('../supabase/functions/v67-document-access/index.ts', import.meta.url), 'utf8');
assert.ok(documentAccess.includes('userDb.from("v67_documents")'), 'ต้องตรวจเอกสารผ่าน RLS ด้วย client ของผู้ใช้');
assert.ok(documentAccess.includes('.eq("id", documentId)'), 'ต้องค้นเอกสารด้วย document_id ที่ตรวจรูปแบบแล้ว');
assert.ok(documentAccess.includes('document.storage_bucket !== "docs"'), 'ต้องจำกัดเอกสารให้อยู่ใน bucket docs');
assert.ok(documentAccess.includes('safeStoragePath(document.storage_path)'), 'ต้องตรวจ path จากแถวเอกสารก่อนลงนาม');
assert.ok(documentAccess.includes('createSignedUrl(document.storage_path, 120)'), 'ลิงก์เอกสารต้องมีอายุสั้น 120 วินาที');
assert.ok(documentAccess.includes('const signer = createClient(url, serviceKey'), 'service-role ใช้เฉพาะขั้นตอนลงนามหลังตรวจสิทธิ์');
assert.ok(documentAccess.indexOf('userDb.from("v67_documents")') < documentAccess.indexOf('const signer = createClient(url, serviceKey'), 'ต้องตรวจ RLS ก่อนสร้าง service-role signer');
assert.ok(!documentAccess.includes('body.storage_path'), 'ห้ามรับ storage_path จากผู้เรียกโดยตรง');
assert.ok(documentAccess.includes('if (!document) return reply(404'), 'เอกสารที่ไม่มีหรือถูกซ่อนด้วย RLS ต้องปฏิเสธ');
assert.ok(documentAccess.includes('part !== ".."'), 'ต้องป้องกัน path traversal');
assert.ok(documentAccess.includes('expires_in: 120'), 'ต้องส่งเวลาหมดอายุของ signed URL กลับให้ client');

console.log('V99 document-access static security checks: PASS');
