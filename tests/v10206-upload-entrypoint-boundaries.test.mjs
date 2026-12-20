import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");
const inventory = await readFile(new URL("../docs/V10167-storage-file-flow-compatibility-inventory.md", import.meta.url), "utf8");

function between(start, end) {
  const a = html.indexOf(start);
  assert.ok(a >= 0, "missing source marker: " + start);
  const b = html.indexOf(end, a + start.length);
  assert.ok(b > a, "missing end marker: " + end);
  return html.slice(a, b);
}

const intake = between("CHG.wizFile=async el=>", "CHG.wizDocFile=async el=>");
const application = between("CHG.wizDocFile=async el=>", "CHG.importFile=el=>");
const proof = between("async function proofRead(f)", "{const pf=payForm;");
const initialProof = between("const fp=F.pay;", "const rc=receipt;");
const lateProof = between("A.proofSave=async d=>", "{let t=0;const dec=()");
const viewProof = between("A.proofView=d=>", "A.proofSave=async d=>");

test("member intake card remains a separate image-only wizard flow", () => {
  assert.ok(html.includes('id="wizFile" accept="image/*"'));
  assert.ok(intake.includes("fileURL(file)"));
  assert.ok(intake.includes("shrink(raw,1000,.8)"));
  assert.ok(intake.includes("W.card={source:'upload',dataUrl:url"));
  assert.doesNotMatch(intake, /file\.size\s*[><=]/);
  assert.ok(inventory.includes("no explicit source-file size check is visible in the intake handler"));
});

test("application attachments preserve PDF bytes, resize images, and cap count at five", () => {
  assert.ok(html.includes('id="wizDocFile" accept="image/*,application/pdf"'));
  assert.ok(application.includes("W.docs.length>=5"));
  assert.ok(application.includes("file.type.startsWith('image/')"));
  assert.ok(application.includes("shrink(await fileURL(file),900,.7)"));
  assert.ok(application.includes("type:file.type,size:file.size,dataUrl:u"));
  assert.doesNotMatch(application, /file\.size\s*[><=]/);
  assert.ok(inventory.includes("no explicit byte-size cap is visible there"));
});

test("payment proof PDF boundary is 900 KB and image payloads are resized", () => {
  assert.ok(proof.includes("f.type==='application/pdf'"));
  assert.ok(proof.includes("f.size>9e5"));
  assert.ok(proof.includes(String.raw`!/^image\//.test(f.type)`));
  assert.ok(proof.includes("shrink(d,1100,.7)"));
  assert.ok(proof.includes("s.length>45e4"));
  assert.ok(proof.includes("shrink(d,800,.6)"));
});

test("initial payment proof is validated before payment creation and attached to created payment rows", () => {
  assert.ok(initialProof.includes("await proofRead(el.files[0])"));
  assert.ok(initialProof.includes("fp(f)"));
  assert.ok(initialProof.includes("nw.forEach(p=>p.proof=pr)"));
  assert.ok(initialProof.includes("audit('fin.proof'"));
});

test("late payment proof uses the same validation and prevents replacement", () => {
  assert.ok(html.includes('id="pfLate" accept="image/*,application/pdf"'));
  assert.ok(lateProof.includes("p.proof||!need('fin.receive')"));
  assert.ok(lateProof.includes("proofRead(el.files[0])"));
  assert.ok(lateProof.includes("audit('fin.proof'"));
});

test("proof viewing currently has no explicit local read-permission check; record as unresolved", () => {
  assert.ok(viewProof.includes("S.pays.find(x=>x.id===d.id)"));
  assert.ok(viewProof.includes("const pr=p.proof"));
  const beforeRender = viewProof.slice(0, viewProof.indexOf("openModal("));
  assert.doesNotMatch(beforeRender, /\b(?:can|need)\s*\(/);
});

test("all four document and payment-proof flows are documented separately", () => {
  for (const id of ["wizFile", "wizDocFile", "pProof", "pfLate"]) assert.ok(inventory.includes("`" + id + "`"));
  assert.ok(inventory.includes("Backup restore/import"));
});
