import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const src=await readFile(new URL("../index.html",import.meta.url),"utf8");
const doc=await readFile(new URL("../docs/V10195-payment-proof-data-exposure-boundary.md",import.meta.url),"utf8");
function between(start,end){const a=src.indexOf(start);assert.ok(a>=0,"missing "+start);const b=src.indexOf(end,a);assert.ok(b>a,"missing end "+end);return src.slice(a,b)}
const projection=between("const selectByTable={","const data=await Promise.all(names.map");
const mapping=between("const pays=d.v67_payments.map","const claims=d.v67_claims.map");
const legacy=between("async function loadLegacyKvReadOnly(profile)","async function loadProductionReadState(profile)");
const fallback=between("async function loadProductionReadState(profile)","async function blobIn(d)");
const sync=between("async function sbSync(mode)","\n{const s0=save;SB.save0=s0;");
const proof=between("A.proofView=d=>","A.proofSave=async d=>");
test("normalized v67_payments projection has no proof field or relation",()=>{
 const line=projection.match(/v67_payments:'([^']+)'/);
 assert.ok(line,"payment projection missing");
 assert.match(line[1],/^id,legacy_id,receipt_no,member_id,fund_id,/);
 assert.doesNotMatch(line[1],/proof|document|storage_path/i);
 assert.match(doc,/does not include a proof path, proof metadata relation, or proof content field/);
});
test("normalized payment mapping does not hydrate legacy proof",()=>{
 assert.match(mapping,/return\{id:p\.legacy_id\|\|p\.id/);
 assert.match(mapping,/fundId:fm\.fundId/);
 assert.doesNotMatch(mapping,/proof\s*:/);
});
test("legacy KV read requires Admin and is read-only",()=>{
 assert.match(legacy,/profile\.role!=='admin'/);
 assert.match(legacy,/next\._legacyKvReadOnly=true/);
 assert.match(legacy,/\/rest\/v1\/kv\?select=key,data/);
});
test("normalized-to-legacy fallback is Admin-only",()=>{
 assert.match(fallback,/if\(!profile\|\|profile\.role!=='admin'\)return normalized/);
 assert.match(fallback,/return await loadLegacyKvReadOnly\(profile\)/);
});
test("legacy KV sync is Admin-only",()=>{
 assert.match(sync,/sess\.role!=='admin'/);
 assert.match(sync,/sess\.authSource!=='v67_profiles'/);
 assert.match(sync,/fresh\.role!=='admin'/);
});
test("proof view reads the in-memory legacy payment proof object",()=>{
 assert.match(proof,/S\.pays\.find\(x=>x\.id===d\.id\)/);
 assert.match(proof,/const pr=p\.proof/);
 assert.doesNotMatch(proof,/V67Adapter|v67_documents|payment_proofs|sbDownload/);
 assert.match(doc,/does not establish that any person has accessed a proof improperly/i);
});
test("migration contract preserves legacy data and requires payment-bound reconciliation",()=>{
 assert.match(doc,/payment_id/);
 assert.match(doc,/Do not remove legacy proof data/);
 assert.match(doc,/idempotency, versioning, immutable audit events/);
 assert.match(doc,/No SQL migration, RLS or Storage policy/);
});