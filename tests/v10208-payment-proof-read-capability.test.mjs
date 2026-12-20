import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const src = await readFile(new URL("../index.html", import.meta.url), "utf8");
function between(start, end) {
  const a = src.indexOf(start);
  assert.ok(a >= 0, "missing source marker: " + start);
  const b = src.indexOf(end, a + start.length);
  assert.ok(b > a, "missing end marker: " + end);
  return src.slice(a, b);
}

const perms = between("const PERMS=[", "const ROLES={");
const roles = between("const ROLES={", "const CAUSES={");
const proof = between("const rc=receipt;receipt=function(p)", "A.proofSave=async d=>");
const view = between("A.proofView=d=>", "A.proofSave=async d=>");
const iconFlow = between("{let t=0;const dec=()=>", "/* นำเข้าข้อมูล:");

test("payment proof has a dedicated capability distinct from finance and document read", () => {
  assert.ok(perms.includes("['payment_proof.read','ดูหลักฐานการชำระเงิน']"));
  assert.doesNotMatch(perms, /\['fin\.view','ดูบัญชีการเงิน'\][\s\S]{0,160}\['payment_proof\.read'/);
});

test("Admin is allowed by wildcard and no non-admin default role receives proof-read access", () => {
  assert.match(roles, /admin:\{[^}]*perms:'\*'/);
  for (const role of ["executive", "treasurer", "registrar", "collector", "auditor", "member"]) {
    const match = roles.match(new RegExp(role + ":\\{[^}]*\\}"));
    assert.ok(match, "missing role " + role);
    assert.doesNotMatch(match[0], /payment_proof\.read/);
  }
});

test("proof viewer checks the dedicated capability before resolving or rendering proof", () => {
  assert.match(view, /^A\.proofView=d=>\{if\(!can\('payment_proof\.read'\)\)/);
  assert.ok(view.indexOf("payment_proof.read") < view.indexOf("S.pays.find"));
});

test("printed receipt does not append payment proof without the dedicated capability", () => {
  assert.ok(proof.includes("can('payment_proof.read')&&p.proof"));
});

test("unauthorized roles see a locked indicator rather than a proof-view action", () => {
  assert.ok(iconFlow.includes("can('payment_proof.read')"));
  assert.ok(iconFlow.includes("ไม่มีสิทธิ์ดูหลักฐาน"));
  assert.ok(iconFlow.includes("can('fin.receive')"));
});

test("the new permission is not aliased to the existing V67 payments.read mapping", () => {
  const mapping = between("const V67_OLD_PERMS={", "const V67_SUPPORTED_OLD_PERMS=");
  assert.ok(mapping.includes("'payments.read':['fin.view']"));
  assert.doesNotMatch(mapping, /payment_proof\.read/);
});
