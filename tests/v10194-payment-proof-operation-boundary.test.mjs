import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const src = await readFile(new URL("../index.html", import.meta.url), "utf8");
const doc = await readFile(new URL("../docs/V10194-payment-proof-operation-boundary-audit.md", import.meta.url), "utf8");
function between(start, end) { const a=src.indexOf(start); assert.ok(a>=0,"missing "+start); const b=src.indexOf(end,a); assert.ok(b>a,"missing end "+end); return src.slice(a,b); }
const roles=between("const ROLES={","};");
const proof=between("async function proofRead(f)","{let t=0;const dec=()");
const view=between("A.proofView=d=>","A.proofSave=async d=>");
const save=between("A.proofSave=async d=>","{let t=0;const dec=()");
test("default proof-related role permissions remain accurately documented",()=>{
 assert.match(roles,/executive:[\s\S]*?perms:\['member\.view','app\.view','fin\.view'/);
 assert.match(roles,/treasurer:[\s\S]*?'documents\.read'/);
 assert.match(roles,/collector:[\s\S]*?perms:\['member\.view','fin\.view','fin\.receive'/);
 const collector=roles.match(/collector:\{[\s\S]*?\n auditor:/)?.[0]||"";
 assert.doesNotMatch(collector,/documents\.read/);
 assert.match(roles,/auditor:[\s\S]*?'documents\.read'/);
});
test("initial proof is stored on legacy payment objects",()=>{
 assert.match(proof,/async function proofRead/);
 assert.match(proof,/const fp=F\.pay/);
 assert.match(proof,/nw\.forEach\(p=>p\.proof=pr\)/);
 assert.match(doc,/legacy client-side payment state/);
});
test("late proof attachment requires fin.receive and prevents overwrite",()=>{
 assert.match(save,/p\.proof\|\|!need\('fin\.receive'\)/);
 assert.match(save,/p\.proof=await proofRead/);
 assert.match(save,/audit\('fin\.proof'/);
});
test("proof-view handler has no local explicit permission guard before rendering",()=>{
 assert.match(view,/S\.pays\.find\(x=>x\.id===d\.id\)/);
 assert.match(view,/openModal\('หลักฐานการชำระ '\+p\.no/);
 const beforeRender=view.slice(0,view.indexOf("openModal("));
 assert.doesNotMatch(beforeRender,/\b(?:can|need)\s*\(/);
 assert.match(doc,/not proof of an exploit or a Production incident/);
});
test("audit distinguishes proof reads from fin.view and documents.read",()=>{
 assert.match(doc,/Do not infer proof-read access from `fin\.view`, `documents\.read`, or `fin\.receive` alone/);
 assert.match(doc,/exact payment scope/);
 assert.match(doc,/No SQL migration, RLS or Storage policy/);
});