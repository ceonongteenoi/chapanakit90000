'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ReceiptPrint = require('../public/js/v70-receipt-print');

test('converts Thai baht amounts into correct Thai text', () => {
  assert.equal(ReceiptPrint.bahtText(0), 'ศูนย์บาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(1), 'หนึ่งบาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(11), 'สิบเอ็ดบาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(21), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(101), 'หนึ่งร้อยเอ็ดบาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(894), 'แปดร้อยเก้าสิบสี่บาทถ้วน');
  assert.equal(ReceiptPrint.bahtText(648.5), 'หกร้อยสี่สิบแปดบาทห้าสิบสตางค์');
  assert.equal(ReceiptPrint.bahtText(1000001), 'หนึ่งล้านหนึ่งบาทถ้วน');
});

test('formats Thai date and monetary values', () => {
  assert.match(ReceiptPrint.formatThaiDate('2026-12-02'), /ธันวาคม/);
  assert.equal(ReceiptPrint.formatMoney(894), '894.00');
});

test('renders the selected blue-gold multi-fund receipt structure', () => {
  const html = ReceiptPrint.render({
    receipt_no: 'RC-20261202-00017',
    received_at: '2026-12-02T09:00:00+07:00',
    payer_name: 'นายทดสอบ',
    member_code: 'TEST-001',
    received_by_name: 'ผู้รับเงินทดสอบ',
    is_copy: true,
    organization: {
      name: 'กลุ่มฌาปนกิจสงเคราะห์ 4 ตำบล',
      subdistricts: ['ต.บ้านโป่ง', 'ต.คุ้งพยอม', 'ต.หนองกบ', 'ต.ลาดบัวขาว'],
      address: 'อ.บ้านโป่ง จ.ราชบุรี',
    },
    items: [
      { member_id: 'm1', fund_id: 'f1', fund_name: 'กองทุนฌาปนกิจ 4 ตำบล', amount: 648, quantity: 1 },
      { member_id: 'm1', fund_id: 'f2', fund_name: 'กองทุนสวัสดิการชุมชน', amount: 50, quantity: 1 },
      { member_id: 'm1', fund_id: 'f3', fund_name: 'กองทุนช่วยเหลือสมาชิก', amount: 196, quantity: 1 },
    ],
  });
  assert.match(html, /ใบเสร็จรับเงิน/);
  assert.match(html, /แบบรวมหลายกองทุน/);
  assert.match(html, /894\.00/);
  assert.match(html, /แปดร้อยเก้าสิบสี่บาทถ้วน/);
  assert.match(html, /สำเนา/);
  assert.match(html, /@page\{size:A4 portrait/);
  assert.match(html, /#07458f/);
  assert.ok(html.includes('data:image/jpeg;base64,'));
});

test('escapes receipt text and rejects empty or invalid receipts', () => {
  const html = ReceiptPrint.render({
    receipt_no: '<script>alert(1)</script>',
    payer_name: '<img src=x onerror=alert(1)>',
    items: [{ amount: 1, description: 'ค่าบำรุง' }],
  });
  assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
  assert.match(html, /&lt;script&gt;/);
  assert.throws(() => ReceiptPrint.render({ items: [] }), /at least one item/i);
  assert.throws(() => ReceiptPrint.bahtText(-1), /Invalid receipt amount/);
});

test('renders a separate multi-member table with member names and codes', () => {
  const html = ReceiptPrint.render({
    receipt_no: 'RC-MULTI',
    payer_name: 'สมาชิกหลายราย',
    items: [
      { member_id: 'm1', member_name: 'นายสมชาย', member_code: '00125', fund_id: 'f1', fund_name: 'กองทุน A', amount: 648 },
      { member_id: 'm2', member_name: 'นางสาวสมหญิง', member_code: '00126', fund_id: 'f2', fund_name: 'กองทุน B', amount: 50 },
    ],
  });
  assert.match(html, /แบบรวมหลายสมาชิกและหลายกองทุน/);
  assert.match(html, /นายสมชาย/);
  assert.match(html, /นางสาวสมหญิง/);
  assert.match(html, /00126/);
  assert.match(html, /กองทุนที่สังกัด/);
});
