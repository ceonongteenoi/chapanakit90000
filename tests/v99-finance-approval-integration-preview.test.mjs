import test from "node:test";
import assert from "node:assert/strict";
import { createFinanceApprovalPreviewSession } from "../src/finance/approval-integration-preview.mjs";

const baseDraft = () => ({
  fund: "four-tambon",
  transactionType: "expense",
  amount: 1200,
  transactionDate: "2026-12-11",
  reference: "EXP-PREVIEW-001",
  description: "ค่าจัดซื้อวัสดุสำนักงาน",
  payee: "ร้านค้าตัวอย่าง",
  evidence: [{ kind: "receipt", reference: "DOC-PREVIEW-001" }]
});
const creator = { id: "creator-01", role: "collector" };
const treasurer = { id: "treasurer-01", role: "treasurer" };
const executive = { id: "executive-01", role: "executive" };
const session = () => {
  let tick = 0;
  return createFinanceApprovalPreviewSession({ now: () => `2026-12-11T10:00:0${tick++}.000Z` });
};

test("integrates validation, submission, review and final approval in memory", () => {
  const s = session();
  const submitted = s.submit({ id: "CASE-001", draft: baseDraft(), creator });
  assert.equal(submitted.status, "submitted");
  assert.equal(s.counts.submitted, 1);
  const reviewed = s.act({ caseId: "CASE-001", action: "review", actor: treasurer, note: "เอกสารครบถ้วน" });
  assert.equal(reviewed.status, "reviewed");
  const approved = s.act({ caseId: "CASE-001", action: "approve", actor: executive });
  assert.equal(approved.status, "approved");
  assert.deepEqual(approved.history.map(x => x.status), ["draft", "submitted", "reviewed", "approved"]);
  assert.equal(s.ledgerEffects().length, 0);
});

test("blocks submission when pre-approval validation fails and creates no case", () => {
  const s = session();
  assert.throws(
    () => s.submit({ id: "CASE-BAD", draft: { ...baseDraft(), amount: -10 }, creator }),
    error => error.code === "PRE_APPROVAL_INVALID" && error.validation.errors.length > 0
  );
  assert.equal(s.list().length, 0);
  assert.equal(s.history().length, 0);
});

test("enforces separation of duties through the existing workflow state machine", () => {
  const s = session();
  s.submit({ id: "CASE-002", draft: baseDraft(), creator });
  assert.throws(() => s.act({ caseId: "CASE-002", action: "review", actor: creator }), /ผู้สร้างรายการห้าม/);
  s.act({ caseId: "CASE-002", action: "review", actor: treasurer });
  assert.throws(() => s.act({ caseId: "CASE-002", action: "approve", actor: treasurer }), /ผู้ตรวจสอบห้าม/);
});

test("records rejection reason and keeps rejected case out of ledger effects", () => {
  const s = session();
  s.submit({ id: "CASE-003", draft: baseDraft(), creator });
  const rejected = s.act({ caseId: "CASE-003", action: "reject", actor: treasurer, reason: "เอกสารยังไม่ครบ" });
  assert.equal(rejected.status, "rejected");
  assert.equal(rejected.rejectionReason, "เอกสารยังไม่ครบ");
  assert.equal(s.ledgerEffects().length, 0);
});

test("does not post to ledger, issue receipts or execute payouts after approval", () => {
  const s = session();
  s.submit({ id: "CASE-004", draft: baseDraft(), creator });
  s.act({ caseId: "CASE-004", action: "review", actor: treasurer });
  s.act({ caseId: "CASE-004", action: "approve", actor: executive });
  assert.equal(s.ledgerEffects().length, 0);
  assert.equal(s.history().some(x => /posted|receipt|payout/i.test(x.event)), false);
});

test("rejects duplicate preview case IDs and unknown case actions", () => {
  const s = session();
  s.submit({ id: "CASE-005", draft: baseDraft(), creator });
  assert.throws(() => s.submit({ id: "CASE-005", draft: baseDraft(), creator }), /รหัส Preview ซ้ำ/);
  assert.throws(() => s.act({ caseId: "missing", action: "review", actor: treasurer }), /ไม่พบรายการ/);
});
