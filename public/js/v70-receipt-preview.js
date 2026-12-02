'use strict';

const sampleReceipt = Object.freeze({
  receipt_no: 'RC-000456',
  received_at: '2026-11-30T09:30:00+07:00',
  payer_name: 'นายสมชาย ใจดี',
  member_code: '00125',
  received_by_name: 'นายสมชาย ผู้รับเงิน',
  paid_by_name: 'นางสาวจันทร์เพ็ญ แสงดี',
  payment_method: 'cash',
  status: 'issued',
  organization: {
    name: 'กลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล',
    subdistricts: ['ต.บ้านโป่ง', 'ต.คุ้งพยอม', 'ต.หนองกบ', 'ต.ลาดบัวขาว'],
    address: 'อ.บ้านโป่ง จ.ราชบุรี',
  },
  items: [
    { member_id: 'demo-member-001', member_name: 'นายสมชาย ใจดี', member_code: '00125', fund_id: 'demo-fund-001', fund_name: 'กองทุนฌาปนกิจ 4 ตำบล', description: 'ค่าบำรุงรายปี', quantity: 1, quantity_label: '1 ส่วน', unit_price: 648, amount: 648 },
    { member_id: 'demo-member-001', member_name: 'นายสมชาย ใจดี', member_code: '00125', fund_id: 'demo-fund-002', fund_name: 'กองทุนสวัสดิการชุมชน', description: 'ค่าสวัสดิการ', quantity: 1, quantity_label: '1 ส่วน', unit_price: 50, amount: 50 },
    { member_id: 'demo-member-001', member_name: 'นายสมชาย ใจดี', member_code: '00125', fund_id: 'demo-fund-003', fund_name: 'กองทุนช่วยเหลือสมาชิก', description: 'เงินสงเคราะห์', quantity: 1, quantity_label: '1 ส่วน', unit_price: 196, amount: 196 },
  ],
});

function mountPreview(doc) {
  const root = doc || document;
  const frame = root.getElementById('receiptPreview');
  const printButton = root.getElementById('printReceiptPreview');
  if (!frame || !printButton || !root.defaultView?.V70ReceiptPrint) return;
  frame.srcdoc = root.defaultView.V70ReceiptPrint.render(sampleReceipt);
  printButton.addEventListener('click', () => root.defaultView.V70ReceiptPrint.print(sampleReceipt));
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => mountPreview(document), { once: true });
  else mountPreview(document);
}

const previewApi = Object.freeze({ sampleReceipt, mountPreview });
if (typeof module !== 'undefined' && module.exports) module.exports = previewApi;
if (typeof window !== 'undefined') window.V70ReceiptPreview = previewApi;
