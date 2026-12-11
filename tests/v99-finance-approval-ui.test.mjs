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
