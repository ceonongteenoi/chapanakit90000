/**
 * Finance approval policy decision register.
 *
 * This is a non-enforcing Preview contract. Unconfirmed business decisions are
 * deliberately null; do not treat this file as authorization or post transactions.
 */
export const FINANCE_APPROVAL_POLICY_VERSION = "v1-draft";

export const FINANCE_POLICY_FUNDS = Object.freeze([
  { key: "four-tambon", label: "ฌาปนกิจ 4 ตำบล" },
  { key: "lad-bua-khao", label: "กองทุนสวัสดิการลาดบัวขาว" }
]);

// Role IDs mirror the existing application's ROLES object.
export const FINANCE_ROLE_CAPABILITY_PROPOSAL = Object.freeze({
  collector: Object.freeze({ label: "เจ้าหน้าที่จัดเก็บเงิน", canCreateIncome: true, canCreateExpense: false, canReview: false, canFinalApprove: false, readOnlyAudit: false }),
  treasurer: Object.freeze({ label: "เหรัญญิก", canCreateIncome: true, canCreateExpense: true, canReview: true, canFinalApprove: false, readOnlyAudit: false }),
  executive: Object.freeze({ label: "กรรมการบริหาร", canCreateIncome: false, canCreateExpense: false, canReview: false, canFinalApprove: true, readOnlyAudit: false }),
  admin: Object.freeze({ label: "ประธาน / ผู้ดูแลระบบ", canCreateIncome: true, canCreateExpense: true, canReview: true, canFinalApprove: true, readOnlyAudit: false, requiresSeparateActor: true }),
  auditor: Object.freeze({ label: "ผู้ตรวจสอบ / กรรมการ", canCreateIncome: false, canCreateExpense: false, canReview: false, canFinalApprove: false, readOnlyAudit: true }),
  registrar: Object.freeze({ label: "เจ้าหน้าที่ทะเบียน", canCreateIncome: false, canCreateExpense: false, canReview: false, canFinalApprove: false, readOnlyAudit: false }),
  member: Object.freeze({ label: "สมาชิก", canCreateIncome: false, canCreateExpense: false, canReview: false, canFinalApprove: false, readOnlyAudit: false })
});

const pending = (key, label, fund = "both", detail = "") => Object.freeze({
  key, label, fund, status: "needs_confirmation", value: null, detail
});

export const FINANCE_APPROVAL_POLICY_DECISIONS = Object.freeze([
  pending("reviewer_roles", "ผู้ตรวจสอบขั้นที่ 1", "both", "ข้อเสนอเริ่มต้นคือเหรัญญิก แต่ต้องยืนยันผู้ปฏิบัติจริงและผู้แทน"),
  pending("final_approver_roles", "ผู้อนุมัติขั้นสุดท้าย", "both", "ข้อเสนอเริ่มต้นคือกรรมการบริหาร/ประธานที่ได้รับมอบหมาย"),
  pending("income_threshold_four_tambon", "วงเงินอนุมัติรายรับ", "four-tambon", "กำหนดจำนวนเงินและจำนวนผู้อนุมัติตามช่วงวงเงิน"),
  pending("expense_threshold_four_tambon", "วงเงินอนุมัติรายจ่าย", "four-tambon", "กำหนดจำนวนเงินและจำนวนผู้อนุมัติตามช่วงวงเงิน"),
  pending("income_threshold_lad_bua_khao", "วงเงินอนุมัติรายรับ", "lad-bua-khao", "กำหนดจำนวนเงินและจำนวนผู้อนุมัติตามช่วงวงเงิน"),
  pending("expense_threshold_lad_bua_khao", "วงเงินอนุมัติรายจ่าย", "lad-bua-khao", "กำหนดจำนวนเงินและจำนวนผู้อนุมัติตามช่วงวงเงิน"),
  pending("small_transaction_rule", "รายการวงเงินต่ำ", "both", "จะอนุญาตให้ใช้ผู้อนุมัติคนเดียวหรือไม่"),
  pending("high_value_dual_approval", "รายการวงเงินสูง", "both", "ต้องมีผู้อนุมัติขั้นสุดท้าย 2 คนหรือไม่"),
  pending("fund_specific_delegates", "ผู้มีอำนาจแทนรายกองทุน", "both", "กำหนดรายชื่อ/ตำแหน่งผู้แทนโดยไม่ใช้บัญชีร่วม"),
  pending("creator_separation", "ข้อห้ามผู้สร้างอนุมัติรายการตนเอง", "both", "ข้อเสนอ: ห้ามทุกกรณี"),
  pending("reviewer_separation", "ข้อห้ามผู้ตรวจสอบเป็นผู้อนุมัติขั้นสุดท้าย", "both", "ข้อเสนอ: ห้ามทุกกรณี"),
  pending("admin_emergency_override", "การใช้อำนาจกรณีฉุกเฉินของผู้ดูแล", "both", "ต้องระบุเหตุผล ผู้รับรอง และบันทึกตรวจสอบแยกต่างหาก"),
  pending("void_refund_amendment", "การยกเลิก คืนเงิน และแก้ไขรายการ", "both", "ต้องกำหนดผู้ร้องขอ ผู้ตรวจสอบ และผู้อนุมัติ"),
  pending("posting_and_receipt_gate", "จังหวะออกใบเสร็จและลงบัญชี", "both", "กำหนดว่าจะออกเลขชั่วคราวก่อนอนุมัติได้หรือไม่ และลงบัญชีเมื่อใด"),
  pending("payout_gate", "เงื่อนไขก่อนจ่ายเงินจริง", "both", "ข้อเสนอ: จ่ายได้เมื่ออนุมัติครบและตรวจผู้รับ/หลักฐานแล้ว"),
  pending("delegation_and_absence", "การมอบหมายเมื่อผู้มีอำนาจไม่อยู่", "both", "กำหนดผู้แทน ช่วงเวลา และขอบเขต"),
  pending("split_transaction_control", "การป้องกันแบ่งรายการเพื่อเลี่ยงวงเงิน", "both", "รวมรายการที่เกี่ยวข้องในช่วงเวลาที่กำหนดก่อนเทียบวงเงิน"),
  pending("approval_sla", "ระยะเวลาตรวจและอนุมัติ", "both", "กำหนดเวลาทำการและวิธีแจ้งเตือนรายการค้าง")
]);

export function getFinanceApprovalPolicyReadiness(decisions = FINANCE_APPROVAL_POLICY_DECISIONS) {
  const unresolved = decisions.filter(item => item.status !== "confirmed" || item.value === null || item.value === undefined || item.value === "");
  return Object.freeze({
    ready: unresolved.length === 0,
    total: decisions.length,
    confirmed: decisions.length - unresolved.length,
    unresolved: unresolved.map(item => item.key)
  });
}
