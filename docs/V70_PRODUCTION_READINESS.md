# v70 Production Readiness Gate

สถานะเอกสาร: ใช้เตรียมการตรวจสอบก่อนปล่อย v70 เท่านั้น

## ขอบเขตของ branch นี้

- แตก branch จาก `main` เพื่อแยกงานเตรียมปล่อยออกจาก Preview
- ไม่มีการแก้ไข `index.html` หรือโค้ดที่ให้บริการผู้ใช้
- ไม่มีการเพิ่ม API, environment variables, หรือ database migrations
- ไม่มีการเขียน/ลบ/ย้ายข้อมูลใน Supabase Production
- ห้ามนำ migration ที่ระบุว่า Neon Development only ไปใช้กับ Production

## สิ่งที่ตรวจพบใน Preview ปัจจุบัน

- Preview README ระบุชัดว่าเป็น preview-only backend foundation และยังไม่ใช่ production release
- Receipt issue/reprint/void API ยังไม่เชื่อมกับ payment-entry UI
- Role-by-tambon checks, migration parity และ end-to-end staging acceptance ยังไม่ครบ
- ต้องตรวจภาพใบเสร็จจริงเทียบต้นฉบับและเชื่อม asset ตราสัญลักษณ์ก่อนอนุมัติ
- Preview migrations ต้องอยู่ใน Neon Development เท่านั้น

## Release gates (ต้องผ่านทั้งหมด)

- [ ] เปรียบเทียบ `main` กับ Preview แบบรายไฟล์ และคัดเฉพาะ change ที่มีเหตุผลรองรับ
- [ ] ตรวจสอบทุก API route ว่าไม่สามารถชี้ไป Production DB และ fail closed เมื่อ environment ไม่ตรง
- [ ] ตรวจ RLS, role, tambon scope และ authorization ฝั่ง server
- [ ] ทดสอบ login, member CRUD, payment CRUD, receipt issue/reprint/void และ audit ด้วยข้อมูลสังเคราะห์
- [ ] ทดสอบการป้องกันรายการซ้ำและการทำงานซ้ำเมื่อ network retry
- [ ] ตรวจสอบ backup/restore และแผน rollback ก่อน release
- [ ] ตรวจใบเสร็จ A4 บนมือถือและ desktop เทียบตัวอย่างที่อนุมัติ
- [ ] ทดสอบ regression ของฟังก์ชันเดิมบน staging
- [ ] ขออนุมัติผลทดสอบและแผน release ก่อนแตะ Production

## Data protection requirements

- ห้ามล้างฐานข้อมูลหรือสร้าง schema ทับ Production เพื่อแก้ปัญหา release
- ห้าม import workbook สมาชิกเข้า Production โดยอัตโนมัติ
- ต้องทำ reconciliation รายชื่อสมาชิกก่อน โดยไม่ใช้ชื่อหรือเลขแถวเป็นกุญแจ merge เพียงอย่างเดียว
- ต้องรักษา payment IDs, foreign keys, audit events, profiles, funds และ tambons
- ห้ามบันทึกหรือแสดงเลขบัตรประชาชนเต็มใน log, report หรือ error message

## Exit criteria

เมื่อ release gates ผ่าน ให้สร้าง PR แยกที่มีเฉพาะโค้ด production-ready พร้อมผล test และ rollback plan จากนั้นค่อยพิจารณา merge/deploy แยกจาก Preview branch นี้
