# Member & Application Reporting Contract

## Purpose
กำหนดรายงานสรุปทะเบียนสมาชิกและใบสมัคร เพื่อให้ผู้ดูแลติดตามสถานะงานได้โดยไม่เปิดเผยข้อมูลส่วนบุคคลเกินจำเป็น และไม่ปะปนข้อมูลข้ามกองทุน

## Member reporting
- ใช้ member record ที่เป็นแหล่งข้อมูลหลักและมีสถานะชัดเจน
- นับสมาชิกด้วย stable member_id แบบไม่ซ้ำ ไม่ใช้ชื่อเป็น key
- แยกสถานะ active, pending verification, suspended, deceased/closed หรือสถานะอื่นตาม state model ที่อนุมัติจริง
- ระบุเกณฑ์วันที่อ้างอิงและวันเวลาที่สร้างรายงาน
- การเปลี่ยนสถานะสมาชิกต้องสะท้อนตามเหตุการณ์ต้นทางและ Audit ไม่คำนวณจากข้อความอิสระ
- หากสมาชิกเกี่ยวข้องหลายกองทุน ให้รายงานเป็น membership relationship แยกตาม fund_id และห้ามนับซ้ำในยอดรวมระดับบุคคลโดยไม่กำหนด metric

## Application reporting
- นับคำร้องด้วย application_id แบบไม่ซ้ำ
- แยก submitted, pending_review, returned, approved, rejected, withdrawn และสถานะตาม state machine ที่ได้รับอนุมัติ
- แสดง pending แยกจาก approved; ห้ามนับ returned หรือ rejected เป็น approved
- แสดงระยะเวลาดำเนินงานจาก timestamp ของเหตุการณ์ Server และกำหนดนิยาม SLA/วันทำการก่อนคำนวณ
- ทุกแถวต้องผูก fund_id และ tambon_id ที่ถูกต้อง รวมทั้ง audit/event reference
- กองทุนสวัสดิการยังเป็น collection-only: ห้ามสร้าง application count, submission, review หรือ approval สำหรับกองทุนนี้จนกว่าจะมีการอนุมัติเปลี่ยน business rule

## Filters and aggregation
- ใช้ filter fund/tambon กับ detail rows และ summary metrics ชุดเดียวกัน
- แยกยอดตามกองทุนและตำบล; ห้ามปะปนข้ามกองทุนโดยปริยาย
- ป้องกันการนับซ้ำจาก join ระหว่าง member, fund membership, application และ payment
- กำหนดชัดเจนว่า metric เป็น distinct people, memberships หรือ applications
- Backend เป็นผู้ตรวจ authorization scope; filter จาก Client เป็นเพียงเงื่อนไขค้นหา ไม่ใช่สิทธิ์

## Privacy and access
- ใช้รหัสภายในหรือรหัสปกปิดแทนเลขบัตรประชาชน
- ห้ามแสดงเลขบัตรประชาชนเต็ม วันเกิดเต็ม ที่อยู่ เบอร์โทร ผู้รับผลประโยชน์ หรือไฟล์เอกสารในรายงานภาพรวม
- Admin ดูภาพรวมได้ตามนโยบาย; staff จำกัดตาม fund/tambon scope; Member ดูเฉพาะข้อมูลตนเองที่จำเป็น
- การ export ต้องได้รับ permission แยกและสร้าง Audit event
- จำกัด pagination และช่วงเวลาสำหรับ query ขนาดใหญ่

## Audit and reproducibility
- เก็บ report_run_id, actor_id, filters, cutoff, timezone, generated_at, source watermark, metric definitions และ row counts
- ใช้ Server timestamps และ snapshot/watermark เพื่อสร้างรายงานย้อนหลังได้
- หากข้อมูลต้นทางเปลี่ยนระหว่างคำนวณ ต้องใช้ consistent snapshot หรือแจ้งว่า report stale
- ห้ามแก้ไขข้อมูลต้นทางจากหน้า report

## Sandbox status
หน้าจอใน rebuild/app/index.html ใช้ synthetic fixtures ใน Browser memory เท่านั้น ไม่มีการเชื่อม Supabase ไม่มีข้อมูลสมาชิกจริง และไม่มี authorization ฝั่ง Server

## Acceptance gate
1. member count ใช้ distinct member_id
2. application count ใช้ distinct application_id
3. filter ทุกมิติใช้กับ summary และ detail พร้อมกัน
4. สถานะ pending/returned/rejected ไม่ถูกนับเป็น approved
5. แยก fund/tambon และป้องกัน join fan-out
6. กองทุนสวัสดิการไม่มี application workflow ขณะเป็น collection-only
7. Backend ปฏิเสธการอ่านนอก scope
8. รายงานไม่แสดง PII เกินจำเป็น
9. export มี permission และ audit แยก
10. สร้างซ้ำได้จาก cutoff/source watermark
11. ไม่มีการแก้ไขข้อมูลต้นทางจากหน้า report
12. Production ต้องผ่านการตรวจสอบและอนุมัติแยกต่างหาก
