/**
 * Finance approval workflow contract (Preview only).
 * Pure state transitions; intentionally not wired to payment/expense writes or Supabase.
 */
export const FINANCE_APPROVAL_STATES = Object.freeze({
  draft: "ฉบับร่าง",
  submitted: "รอตรวจสอบ",
  reviewed: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ปฏิเสธ"
});

const actorKey = actor => String(actor?.id || actor?.username || "").trim();
const role = actor => String(actor?.role || "").trim();

export function createFinanceApprovalCase({ id, reference, kind, amount, fundId, createdBy, createdAt }) {
  if (!String(id || "").trim() || !String(reference || "").trim()) throw new Error("ต้องมีรหัสและเลขที่อ้างอิง");
  if (!["income", "expense"].includes(kind)) throw new Error("ประเภทรายการไม่ถูกต้อง");
  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0) throw new Error("จำนวนเงินต้องมากกว่า 0");
  if (!String(fundId || "").trim()) throw new Error("ต้องระบุกองทุน");
  if (!actorKey(createdBy)) throw new Error("ต้องระบุผู้สร้างรายการ");
  return {
    id: String(id), reference: String(reference), kind, amount: Number(amount),
    fundId: String(fundId), status: "draft", createdBy: actorKey(createdBy),
    createdAt: createdAt || new Date().toISOString(), submittedAt: null,
    reviewedBy: null, reviewedAt: null, reviewNote: "",
    approvedBy: null, approvedAt: null, rejectedBy: null, rejectedAt: null,
    rejectionReason: "", history: [{ status: "draft", actor: actorKey(createdBy), at: createdAt || new Date().toISOString() }]
  };
}

function append(c, status, actor, at, note = "") {
  return { ...c, status, history: [...c.history, { status, actor: actorKey(actor), at, note }] };
}

export function transitionFinanceApprovalCase(current, action, actor, options = {}) {
  if (!current || !actorKey(actor)) throw new Error("ไม่พบรายการหรือผู้ดำเนินการ");
  const who = actorKey(actor), r = role(actor), at = options.at || new Date().toISOString();
  if (action === "submit") {
    if (current.status !== "draft") throw new Error("ส่งตรวจสอบได้เฉพาะฉบับร่าง");
    if (who !== current.createdBy) throw new Error("เฉพาะผู้สร้างรายการเท่านั้นที่ส่งตรวจสอบได้");
    return append({ ...current, submittedAt: at }, "submitted", actor, at);
  }
  if (["review", "approve", "reject"].includes(action) && who === current.createdBy) throw new Error("ผู้สร้างรายการห้ามตรวจสอบหรืออนุมัติรายการของตนเอง");
  if (action === "review") {
    if (current.status !== "submitted") throw new Error("ตรวจสอบได้เฉพาะรายการที่ส่งตรวจสอบแล้ว");
    if (!["treasurer", "admin"].includes(r)) throw new Error("ต้องเป็นเหรัญญิกหรือผู้ดูแลระบบจึงตรวจสอบได้");
    return append({ ...current, reviewedBy: who, reviewedAt: at, reviewNote: String(options.note || "").trim() }, "reviewed", actor, at, String(options.note || "").trim());
  }
  if (action === "approve") {
    if (current.status !== "reviewed") throw new Error("อนุมัติได้เฉพาะรายการที่ผ่านการตรวจสอบแล้ว");
    if (who === current.reviewedBy) throw new Error("ผู้ตรวจสอบห้ามเป็นผู้อนุมัติรายการเดียวกัน");
    if (!["executive", "admin"].includes(r)) throw new Error("ต้องเป็นกรรมการบริหารหรือผู้ดูแลระบบจึงอนุมัติได้");
    return append({ ...current, approvedBy: who, approvedAt: at }, "approved", actor, at);
  }
  if (action === "reject") {
    if (!["submitted", "reviewed"].includes(current.status)) throw new Error("ปฏิเสธได้เฉพาะรายการที่อยู่ระหว่างตรวจสอบหรือรออนุมัติ");
    if (!["treasurer", "executive", "admin"].includes(r)) throw new Error("ไม่มีสิทธิ์ปฏิเสธรายการ");
    const reason = String(options.reason || "").trim();
    if (reason.length < 4) throw new Error("กรุณาระบุเหตุผลอย่างน้อย 4 ตัวอักษร");
    return append({ ...current, rejectedBy: who, rejectedAt: at, rejectionReason: reason }, "rejected", actor, at, reason);
  }
  throw new Error("ไม่รู้จักขั้นตอนการอนุมัติ");
}
