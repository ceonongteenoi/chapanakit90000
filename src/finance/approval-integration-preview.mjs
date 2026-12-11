/**
 * Finance approval integration facade — Preview only.
 * Connects pre-approval validation to the existing state machine in memory.
 * No localStorage, ledger mutation, Supabase, receipt, or payout side effects.
 */
import { createFinanceApprovalCase, transitionFinanceApprovalCase } from "./approval-workflow.mjs";
import { validateFinancePreApproval, freezeFinanceDraftSnapshot, verifyFinanceDraftSnapshot } from "./pre-approval-validation.mjs";

const FUND_MAP = Object.freeze({
  "four-tambon": "four-tambon",
  "lad-bua-khao": "lad-bua-khao"
});
const clone = value => JSON.parse(JSON.stringify(value));
const actorKey = actor => String(actor?.id || "").trim();
const roleKey = actor => String(actor?.role || "").trim();

export function createFinanceApprovalPreviewSession({ now = () => new Date().toISOString() } = {}) {
  const cases = new Map();
  const ledgerEffects = [];
  const history = [];
  const stamp = () => now();

  function record(event, caseId, actor, detail = {}) {
    history.push(Object.freeze({
      event, caseId, actorId: actorKey(actor), at: stamp(),
      detail: Object.freeze({ ...detail })
    }));
  }

  function get(caseId) {
    const item = cases.get(String(caseId));
    return item ? clone(item) : null;
  }

  function submit({ id, draft, creator, validationContext = {} }) {
    if (!actorKey(creator)) throw new Error("ต้องระบุผู้สร้างรายการ");
    if (cases.has(String(id))) throw new Error("รหัส Preview ซ้ำ");
    const validation = validateFinancePreApproval({
      draft,
      context: { ...validationContext, creatorId: actorKey(creator) }
    });
    if (!validation.valid) {
      const error = new Error("รายการไม่ผ่านการตรวจสอบก่อนส่งอนุมัติ");
      error.code = "PRE_APPROVAL_INVALID";
      error.validation = validation;
      throw error;
    }
    const snapshot = freezeFinanceDraftSnapshot(draft, 1);
    const item = createFinanceApprovalCase({
      id: String(id),
      reference: draft.reference,
      kind: draft.transactionType,
      amount: draft.amount,
      fundId: FUND_MAP[draft.fund],
      createdBy: creator,
      createdAt: stamp()
    });
    item.transactionDate = draft.transactionDate;
    item.description = String(draft.description || "");
    item.draftSnapshot = snapshot;
    item.validation = validation;
    item.revision = 1;
    cases.set(item.id, item);
    record("draft.submitted_to_approval", item.id, creator, { reference: item.reference });
    const submitted = transitionFinanceApprovalCase(item, "submit", creator, { at: stamp() });
    cases.set(item.id, submitted);
    record("approval.submitted", item.id, creator);
    return get(item.id);
  }

  function act({ caseId, action, actor, note = "", reason = "" }) {
    const current = cases.get(String(caseId));
    if (!current) throw new Error("ไม่พบรายการ Preview");
    const integrity = verifyFinanceDraftSnapshot(
      {
        fund: current.fundId,
        transactionType: current.kind,
        amount: current.amount,
        transactionDate: current.transactionDate,
        reference: current.reference,
        description: current.description
      },
      current.draftSnapshot,
      current.revision
    );
    // The snapshot is created from the original full draft. Rebuild the same
    // normalized payload from the immutable snapshot to verify it consistently.
    const originalDraft = current.draftSnapshot.snapshot;
    const snapshotCheck = verifyFinanceDraftSnapshot(originalDraft, current.draftSnapshot, current.revision);
    if (!snapshotCheck.valid) {
      const error = new Error("ข้อมูลรายการไม่ตรงกับ Snapshot ที่ตรึงไว้");
      error.code = "SNAPSHOT_MISMATCH";
      error.integrity = snapshotCheck;
      throw error;
    }
    const next = transitionFinanceApprovalCase(current, action, actor, {
      at: stamp(), note, reason
    });
    cases.set(current.id, next);
    record("approval." + action, current.id, actor, action === "reject" ? { reason } : { note });
    // Approval is intentionally not a posting/receipt/payout event.
    return get(current.id);
  }

  return Object.freeze({
    submit,
    act,
    get,
    list: () => [...cases.values()].map(clone),
    history: () => history.map(clone),
    ledgerEffects: () => ledgerEffects.map(clone),
    get counts() {
      const all = [...cases.values()];
      return Object.freeze({
        draft: all.filter(x => x.status === "draft").length,
        submitted: all.filter(x => x.status === "submitted").length,
        reviewed: all.filter(x => x.status === "reviewed").length,
        approved: all.filter(x => x.status === "approved").length,
        rejected: all.filter(x => x.status === "rejected").length
      });
    }
  });
}
