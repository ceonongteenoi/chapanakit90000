import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10099-document-review-audit.html", import.meta.url), "utf8");

test("preview is isolated and explicitly non-production", () => {
  assert.match(html, /V100\.99 PREVIEW/);
  assert.match(html, /noindex,nofollow,noarchive/);
  assert.match(html, /ต้นแบบจำลองเท่านั้น/);
  assert.match(html, /ไม่มีการบันทึกลงฐานข้อมูล/);
});

test("document checklist exposes received, missing and correction states", () => {
  assert.match(html, /ได้รับแล้ว/);
  assert.match(html, /ยังขาด/);
  assert.match(html, /ต้องแก้ไข/);
  assert.match(html, /ขอเอกสารเพิ่มเติม/);
});

test("review and approval roles are distinct and self-approval is blocked", () => {
  assert.match(html, /ผู้ตรวจเอกสาร/);
  assert.match(html, /ผู้อนุมัติ/);
  assert.match(html, /ผู้ส่งคำขอห้ามอนุมัติคำขอของตนเอง/);
  assert.match(html, /ผู้ส่งคำขอไม่สามารถตรวจหรืออนุมัติคำขอของตนเองได้/);
});

test("audit trail and approval preconditions are present", () => {
  assert.match(html, /Audit Trail/);
  assert.match(html, /ต้องบันทึกผลตรวจเอกสารก่อน/);
  assert.match(html, /มีคำขอเอกสารเพิ่มเติมที่ยังไม่ปิด/);
  assert.match(html, /ไม่มีการอนุมัติหรือเปลี่ยนสถานะจริง/);
});

test("no backend, external network, or browser persistence is introduced", () => {
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB|fetch\s*\(|XMLHttpRequest|https?:\/\//i);
});
