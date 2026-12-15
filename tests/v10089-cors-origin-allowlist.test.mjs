import test from "node:test";
import assert from "node:assert/strict";
import { corsForRequest } from "../supabase/functions/_shared/cors-allowlist.js";
const req = (origin) => new Request("https://project.supabase.co/functions/v1/test", { method:"POST", headers: origin ? {Origin:origin} : {} });
test("allows exact configured origin and echoes only it", () => {
 const r=corsForRequest(req("https://chapanakit90000.vercel.app"),"https://chapanakit90000.vercel.app");
 assert.equal(r.allowed,true); assert.equal(r.headers["Access-Control-Allow-Origin"],"https://chapanakit90000.vercel.app"); assert.equal(r.headers.Vary,"Origin");
});
test("rejects unknown and lookalike origins", () => {
 assert.equal(corsForRequest(req("https://evil.example"),"https://chapanakit90000.vercel.app").allowed,false);
 assert.equal(corsForRequest(req("https://chapanakit90000.vercel.app.evil.example"),"https://chapanakit90000.vercel.app").allowed,false);
});
test("rejects wildcard, paths, credentials, and malformed allowlist entries", () => {
 for (const x of ["*","https://chapanakit90000.vercel.app/","https://user:pass@example.com","bad"]) assert.equal(corsForRequest(req("https://chapanakit90000.vercel.app"),x).allowed,false);
});
test("fails closed for browser origins when configuration is empty", () => {
 assert.equal(corsForRequest(req("https://chapanakit90000.vercel.app"),"").allowed,false);
});
test("allows server-to-server requests without Origin but emits no CORS headers", () => {
 const r=corsForRequest(req(null),""); assert.equal(r.allowed,true); assert.deepEqual(r.headers,{});
});
test("supports multiple exact origins", () => {
 const list="https://chapanakit90000.vercel.app,https://preview.example.test";
 assert.equal(corsForRequest(req("https://preview.example.test"),list).allowed,true);
 assert.equal(corsForRequest(req("https://other.example.test"),list).allowed,false);
});
test("includes Supabase retry and trace headers", () => {
 const h=corsForRequest(req("https://chapanakit90000.vercel.app"),"https://chapanakit90000.vercel.app").headers;
 assert.match(h["Access-Control-Allow-Headers"],/x-retry-count/); assert.match(h["Access-Control-Allow-Headers"],/traceparent/);
 assert.equal(h["Access-Control-Allow-Methods"],"POST, OPTIONS");
});
