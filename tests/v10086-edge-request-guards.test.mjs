import test from "node:test";
import assert from "node:assert/strict";
import { readJsonBody, DEFAULT_MAX_JSON_BODY_BYTES } from "../supabase/functions/_shared/request-guards.js";
const jsonRequest = (body, headers = {}) => new Request("https://example.test/function", { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

test("parses a valid JSON object", async () => {
  const result = await readJsonBody(jsonRequest(JSON.stringify({ action: "ping" })));
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { action: "ping" });
});
test("rejects missing Content-Type", async () => {
  const request = new Request("https://example.test/function", { method: "POST", body: "{}" });
  assert.equal((await readJsonBody(request)).status, 415);
});
test("rejects non-JSON Content-Type", async () => {
  assert.equal((await readJsonBody(jsonRequest("{}", { "content-type": "text/plain" }))).status, 415);
});
test("accepts structured JSON media types", async () => {
  const result = await readJsonBody(jsonRequest('{"ok":true}', { "content-type": "application/problem+json; charset=utf-8" }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, { ok: true });
});
test("rejects declared bodies larger than the configured maximum", async () => {
  const result = await readJsonBody(jsonRequest("{}", { "content-length": String(DEFAULT_MAX_JSON_BODY_BYTES + 1) }));
  assert.equal(result.status, 413);
});
test("enforces the byte limit while streaming without Content-Length", async () => {
  const result = await readJsonBody(jsonRequest(" ".repeat(DEFAULT_MAX_JSON_BODY_BYTES + 1)));
  assert.equal(result.status, 413);
});
test("rejects malformed JSON and non-object JSON values", async () => {
  assert.equal((await readJsonBody(jsonRequest("{"))).status, 400);
  assert.equal((await readJsonBody(jsonRequest("[]"))).status, 400);
  assert.equal((await readJsonBody(jsonRequest("null"))).status, 400);
});
