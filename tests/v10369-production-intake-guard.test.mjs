import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("Production application submit and draft save are blocked until the normalized API is wired", () => {
  const start = html.indexOf("function saveApp(status){");
  const collect = html.indexOf("const d=collect(),errs0=validate(d,status==='draft');", start);
  assert.ok(start >= 0 && collect > start);
  const guard = html.slice(start, collect);
  assert.match(guard, /if\(APP_IS_PRODUCTION\)/);
  assert.match(guard, /ยังไม่ได้ถูกส่งหรือบันทึก/);
  assert.match(guard, /return null/);
});
