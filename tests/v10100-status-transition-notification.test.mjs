import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10100-status-transition-notification.html", import.meta.url), "utf8");

test("preview is isolated and explicitly non-production", () => {
  assert.match(html, /V101\.00 PREVIEW/);
  assert.match(html, /noindex,nofollow,noarchive/);
  assert.match(html, /ต้นแบบจำลองเท่านั้น/);
  assert.match(html, /ไม่มี API หรือการบันทึกข้อมูลถาวร/);
});

test("status transition matrix contains allowed lifecycle stages", () => {
  for (const state of ["submitted", "in_review", "needs_info", "resubmitted", "ready_for_approval", "approved", "rejected", "withdrawn"]) {
    assert.match(html, new RegExp(state));
  }
  assert.match(html, /ผู้ส่งคำขอ/);
  assert.match(html, /ผู้อนุมัติ/);
});

test("approval only follows review-ready state and requires approver role", () => {
  assert.match(html, /from:"ready_for_approval",to:"approved",role:"approver"/);
  assert.match(html, /from:"ready_for_approval",to:"rejected",role:"approver"/);
  assert.match(html, /ต้องระบุเหตุผลการไม่อนุมัติ/);
});

test("notification templates are present but no delivery integration exists", () => {
  assert.match(html, /ข้อความแจ้งเตือน/);
  assert.match(html, /LINE \/ SMS \/ อีเมล/);
  assert.match(html, /const messages=/);
  assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|https?:\/\//i);
});

test("audit events are displayed as local simulation only", () => {
  assert.match(html, /Audit Trail จำลอง/);
  assert.match(html, /ไม่ได้ส่งออกหรือบันทึกถาวร/);
});
