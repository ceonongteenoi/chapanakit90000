import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const ordered = (source, labels, message) => {
  let cursor = -1;
  for (const label of labels) {
    const at = source.indexOf(label, cursor + 1);
    assert.notEqual(at, -1, message + ': missing "' + label + '"');
    assert.ok(at > cursor, message + ': order changed at "' + label + '"');
    cursor = at;
  }
};

// Lock the distinct Lad Bua Khao application form heading, key fields and bylaw clauses.
const lbTitle = 'ใบสมัครสมาชิกกองทุนสวัสดิการตำบลลาดบัวขาว ฉบับที่ 2/2569 (รอบพิเศษ)';
assert.ok(html.includes(lbTitle), 'ต้องคงชื่อและฉบับใบสมัครลาดบัวขาว');
const lbStart = html.indexOf("const front='<div class=\"ap o lbk\"");
const lbEnd = html.indexOf('const BL=[[', lbStart);
assert.ok(lbStart >= 0 && lbEnd > lbStart, 'ต้องพบแม่แบบใบสมัครลาดบัวขาว');
const lbFront = html.slice(lbStart, lbEnd);
ordered(lbFront, [
  'วันที่ ', 'ข้าพเจ้า ', 'เลขบัตรประชาชน ', 'เกิดวันที่ ',
  'บ้านเลขที่ ', 'จังหวัด ', 'เบอร์โทร. '
], 'ลำดับช่องข้อมูลใบสมัครลาดบัวขาว');
const lbClauses = html.slice(lbEnd, html.indexOf('];', lbEnd) + 2);
ordered(lbClauses, [
  '1.1 เงินค่าสมัครแรกเข้าคนละ 200 บาท',
  '1.2 กองทุนสวัสดิการตำบลลาดบัวขาว',
  '1.3 กองทุนสวัสดิการฯ จะเริ่มคุ้มครอง',
  '1.4 เอกสารประกอบในการสมัคร',
  '1.5 กองทุนสวัสดิการฯ ไม่รับสมัครสมาชิกบัตรประชาชนหมดอายุ',
  '1.6 กองทุนสวัสดิการฯ ไม่รับสมัครสมาชิกฯที่มีปัญหาสุขภาพ',
  '1.7 กองทุนสวัสดิการฯ ไม่รับสมัครสมาชิกซ้ำซ้อน'
], 'ข้อกำหนดใบสมัครลาดบัวขาว');

// Lock the four-tambon paper form independently: heading, field sequence and acknowledgements.
const fourStart = html.indexOf('function paperFront(d){');
const fourEnd = html.indexOf('function bkTxt(c)', fourStart);
assert.ok(fourStart >= 0 && fourEnd > fourStart, 'ต้องพบแม่แบบใบสมัครฌาปนกิจ 4 ตำบล');
const fourFront = html.slice(fourStart, fourEnd);
ordered(fourFront, [
  'ใบสมัครฉบับที่ ${EDITION} ( กรณีพิเศษ )',
  'ฌาปนกิจ 90,000 บาท 4 ตำบล',
  'รับสมัครสมาชิกอายุ 15-60 ปี',
  'วันที่ ${d.blankForm?',
  'ข้าพเจ้า ${ff(d.name?',
  'เกิดวันที่ ${ff(d.bd',
  'ที่อยู่เลขที่ ${ff(d.addr.no',
  'ตำบล/แขวง ${ff(d.addr.tambon',
  'สมัครคู่ 1 ${ff(d.couple[0].name',
  'คุณสมบัติผู้สมัคร',
  'สมัครซ้ำซ้อนกลุ่มฌาปนกิจฯไม่คุ้มครอง',
  'ผู้รับเงิน',
  'ก่อนลงลายมือชื่อ',
  'ลงชื่อ ${sf("applicant")}'
], 'ลำดับหัวข้อและช่องข้อมูลใบสมัคร 4 ตำบล');
assert.ok(html.includes('const WARN2="สมาชิกฯ สมัครซ้ำซ้อนกลุ่มฌาปนกิจฯ ไม่คุ้มครองและไม่คืนเงินให้ในทุกกรณี"'),
  'ต้องคงข้อความเตือนการสมัครซ้ำซ้อนของกองทุนหลัก');
assert.ok(html.includes('const ACK="ก่อนลงลายมือชื่อ ข้าพเจ้าได้อ่านใบสมัครทั้งด้านหน้าและด้านหลังเป็นที่เข้าใจโดยละเอียดตลอดทุกข้อความแล้ว"'),
  'ต้องคงข้อความรับทราบใบสมัครทั้งสองด้าน');

console.log('V100 form-lock regression: PASS');
console.log('Coverage: separate form titles, key field order, Lad Bua Khao clauses 1.1–1.7, four-tambon acknowledgement and duplicate-membership wording.');
console.log('Scope: static source regression only; does not replace browser, workflow or business acceptance testing.');
