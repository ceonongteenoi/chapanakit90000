import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const prior = await readFile(new URL("../docs/V10185-document-role-parent-authorization-matrix.md", import.meta.url), "utf8");
const lifecycle = await readFile(new URL("../docs/V10190-payment-proof-lifecycle-and-retention-contract.md", import.meta.url), "utf8");
const contract = await readFile(new URL("../docs/V10191-payment-proof-role-access-matrix.md", import.meta.url), "utf8");
function roleBlock(role) { const start = html.indexOf(" " + role + ":{", html.indexOf("const ROLES=")); assert.ok(start >= 0, "missing role " + role); const end = html.indexOf("\n", start); return html.slice(start, end < 0 ? undefined : end); }
test("role defaults distinguish fin.receive from documents.read", () => {
 assert.match(roleBlock("admin"), /perms:\x27\*\x27/);
 assert.match(roleBlock("treasurer"), /fin\.receive/); assert.match(roleBlock("treasurer"), /documents\.read/);
 assert.match(roleBlock("collector"), /fin\.receive/); assert.doesNotMatch(roleBlock("collector"), /documents\.read/);
 assert.match(roleBlock("registrar"), /documents\.read/); assert.doesNotMatch(roleBlock("registrar"), /fin\.receive/);
 assert.doesNotMatch(roleBlock("executive"), /fin\.receive/); assert.doesNotMatch(roleBlock("auditor"), /fin\.receive/);
 assert.doesNotMatch(roleBlock("member"), /fin\.receive|documents\.read/);
});
test("late proof flow checks fin.receive and stores legacy p.proof", () => { assert.match(html, /A\.proofSave=async d=>[\s\S]*?!need\(\x27fin\.receive\x27\)/); assert.match(html, /p\.proof=await proofRead\(el\.files\[0\]\)/); });
test("payment lifecycle requires payment-derived authorization and version preservation", () => { assert.match(lifecycle, /payment\x27s member, fund, and tambon relationship is the authorization source/); assert.match(lifecycle, /Replacements create a traceable new version/); });
test("normalized document RLS remains distinct from payment proof authorization", () => { assert.match(prior, /Permission keys alone do not bypass/i); assert.match(contract, /same payment-derived scope to metadata reads and Storage downloads/); assert.match(contract, /fin\.receive must not silently grant broad proof-read/); });
test("unresolved role decisions and production boundary remain explicit", () => { assert.match(contract, /Unresolved decisions/); assert.match(contract, /Whether Collector should view\/download proofs/); assert.match(contract, /Whether Auditor is global/); assert.match(contract, /Member self-service proof viewing/); assert.match(contract, /No SQL, RLS, Storage policy/); });