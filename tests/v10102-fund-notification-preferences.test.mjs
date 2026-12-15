import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../preview/v10102-fund-notification-preferences.html", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V101.02-FUND-NOTIFICATION-PREFERENCES.md", import.meta.url), "utf8");

test("prototype contains two independent fund scopes and three channels", () => {
  assert.match(html, /id:"fund4"/);
  assert.match(html, /id:"latbua"/);
  for (const channel of ["line","sms","email"]) assert.match(html, new RegExp(channel));
  assert.match(html, /prefs\[f\.id\]\[p\]\[c\]/);
});

test("purposes are separate and news defaults off", () => {
  assert.match(html, /application:"สถานะใบสมัคร"/);
  assert.match(html, /payment:"แจ้งเตือนการชำระเงิน"/);
  assert.match(html, /news:"ข่าวสาร\/ประชาสัมพันธ์"/);
  assert.match(html, /news:\{line:false,sms:false,email:false\}/);
});

test("authorization check uses selected fund, purpose, and channel", () => {
  assert.match(html, /const f=\$\("#checkFund"\)\.value,p=\$\("#checkPurpose"\)\.value,c=\$\("#checkChannel"\)\.value/);
  assert.match(html, /prefs\[f\]\[p\]\[c\]/);
  assert.match(html, /ไม่อนุญาตให้เข้าคิว/);
});

test("demo has no persistence or external network calls", () => {
  assert.match(html, /ต้นแบบจำลองเท่านั้น/);
  assert.doesNotMatch(html, /fetch\s*\(|XMLHttpRequest|localStorage|sessionStorage|indexedDB|https?:\/\//i);
});

test("production contract covers withdrawal, append-only history, dispatch-time checks", () => {
  assert.match(doc, /append-only consent history/);
  assert.match(doc, /Withdrawal must suppress unsent queued notifications/);
  assert.match(doc, /immediately before provider dispatch/);
  assert.match(doc, /one fund must never authorize another fund/);
});
