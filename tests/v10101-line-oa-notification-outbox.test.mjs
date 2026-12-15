import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10101-line-oa-notification-outbox.html", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V101.01-LINE-OA-NOTIFICATION-OUTBOX.md", import.meta.url), "utf8");

test("preview is isolated and has no provider integration", () => {
  assert.match(html, /V101\.01 PREVIEW/);
  assert.match(html, /ไม่มีการเชื่อม LINE OA/);
  assert.match(html, /ไม่มี token, webhook, API/);
  assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|https?:\/\//i);
});

test("outbox event key is deterministic and duplicate keys are rejected", () => {
  assert.match(html, /function eventKey\(ref,event,channel\)/);
  assert.match(html, /rows\.has\(key\)/);
  assert.match(html, /ป้องกันรายการซ้ำแล้ว/);
});

test("consent and demo-only confirmation gate enqueue", () => {
  assert.match(html, /id="consent"/);
  assert.match(html, /id="preview-only"/);
  assert.match(html, /if\(!\$\("#consent"\)\.checked\)/);
  assert.match(html, /if\(!\$\("#preview-only"\)\.checked\)/);
});

test("queue, attempts, retry control and safe message templates exist", () => {
  assert.match(html, /id="queue"/);
  assert.match(html, /attempts/);
  assert.match(html, /function retry\(key\)/);
  assert.match(html, /จำลอง timeout/);
  assert.match(html, /จำลองส่งสำเร็จ/);
  assert.match(html, /x\.attempts\+\+/);
  assert.match(html, /const templates=/);
  assert.match(html, /ไม่ส่งข้อความจริง/);
});

test("production contract documents idempotency, bounded retry, dead-letter and secret safety", () => {
  assert.match(doc, /Unique constraint on idempotency\/event key/);
  assert.match(doc, /exponential backoff plus jitter/);
  assert.match(doc, /dead-letter state/);
  assert.match(doc, /never expose tokens to browser code/);
  assert.match(doc, /consent/);
});
