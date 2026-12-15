import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10097-enrollment-dual-channel.html", import.meta.url), "utf8");

test("prototype clearly identifies itself as non-production and noindex", () => {
  assert.match(html, /V100\.97 PREVIEW/);
  assert.match(html, /noindex,nofollow,noarchive/);
  assert.match(html, /หน้าทดลองเท่านั้น/);
});

test("both intake channels are present", () => {
  assert.match(html, /ประชาชนสมัครด้วยตนเอง/);
  assert.match(html, /เจ้าหน้าที่สมัครแทน/);
});

test("prototype demonstrates fund and beneficiary selection", () => {
  assert.match(html, /ฌาปนกิจสงเคราะห์ 4 ตำบล/);
  assert.match(html, /กองทุนสวัสดิการลาดบัวขาว/);
  assert.match(html, /ผู้รับผลประโยชน์/);
});

test("prototype does not persist or transmit form data", () => {
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB|fetch\s*\(|XMLHttpRequest|supabase/i);
});

test("submission remains a local demonstration with pending review status", () => {
  assert.match(html, /จำลองการส่งใบสมัครสำเร็จ/);
  assert.match(html, /รอตรวจสอบ/);
  assert.match(html, /DEMO-/);
});
