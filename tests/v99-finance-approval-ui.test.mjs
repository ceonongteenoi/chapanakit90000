import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("finance approval preview is clearly marked as non-operational",()=>{
 assert.match(html,/อนุมัติ \(Preview\)/);
 assert.match(html,/ยังไม่บังคับใช้กับรายการจริง/);
 assert.match(html,/ยังไม่เชื่อมกับการบันทึกรายรับ\/รายจ่าย/);
 assert.match(html,/การบันทึกประวัติส่วนกลาง/);
 assert.match(html,/การระงับการลงบัญชีจนอนุมัติ/);
});

test("approval inbox exposes role views, search, status filters, detail and history",()=>{
 assert.match(html,/Approval Inbox — ข้อมูลตัวอย่าง Preview เท่านั้น/);
 assert.match(html,/มุมมองตามบทบาท/);
 assert.match(html,/เหรัญญิกตรวจสอบ/);
 assert.match(html,/กรรมการอนุมัติ/);
 assert.match(html,/ประวัติการดำเนินการ/);
 assert.match(html,/approvalSearch/);
 assert.match(html,/approvalStatus/);
 assert.match(html,/approvalSelect/);
 assert.match(html,/ไม่ใช่ธุรกรรมจริง ไม่อ่านหรือเขียน Supabase/);
});
