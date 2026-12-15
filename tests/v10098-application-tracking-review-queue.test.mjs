import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10098-application-tracking-review-queue.html", import.meta.url), "utf8");

test("prototype is explicitly preview-only and noindex", () => {
  assert.match(html, /V100\.98 PREVIEW/);
  assert.match(html, /noindex,nofollow,noarchive/);
  assert.match(html, /ตัวอย่างจำลองเท่านั้น/);
});

test("public tracking uses reference lookup and contains no national ID input", () => {
  assert.match(html, /รหัสอ้างอิงใบสมัคร/);
  assert.doesNotMatch(html, /id=["'](?:national-id|id-card)["']|name=["'](?:nationalId|idCard)["']/i);
});

test("staff queue includes fund and status filters", () => {
  assert.match(html, /คิวใบสมัครรอตรวจสอบ/);
  assert.match(html, /filter-fund/);
  assert.match(html, /filter-status/);
});

test("both funds and both intake channels are represented by synthetic fixtures", () => {
  assert.match(html, /ฌาปนกิจสงเคราะห์ 4 ตำบล/);
  assert.match(html, /กองทุนสวัสดิการลาดบัวขาว/);
  assert.match(html, /สมัครด้วยตนเอง/);
  assert.match(html, /เจ้าหน้าที่สมัครแทน/);
  assert.match(html, /ผู้สมัครตัวอย่าง/);
});

test("prototype has no persistence, network, or state mutation controls", () => {
  assert.doesNotMatch(html, /localStorage|sessionStorage|indexedDB|fetch\s*\(|XMLHttpRequest/i);
  assert.match(html, /ยังปิดไว้ใน prototype/);
});
