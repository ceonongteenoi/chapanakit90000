import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("Audit page clearly labels the existing list as device-local only", () => {
  assert.match(html, /บันทึกตรวจสอบในอุปกรณ์ \(Local Audit\)/);
  assert.match(html, /ไม่ใช่ Audit Log กลางจาก Supabase/);
  assert.match(html, /ตรวจความสมบูรณ์ในเครื่อง/);
});

test("Audit page does not imply that local hash verification proves the server audit chain", () => {
  assert.match(html, /ตรวจเฉพาะสายข้อมูล Local/);
  assert.match(html, /ไม่ได้ยืนยันความถูกต้องของ Audit Log บนเซิร์ฟเวอร์/);
});

test("Audit page exposes the central audit RPC as unavailable without fabricating records", () => {
  assert.match(html, /สถานะ Audit กลาง \(Supabase\)/);
  assert.match(html, /ยังไม่พร้อมใช้งาน/);
  assert.match(html, /v99_append_personal_data_audit/);
  assert.match(html, /ไม่สร้างรายการ Audit จำลอง/);
});

test("Local audit actions are explicitly described as local-only", () => {
  assert.match(html, /ทดสอบข้อมูลในเครื่อง/);
  assert.match(html, /ส่งออก CSV ในเครื่อง/);
});
