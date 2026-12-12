import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const match = html.match(/function buildFinanceApprovalInbox\(cases,options=\{\}\)\{[\s\S]*?\n\}/);
assert.ok(match, "approval inbox projection helper must exist");
const buildFinanceApprovalInbox = vm.runInNewContext(match[0] + "\nbuildFinanceApprovalInbox");
const cases = [
  { id:"a", reference:"RC-1", description:"ค่าบำรุง", fundName:"กองทุน A", kind:"income", status:"submitted", creator:"staff-1", reviewedBy:null },
  { id:"b", reference:"EX-2", description:"วัสดุสำนักงาน", fundName:"กองทุน B", kind:"expense", status:"reviewed", creator:"staff-2", reviewedBy:"treasurer-1" },
  { id:"c", reference:"RC-3", description:"สมทบ", fundName:"กองทุน A", kind:"income", status:"approved", creator:"staff-3", reviewedBy:"treasurer-2" },
  { id:"d", reference:"EX-4", description:"ค่าจัดส่ง", fundName:"กองทุน B", kind:"expense", status:"rejected", creator:"staff-4", reviewedBy:null }
];

test("treasurer inbox flags only submitted items for review", () => {
  const result = buildFinanceApprovalInbox(cases, { role:"treasurer", actorId:"treasurer-1" });
  assert.equal(result.items.length, 4);
  assert.equal(result.items.find(x=>x.id==="a").canReview, true);
  assert.equal(result.items.find(x=>x.id==="b").canReview, false);
  assert.equal(result.items.find(x=>x.id==="b").canApprove, false);
});

test("executive can approve reviewed items only when not creator or reviewer", () => {
  const result = buildFinanceApprovalInbox(cases, { role:"executive", actorId:"executive-1" });
  assert.equal(result.items.find(x=>x.id==="b").canApprove, true);
  const sameReviewer = buildFinanceApprovalInbox(cases, { role:"executive", actorId:"treasurer-1" });
  assert.equal(sameReviewer.items.find(x=>x.id==="b").canApprove, false);
  const creator = buildFinanceApprovalInbox(cases, { role:"executive", actorId:"staff-2" });
  assert.equal(creator.items.find(x=>x.id==="b").canApprove, false);
});

test("creator view is scoped to that creator and has no review or approval authority", () => {
  const result = buildFinanceApprovalInbox(cases, { role:"creator", actorId:"staff-2" });
  assert.deepEqual(Array.from(result.items, x=>x.id), ["b"]);
  assert.equal(result.items[0].canReview, false);
  assert.equal(result.items[0].canApprove, false);
});

test("status and text filters apply without changing source cases or global counts", () => {
  const before = JSON.stringify(cases);
  const result = buildFinanceApprovalInbox(cases, { role:"admin", status:"reviewed", query:"วัสดุ" });
  assert.deepEqual(Array.from(result.items, x=>x.id), ["b"]);
  assert.equal(JSON.stringify(result.counts), JSON.stringify({ submitted:1, reviewed:1, approved:1, rejected:1 }));
  assert.equal(JSON.stringify(cases), before);
});

test("unknown roles receive no items", () => {
  assert.equal(buildFinanceApprovalInbox(cases, { role:"unknown" }).items.length, 0);
});
