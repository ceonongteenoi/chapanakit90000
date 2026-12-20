# Financial Reporting & Transparency Contract

## Purpose
กำหนดหลักการรายงานรายรับ รายจ่าย ยอดสุทธิ และรายการรอตรวจสอบ โดยไม่ปะปนข้อมูลระหว่างกองทุนหรือตำบล และไม่แสดงยอดที่ยังไม่ผ่านการยืนยันเป็นยอดเงินจริง

## Source of truth
- รายงาน Production ต้องอ่านจาก ledger/transactions ที่เป็นแหล่งข้อมูลทางการเท่านั้น ไม่ใช้ค่ารวมที่ Client ส่งมา
- ทุกแถวต้องมี fund_id, tambon_id (เมื่อเกี่ยวข้อง), transaction_id, transaction_type, amount, currency, effective_at, recorded_at, verification_status และ audit reference
- ห้ามใช้ข้อมูลสังเคราะห์หรือ fixture ในรายงาน Production
- ต้องกำหนด timezone และช่วงเวลารายงานอย่างชัดเจน โดยช่วงวันเป็นขอบเขตแบบ inclusive/exclusive ที่สอดคล้องกัน

## Classification and arithmetic
- แยก income และ expense ตามชนิดธุรกรรมที่อนุมัติไว้ ไม่อนุมานจากข้อความหรือเครื่องหมายบวก/ลบของ Client
- ยอดยืนยันแล้ว = ผลรวมรายการที่ผ่าน verification และไม่ถูกกลับรายการ ณ cutoff
- ยอดรอตรวจสอบแสดงแยกต่างหาก และห้ามรวมใน confirmed net balance
- confirmed net balance = confirmed income - confirmed expense
- รายการ reversed/voided ต้องไม่นับซ้ำ แต่ต้องคงร่องรอยและเชื่อมรายการต้นฉบับ
- แสดงยอดย่อยตาม fund และ tambon; ห้ามรวมข้ามกองทุนโดยไม่มีตัวเลือกและคำเตือนที่ชัดเจน
- กองทุนสวัสดิการรายงานเฉพาะธุรกรรมเก็บเงิน/การเงินตามขอบเขตปัจจุบัน ห้ามสร้างหมวดสมัครหรืออนุมัติสมาชิก

## Reconciliation and exception handling
- รายงานต้องแสดงจำนวนและมูลค่ารายการ pending, mismatch, missing reference และ reversed แยกกัน
- ห้ามแก้ยอดอัตโนมัติจากผลต่าง และห้ามลบรายการเพื่อทำให้ยอดตรง
- การแก้ไขต้องใช้ compensating/reversal transaction พร้อมเหตุผล ผู้กระทำ เวลา และหลักฐาน
- ยอดรวมส่วนหัวต้อง reconcile กับรายการย่อยภายใต้ filter เดียวกัน; หากไม่ตรงให้แสดง error และห้ามยืนยันรายงาน

## Authorization and privacy
- Backend ต้องคำนวณ scope จาก session/role ที่เชื่อถือได้ ไม่เชื่อ fund/tambon filters จาก Client เป็นหลักฐานสิทธิ์
- Admin เห็นภาพรวมตามนโยบายที่ได้รับอนุมัติ; บทบาทอื่นเห็นเฉพาะ fund/tambon scope ที่มอบหมาย
- Member เห็นเฉพาะข้อมูลของตนเองที่จำเป็น
- จำกัดข้อมูลส่วนบุคคลในรายงานและ export; ใช้รหัสอ้างอิงแทนเลขบัตรประชาชน/ข้อมูลอ่อนไหว
- การ export ต้องตรวจสิทธิ์แยก บันทึกเหตุผล/ผู้ใช้/ช่วงเวลา/filters และใช้ไฟล์ที่หมดอายุได้

## Audit and reproducibility
- เก็บ report_run_id, actor_id, filters, cutoff, timezone, generated_at, source watermark/version, row count, totals และ checksum
- บันทึกการดู/ส่งออกตามความเสี่ยงและนโยบาย
- ต้องสามารถสร้างรายงานซ้ำจาก source snapshot หรือ watermark เดิมได้
- ห้ามแก้หรือลบ Audit events ด้วยสิทธิ์ผู้ใช้งานทั่วไป

## Sandbox status
หน้ารายงานใน rebuild/app/index.html ใช้ fixture สังเคราะห์ใน Browser เท่านั้น ไม่มีการเชื่อม Supabase, ledger จริง, export หรือการยืนยันสิทธิ์ฝั่ง Server ตัวเลขมีไว้ทดสอบการคำนวณและการกรองเท่านั้น

## Acceptance gate
1. ทดสอบ arithmetic ของรายรับ/รายจ่าย/ยอดสุทธิทุก filter combination
2. ยืนยัน pending ไม่รวมใน confirmed net
3. ยืนยันการแยกกองทุนและตำบล
4. ทดสอบ reversed/voided ไม่ถูกนับซ้ำ
5. ทดสอบ reconciliation ระหว่าง totals และ detail rows
6. ทดสอบ RLS/authorization ฝั่ง Server ด้วยผู้ใช้และ scope ต่างกัน
7. ทดสอบ privacy ของรายงานและ export
8. ทดสอบ report reproducibility และ audit trace
9. ทดสอบ welfare collection-only
10. ห้ามยกระดับไป Production จนกว่าจะผ่านการตรวจสอบและได้รับอนุมัติแยกต่างหาก
