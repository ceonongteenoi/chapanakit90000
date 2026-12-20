# Sandbox Test Cases — Rebuild V1

สถานะ: กรณีทดสอบเชิงหน้าจอและกติกาธุรกิจเบื้องต้น  
ขอบเขต: ใช้ข้อมูลสังเคราะห์เท่านั้น ไม่เชื่อมต่อ Production และไม่บันทึกข้อมูลจริง

## 1. ทะเบียนสมาชิก

| ID | ข้อมูลทดสอบ | ผลที่คาดหวัง |
|---|---|---|
| MEM-01 | รหัสว่าง | แจ้งให้กรอกรหัสก่อนตรวจสอบ |
| MEM-02 | DEMO-M001 | แจ้งพบรหัสซ้ำและหยุดการดำเนินการ |
| MEM-03 | DEMO-M004 | แจ้งว่าไม่พบรหัสซ้ำในชุดข้อมูลตัวอย่าง |
| MEM-04 | DEMO-M002 | แจ้งพบรหัสซ้ำและหยุดการดำเนินการ |

หมายเหตุ: การตรวจซ้ำในหน้าจอนี้อ้างอิงเฉพาะรายการตัวอย่างที่เขียนกำหนดไว้ ไม่ใช่การตรวจฐานข้อมูลจริง

## 2. ใบสมัครและคำร้อง

| ID | ข้อมูลทดสอบ | ผลที่คาดหวัง |
|---|---|---|
| APP-01 | ไม่ระบุรหัสผู้สมัคร | แจ้งข้อมูลไม่ครบ |
| APP-02 | DEMO-M001 + ฌาปนกิจ 4 ตำบล | บล็อกเนื่องจากมีคำร้องเดิมในกองทุนเดียวกัน |
| APP-03 | DEMO-M002 + ฌาปนกิจ 4 ตำบล | แสดงคำเตือนกรณีพบความเกี่ยวข้องกับอีกกองทุน ไม่บล็อกอัตโนมัติ |
| APP-04 | เลือกกองทุนสวัสดิการลาดบัวขาว | ไม่อนุญาตสร้างใบสมัคร เพราะสถานะปัจจุบันเป็นกองทุนเก็บเงินเท่านั้น |
| APP-05 | DEMO-M004 + ฌาปนกิจ 4 ตำบล | แจ้งไม่พบรายการซ้ำในชุดข้อมูลตัวอย่าง และให้ตรวจเงื่อนไข/เอกสารต่อ |

## 3. การรับชำระ

| ID | ข้อมูลทดสอบ | ผลที่คาดหวัง |
|---|---|---|
| PAY-01 | รหัสสมาชิกว่าง | แจ้งข้อมูลไม่ครบ |
| PAY-02 | จำนวนเงินเป็น 0 | ไม่ผ่าน |
| PAY-03 | จำนวนเงินติดลบ | ไม่ผ่าน |
| PAY-04 | จำนวนเงินเป็นข้อความ | ไม่ผ่าน |
| PAY-05 | จำนวนเงิน 500 | ผ่านการตรวจรูปแบบเท่านั้น ไม่สร้างธุรกรรมหรือใบเสร็จ |

## 4. ข้อจำกัดที่ต้องคงไว้

- ทุกกรณีเป็นการจำลองในเบราว์เซอร์ ไม่มีการ persist ข้อมูล
- รหัส DEMO ไม่ใช่รหัสสมาชิกจริงและห้ามนำข้อมูลจริงมาใส่ในชุดทดสอบ
- การตรวจรายการซ้ำจริงต้องทำฝั่ง server/database ภายใต้ transaction และ unique constraints ที่เหมาะสม ไม่พึ่งการตรวจจากหน้าจอ
- การเตือนข้ามกองทุนต้องไม่เปิดเผยข้อมูลส่วนบุคคลเกินสิทธิ์ของผู้ใช้งาน
- กองทุนสวัสดิการยังเป็น collection-only จนกว่าจะมีการอนุมัติกติกาการสมัครใหม่อย่างชัดเจน
- การรับชำระจริงต้องมีการตรวจสิทธิ์ การป้องกันบันทึกซ้ำ การออกเลขอ้างอิง และ audit log
- ยังไม่มีการเชื่อมต่อ Supabase, Auth, Storage, LINE หรือระบบใบเสร็จ

## 5. เกณฑ์ก่อนยกระดับจาก Sandbox

1. ยืนยันรายการช่องข้อมูลของใบสมัครจากเอกสารต้นฉบับ
2. ยืนยันขอบเขตสมาชิกและกองทุนแต่ละประเภท
3. ออกแบบ permission matrix และการอนุมัติธุรกรรม
4. จัดเตรียม Supabase project แยกสำหรับพัฒนา/ทดสอบ
5. ทดสอบ RLS, authorization, duplicate race conditions, audit log และ backup/restore
6. ตรวจสอบกับผู้ใช้ก่อนเปิด Preview หรือเชื่อมข้อมูลจริง
7. ห้าม merge หรือ deploy Production โดยไม่มีการอนุมัติแยกต่างหาก

## 6. ความสัมพันธ์สมาชิก–คำร้อง–กองทุน

| ID | ข้อมูลทดสอบ | ผลที่คาดหวัง |
|---|---|---|
| LINK-01 | เปิดแฟ้ม DEMO-M001 | แสดง DEMO-APP-001 เป็นคำร้องตัวอย่างที่เชื่อมโยง |
| LINK-02 | เปิดคำร้องจากแฟ้มสมาชิก | เปิดหน้าตรวจสอบรหัสคำร้องที่เลือก โดยไม่เปลี่ยนสถานะ |
| LINK-03 | สมาชิกไม่มีคำร้องใน fixture | แสดงว่าไม่พบรายการในชุดข้อมูลตัวอย่างเท่านั้น ไม่สรุปว่าไม่มีคำร้องจริง |
| LINK-04 | พบความเกี่ยวข้องข้ามกองทุน | เตือนให้ตรวจสอบ ไม่บล็อกอัตโนมัติ และไม่เปิดเผยข้อมูลเกินสิทธิ์ |
| LINK-05 | เลือกกองทุนสวัสดิการ | ไม่เปิดให้สร้างคำร้อง เพราะเป็นกองทุนเก็บเงินเท่านั้น |
| LINK-06 | เรียกอ่านคำร้องโดยไม่มีสิทธิ์ | Backend ต้องปฏิเสธ แม้ผู้ใช้เรียก endpoint โดยตรง |
| LINK-07 | ส่งคำร้องซ้ำพร้อมกันในกองทุนเดียวกัน | Transactional duplicate guard ต้องป้องกันรายการซ้ำ |

หมายเหตุ: LINK-01 ถึง LINK-05 เป็นการตรวจพฤติกรรมหน้าจอ Sandbox; LINK-06 ถึง LINK-07 ต้องทดสอบเมื่อมี backend แยกที่ได้รับอนุมัติ

## 7. Permission simulator

| ID | บทบาท/ความสามารถ | ผลที่คาดหวัง |
|---|---|---|
| ACL-01 | Admin ตรวจสอบทุก capability | อนุญาตในแบบจำลองทุก capability พร้อมหลักการ Audit |
| ACL-02 | Registrar ขออนุมัติคำร้อง | ไม่อนุญาต |
| ACL-03 | Reviewer ขออนุมัติคำร้อง | ไม่อนุญาต |
| ACL-04 | Approver ขออนุมัติคำร้อง | อนุญาตในแบบจำลอง แต่ต้องมีขอบเขตและเหตุผล |
| ACL-05 | Treasurer ขอแก้ไขสิทธิ์ผู้ใช้ | ไม่อนุญาต |
| ACL-06 | Auditor ขออ่าน Audit Log | อนุญาตแบบอ่านอย่างเดียว |
| ACL-07 | Member ขออ่านแฟ้มสมาชิกคนอื่น | ต้องปฏิเสธใน Backend; UI simulator ไม่ใช่การยืนยันสิทธิ์จริง |
| ACL-08 | บทบาทใดก็ตามเลือกกองทุนสวัสดิการเพื่อยื่น/พิจารณาคำร้อง | ไม่อนุญาต เพราะเป็น collection-only |
| ACL-09 | ผู้ใช้ข้ามตำบลหรือกองทุนที่ได้รับมอบหมาย | Backend ต้องปฏิเสธ |
| ACL-10 | Admin แก้ไขสิทธิ์หรือทำรายการการเงิน | ต้องเก็บ actor, reason, timestamp, scope และ Audit event |

หมายเหตุ: ACL-01 ถึง ACL-08 เป็นพฤติกรรมตัวจำลอง Sandbox; ACL-07, ACL-09 และ ACL-10 ต้องทดสอบซ้ำใน backend แยกก่อนใช้งานจริง

## 8. User access administration

| ID | บทบาท/สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| UA-01 | มอบหมายบทบาทที่ไม่ใช่ Admin พร้อมขอบเขตทุกกองทุน | ปฏิเสธ ต้องระบุกองทุนอย่างชัดเจน |
| UA-02 | มอบหมายบทบาทที่ไม่ใช่ Admin พร้อมขอบเขตทุกตำบล | ปฏิเสธ ต้องระบุตำบลอย่างชัดเจน |
| UA-03 | Member ขอขอบเขตอ่านทะเบียนสมาชิกทั้งหมด | ปฏิเสธ จำกัดเฉพาะข้อมูลตนเอง |
| UA-04 | ระงับบัญชีผู้ใช้ | Backend ต้องปฏิเสธการเข้าสู่ระบบ/คำสั่ง และเพิกถอนการเข้าถึงเดิม |
| UA-05 | มอบหมาย application.approve ให้ Treasurer | ปฏิเสธตาม separation of duties |
| UA-06 | มอบหมาย application.approve ให้ Reviewer | ปฏิเสธตาม Matrix ปัจจุบัน |
| UA-07 | ผู้ใช้พยายามทำคำร้องในกองทุนสวัสดิการ | ปฏิเสธขณะกองทุนยังเป็น collection-only |
| UA-08 | Admin เปลี่ยนบทบาทหรือขอบเขต | ต้องมีเหตุผลและ immutable Audit event |
| UA-09 | เปลี่ยน scope ระหว่างผู้ใช้มี session | Server ต้องใช้สิทธิ์ล่าสุดและจัดการ session/claims เก่า |
| UA-10 | Client ปลอม role/scope ใน request | Server ต้องไม่เชื่อค่าจาก Client และตรวจจากข้อมูลที่เชื่อถือได้ |

หมายเหตุ: UA-01 ถึง UA-03 เป็นการตรวจรูปแบบใน Sandbox UI; กรณี UA-04 ถึง UA-10 ต้องทดสอบกับ backend/identity แยกที่ได้รับอนุมัติ

## 9. Audit Log

| ID | สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| AUD-01 | แก้ไขข้อมูลสมาชิก | บันทึกผู้กระทำ รายการ ฟิลด์ที่เปลี่ยน ขอบเขต เวลา และเหตุผลเมื่อจำเป็น |
| AUD-02 | อนุมัติหรือส่งคำร้องกลับ | บันทึกสถานะก่อน/หลัง ผู้ดำเนินการ และเหตุผล |
| AUD-03 | รับชำระแล้วทำรายการกลับคืน | เก็บทั้งสองเหตุการณ์และเชื่อมโยงรายการเดิม |
| AUD-04 | ยกเลิกและออกใบเสร็จใหม่ | เลขเดิมยังคงสถานะยกเลิก และเชื่อมเลขใหม่พร้อมเหตุผล |
| AUD-05 | เปลี่ยนบทบาทหรือขอบเขตผู้ใช้ | บันทึกค่าก่อน/หลัง ผู้กระทำ และเหตุผล |
| AUD-06 | คำสั่งถูกปฏิเสธสิทธิ์ | บันทึกเหตุการณ์โดยไม่เปิดเผยข้อมูลที่ผู้ใช้ไม่มีสิทธิ์ |
| AUD-07 | ค้นหาประวัตินอกขอบเขต | Backend ต้องกรองหรือปฏิเสธ ไม่เชื่อ filter จาก Client |
| AUD-08 | Client ปลอมผู้กระทำหรือเวลา | Server ใช้ตัวตนที่ยืนยันแล้วและเวลาจาก Server |
| AUD-09 | Audit payload มี token หรือเลขบัตรประชาชนเต็ม | ป้องกัน/ลบข้อมูลอ่อนไหวก่อนจัดเก็บ |
| AUD-10 | ผู้ใช้ทั่วไปพยายามแก้หรือลบ Audit event | Database/Service ต้องปฏิเสธ |
| AUD-11 | ธุรกรรมสำเร็จแต่เขียน Audit ไม่สำเร็จ | Rollback แบบ atomic หรือใช้ durable outbox |
| AUD-12 | ขอค้นหา/ส่งออกประวัติจำนวนมาก | บังคับ pagination, time range, scope และสิทธิ์ export |

หมายเหตุ: หน้าจอ Audit Center ปัจจุบันใช้ fixture สังเคราะห์และ browser memory เท่านั้น ไม่ใช่ Audit Log จริง


## 10. Notification & Task Center

| ID | สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| NT-01 | Admin เปิดศูนย์งานค้าง | เห็นงานตัวอย่างตามขอบเขตทั้งหมด |
| NT-02 | เจ้าหน้าที่เปิดรายการงาน | Backend กรองตามบทบาท กองทุน และตำบลที่ได้รับมอบหมาย |
| NT-03 | สมาชิกเปิดศูนย์แจ้งเตือน | เห็นเฉพาะสถานะที่เชื่อมกับข้อมูลตนเอง ไม่เห็นคิวงานภายใน |
| NT-04 | กองทุนสวัสดิการสร้างงานติดตาม | สร้างได้เฉพาะงานเก็บเงิน/การเงิน |
| NT-05 | กองทุนสวัสดิการสร้างงานตรวจหรืออนุมัติใบสมัคร | ต้องไม่สร้างขณะยังเป็น collection-only |
| NT-06 | Event เดิมถูกส่งซ้ำ | Idempotency ป้องกันงานซ้ำ |
| NT-07 | เปลี่ยนสถานะงาน | เก็บผู้กระทำ เวลา สถานะก่อน/หลัง และเหตุผลเมื่อจำเป็น |
| NT-08 | ผู้ใช้เปิดอ่าน/รับทราบงาน | แยก read/acknowledged ออกจาก completed |
| NT-09 | ขอรายละเอียดงานนอกขอบเขต | Backend ต้องปฏิเสธ แม้ Client ส่ง filter ที่ดูเหมือนถูกต้อง |
| NT-10 | Payload แจ้งเตือนมีข้อมูลอ่อนไหว | ต้องตัดข้อมูลที่ไม่จำเป็นและห้ามส่ง credential |
| NT-11 | ส่งแจ้งเตือนล้มเหลว | มี retry และสถานะให้ผู้ดูแลติดตาม |
| NT-12 | กดทำงานเสร็จในศูนย์แจ้งเตือน | ห้ามเปลี่ยนข้อมูลต้นทางโดยตรง ต้องเรียก domain command ที่ได้รับอนุญาต |

หมายเหตุ: หน้าจอปัจจุบันเป็น fixture สังเคราะห์และการกรองใน Browser; NT-02, NT-03, NT-06 ถึง NT-12 ต้องทดสอบเมื่อมี Backend แยกที่ได้รับอนุมัติ


## 11. Financial Reconciliation Center

| ID | สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| FINREC-01 | รายการยอดในระบบเท่ากับยอดอ้างอิง | แสดงผลตรงกัน พร้อมเก็บหลักฐานการจับคู่ |
| FINREC-02 | ยอดในระบบไม่เท่ากับยอดอ้างอิง | แสดงผลต่างและเข้าคิวตรวจสอบ ไม่แก้ยอดอัตโนมัติ |
| FINREC-03 | ไม่พบรายการอ้างอิง | แสดงสถานะค้างตรวจสอบ ไม่สรุปว่าเงินสูญหาย |
| FINREC-04 | กรองรายการตามกองทุน | แสดงเฉพาะกองทุนที่เลือก และไม่รวมยอดข้ามกองทุน |
| FINREC-05 | กรองรายการตามตำบล | แสดงเฉพาะรายการในขอบเขตที่เลือก โดย Backend ต้องตรวจสิทธิ์จริง |
| FINREC-06 | มีรายการอ้างอิงซ้ำ | ตรวจ duplicate reference และป้องกันการจับคู่ซ้ำโดยไม่ตั้งใจ |
| FINREC-07 | นำเข้ารายการอ้างอิงเดิมซ้ำ | Idempotency ป้องกันการสร้างรายการนำเข้าซ้ำ |
| FINREC-08 | ปรับปรุงรายการรับชำระที่กระทบยอดแล้ว | ห้ามแก้ทับรายการเดิม ต้องสร้างรายการกลับรายการ/ปรับปรุงพร้อมเหตุผลและ Audit |
| FINREC-09 | ผู้ใช้เปิดรายละเอียดนอกขอบเขต | Backend ต้องปฏิเสธ ไม่เชื่อ filter จาก Client |
| FINREC-10 | กระทบยอดกองทุนสวัสดิการ | รองรับเฉพาะธุรกรรมเก็บเงิน ไม่สร้าง workflow สมัครหรืออนุมัติ |
| FINREC-11 | ยอดรวมรายงานไม่ตรงกับรายการย่อย | แสดงข้อผิดพลาดและหยุดการยืนยันรอบกระทบยอด |
| FINREC-12 | ปิดรอบกระทบยอด | ต้องมีผู้รับผิดชอบ ช่วงวันที่ กองทุน หลักฐาน สถานะข้อยกเว้น และ Audit event |

หมายเหตุ: FINREC-01 ถึง FINREC-05 เป็นตัวกรองและ fixture ใน Sandbox UI; FINREC-06 ถึง FINREC-12 ต้องทดสอบกับ Backend แยกที่ได้รับอนุมัติ


## 12. Financial Reporting & Transparency

| ID | สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| FINREP-01 | เปิดรายงานการเงินใน Sandbox | แสดงคำเตือนข้อมูลสังเคราะห์อย่างชัดเจน |
| FINREP-02 | แสดงยอดรายรับยืนยันแล้ว | รวมเฉพาะแถว verified |
| FINREP-03 | แสดงยอดรายจ่ายยืนยันแล้ว | รวมเฉพาะแถว verified |
| FINREP-04 | คำนวณยอดสุทธิ | เท่ากับรายรับยืนยันแล้วลบรายจ่ายยืนยันแล้ว |
| FINREP-05 | มีรายการ pending | แสดงยอด pending แยก และไม่รวมในยอดสุทธิยืนยันแล้ว |
| FINREP-06 | กรองเฉพาะกองทุนฌาปนกิจ | ไม่รวมรายการกองทุนสวัสดิการ |
| FINREP-07 | กรองเฉพาะกองทุนสวัสดิการ | แสดงเฉพาะรายการเก็บเงิน/การเงิน ไม่สร้าง workflow สมัคร |
| FINREP-08 | กรองตามตำบล | ยอดรวมคำนวณจากแถวที่ตรงกับตำบลที่เลือกเท่านั้น |
| FINREP-09 | ใช้ filter หลายมิติพร้อมกัน | ตารางและตัวเลขสรุปใช้ชุดแถวเดียวกัน |
| FINREP-10 | มีรายการกลับรายการหรือยกเลิก | รายงานจริงไม่นับซ้ำและคงร่องรอยเชื่อมรายการเดิม |
| FINREP-11 | ยอดรวมไม่ตรงกับรายการย่อย | Backend ต้องแสดงข้อผิดพลาดและไม่ยืนยันรายงาน |
| FINREP-12 | ผู้ใช้ขอรายงานนอก scope | Backend ต้องปฏิเสธ/กรองตามสิทธิ์จริง ไม่เชื่อ filter จาก Client |
| FINREP-13 | ส่งออกรายงาน | ต้องตรวจสิทธิ์แยกและบันทึก actor, filters, time range และเหตุผล |
| FINREP-14 | สร้างรายงานซ้ำด้วย cutoff เดิม | ใช้ source watermark/snapshot เพื่อให้ตรวจสอบย้อนกลับได้ |

หมายเหตุ: FINREP-01 ถึง FINREP-09 เป็นการตรวจ fixture และการคำนวณใน Sandbox; FINREP-10 ถึง FINREP-14 ต้องทดสอบกับ Backend/ledger แยกที่ได้รับอนุมัติ


## 13. Member & Application Intelligence Reports

| ID | สถานการณ์ | ผลที่คาดหวัง |
|---|---|---|
| OPSREP-01 | เปิดรายงานสมาชิกและใบสมัครใน Sandbox | แสดงคำเตือนว่าข้อมูลเป็น fixture สังเคราะห์ |
| OPSREP-02 | กรองรายงานตามกองทุน | ตารางและตัวเลขสรุปแสดงเฉพาะกองทุนที่เลือก |
| OPSREP-03 | กรองรายงานตามตำบล | ตารางและตัวเลขสรุปแสดงเฉพาะตำบลที่เลือก |
| OPSREP-04 | กรองกองทุนและตำบลพร้อมกัน | ทุก metric คำนวณจากแถวที่ตรงกับทั้งสอง filter |
| OPSREP-05 | นับสมาชิก | นับ distinct member_id ไม่ใช่จำนวน membership rows ที่ซ้ำ |
| OPSREP-06 | นับใบสมัคร | นับ distinct application_id |
| OPSREP-07 | มีสมาชิก pending verification | ไม่รวมในจำนวนสมาชิกสถานะ active |
| OPSREP-08 | มีใบสมัคร returned/rejected | ไม่รวมในจำนวน approved |
| OPSREP-09 | กองทุนสวัสดิการ collection-only | ไม่มี application submit/review/approve metrics หรือ workflow |
| OPSREP-10 | Join สมาชิกกับหลายกองทุน/หลายคำร้อง | ป้องกัน join fan-out และนับซ้ำ |
| OPSREP-11 | รายงานแสดงข้อมูลสมาชิก | ไม่แสดงเลขบัตรประชาชนเต็มหรือข้อมูลส่วนบุคคลที่ไม่จำเป็น |
| OPSREP-12 | ผู้ใช้ขอข้อมูลนอก scope | Backend ปฏิเสธ/กรองตาม scope ที่ยืนยันจาก Server |
| OPSREP-13 | ส่งออกรายงาน | ตรวจ permission แยกและบันทึก Audit event |
| OPSREP-14 | สร้างรายงานย้อนหลัง | ใช้ cutoff, timezone และ source watermark เพื่อให้ตรวจสอบซ้ำได้ |

หมายเหตุ: OPSREP-01 ถึง OPSREP-09 เป็นการตรวจ fixture/filter ใน Sandbox; OPSREP-10 ถึง OPSREP-14 ต้องทดสอบกับ Backend/identity ที่ได้รับอนุมัติ


## 14. Member 360° Profile & Relationship

| ID | Scenario | Expected result |
|---|---|---|
| M360-01 | Open a member profile in Sandbox | Clearly labels all profile content as synthetic fixtures |
| M360-02 | Member has multiple fund memberships | Shows each membership separately with its own fund scope and status |
| M360-03 | Member has multiple applications | Lists distinct application IDs and preserves each application's fund and status |
| M360-04 | Join member, applications and ledger rows | Prevents join fan-out and counts distinct domain IDs |
| M360-05 | Similar names appear on two member records | Does not auto-merge without verified identity resolution |
| M360-06 | Same-fund duplicate application is submitted | Blocks according to the established duplicate policy |
| M360-07 | Cross-fund duplicate application is found | Warns only; does not automatically block |
| M360-08 | Welfare fund appears in Member 360 | Shows collection-only information; no application workflow |
| M360-09 | Member role opens another member profile | Backend denies access; member remains self-only |
| M360-10 | Staff requests a fund outside assigned scope | Backend denies or omits the restricted section |
| M360-11 | Financial history includes pending/reversed rows | Separates pending and reversed entries from posted confirmed totals |
| M360-12 | User opens a document | Backend checks access and serves a short-lived signed URL from private storage |
| M360-13 | Timeline event is corrected | Appends a compensating event; original event remains immutable |
| M360-14 | Historical profile is regenerated | Uses server timestamp, timezone and source watermark/cutoff |
| M360-15 | Profile export is requested | Requires explicit export permission and writes an audit event |
| M360-16 | Client sends forged member/fund scope | Backend ignores client-supplied authority and checks trusted identity/scope |

หมายเหตุ: M360-01 ถึง M360-03 เป็นโครงหน้าจอ Sandbox; M360-04 ถึง M360-16 ต้องทดสอบกับ Backend/identity/storage แยกที่ได้รับอนุมัติ


## 15. Data Quality & Duplicate Detection

| ID | Scenario | Expected result |
|---|---|---|
| DQ-01 | Open quality queue in Sandbox | All fixtures clearly labeled synthetic; no source data mutation |
| DQ-02 | Search by finding/member ID | Filters visible findings only |
| DQ-03 | Filter possible duplicate | Shows candidate only; does not merge records |
| DQ-04 | Similar names but different verified identities | No automatic merge or deletion |
| DQ-05 | Required field inventory is not source-verified | Does not claim a missing field as a confirmed defect |
| DQ-06 | Application link cannot resolve | Creates an orphan-link review finding without inventing a parent |
| DQ-07 | Cross-fund candidate match | Warning only; preserves fund separation |
| DQ-08 | Same-fund duplicate application submitted | Blocks at application submission under existing rule |
| DQ-09 | Staff opens finding outside assigned scope | Backend denies access |
| DQ-10 | Reviewer marks a finding false positive | Stores reviewer, reason, timestamp and append-only audit event |
| DQ-11 | Correction is approved | Uses owning domain workflow and preserves before/after provenance |
| DQ-12 | Detection job is retried | Idempotency prevents duplicate findings for same rule version and target set |
| DQ-13 | Financial inconsistency is detected | Routes to reconciliation review; does not alter member record |
| DQ-14 | Export quality findings | Requires explicit export permission and audit event |

หมายเหตุ: DQ-01 ถึง DQ-03 เป็น UI Sandbox; DQ-04 ถึง DQ-14 ต้องทดสอบกับ Backend ที่ได้รับอนุมัติก่อนใช้ข้อมูลจริง


## 16. Data Correction Approval Workflow

| ID | Scenario | Expected result |
|---|---|---|
| CORR-01 | Create a correction proposal | Requires target, field, reason, scope, evidence policy and target version |
| CORR-02 | Propose a field outside the allowlist | Rejects the proposal; source record remains unchanged |
| CORR-03 | Proposer attempts to review or approve own proposal | Backend denies self-review and self-approval |
| CORR-04 | Reviewer attempts final approval | Backend denies; reviewer can only assess and record a reason |
| CORR-05 | Approver acts outside assigned fund/tambon scope | Backend denies regardless of client filters |
| CORR-06 | Admin approves across scopes | Allowed only with reason, evidence and all standard safeguards |
| CORR-07 | Reject a proposal without reason | Rejection is blocked until a reason is supplied |
| CORR-08 | Material correction lacks required evidence | Cannot advance to approval |
| CORR-09 | Target record version changed after proposal | Approval/apply stops as stale and requires re-review |
| CORR-10 | Apply request is retried | Idempotency prevents duplicate correction |
| CORR-11 | Correction is applied | Owning domain service commits atomically and appends before/after audit references |
| CORR-12 | Audit event is queried or exported | Actor, timestamp, scope, reason and proposal linkage are preserved; audit is immutable |
| CORR-13 | Welfare collection record is corrected | Uses finance controls only; no application workflow is created |
| CORR-14 | Correction crosses fund/tambon boundary | Server validates scope and rejects unauthorized cross-scope mutation |
| CORR-15 | Member attempts to open staff correction queue | Backend denies access; member remains self-only |
| CORR-16 | Sandbox correction detail is opened | Clearly identifies synthetic data and does not mutate source records |
| CORR-17 | Apply fails after approval | Source remains unchanged; proposal is not marked applied |
| CORR-18 | Approved proposal is reversed | Uses linked compensating event; original audit history remains intact |

หมายเหตุ: CORR-16 เป็นการตรวจ UI Sandbox เท่านั้น; CORR-01 ถึง CORR-15 และ CORR-17 ถึง CORR-18 ต้องทดสอบกับ Backend ที่ได้รับอนุมัติก่อนใช้ข้อมูลจริง


## 17. System Health & Data Integrity Center

| ID | Scenario | Expected result |
|---|---|---|
| HLT-01 | Open Health Center Sandbox | Clearly labels all findings as synthetic; no claim of live health |
| HLT-02 | Filter findings by severity | Visible rows and summary counts use the same filtered set |
| HLT-03 | Filter findings by domain | Only matching domain findings remain visible |
| HLT-04 | Search by finding ID or description | Search filters fixture rows without changing source data |
| HLT-05 | Member/application orphan reference detected | Routes to Data Quality review; no automatic merge/delete |
| HLT-06 | Same-fund duplicate candidate detected | Flags for review and preserves the same-fund blocking policy |
| HLT-07 | Cross-fund candidate detected | Warns only and preserves fund separation |
| HLT-08 | Financial amount mismatch detected | Routes to reconciliation; no automatic ledger adjustment |
| HLT-09 | Access scope appears overly broad | Creates a review finding; does not silently change roles |
| HLT-10 | Task exceeds due date | Shows overdue finding; does not auto-close or reassign |
| HLT-11 | Backup/provider evidence unavailable | Reports Unknown, not Healthy |
| HLT-12 | Scan is partial or stale | Shows coverage, checked_at, source watermark and skipped checks |
| HLT-13 | Same scan is retried | Idempotency prevents duplicate findings for same rule/version/watermark |
| HLT-14 | Finding is resolved | Retains finding history and appends resolution evidence |
| HLT-15 | User requests out-of-scope findings | Backend denies or filters by trusted server-side scope |
| HLT-16 | Welfare fund finance check runs | Checks collection records only; does not create application workflow |
| HLT-17 | User exports findings | Requires explicit export permission and appends audit event |
| HLT-18 | Sandbox detail is opened | Shows synthetic fixture detail only; no remediation or source mutation |

หมายเหตุ: HLT-01 ถึง HLT-04 และ HLT-18 เป็นการตรวจ UI Sandbox; HLT-05 ถึง HLT-17 ต้องทดสอบกับ Backend/แหล่งข้อมูลจริงในสภาพแวดล้อมที่ได้รับอนุมัติก่อนใช้งาน


## 18. Backup & Disaster Recovery

| ID | Scenario | Expected result |
|---|---|---|
| BDR-01 | Open Backup Center Sandbox | Clearly identifies all entries as synthetic; no live backup claim |
| BDR-02 | Filter by backup status | Rows and summary counts reflect the same filtered set |
| BDR-03 | Filter by backup type | Only matching database/files/config fixtures appear |
| BDR-04 | Search backup ID or description | Search filters fixtures without external calls |
| BDR-05 | Backup job is missed or stale | Reports failed/stale state and alerts owner; never Healthy |
| BDR-06 | Backup completes with checksum mismatch | Marks backup unverified and blocks restore approval |
| BDR-07 | Database backup exists but document store is missing | Restore readiness fails; linked files must be included |
| BDR-08 | Restore drill starts | Runs only in isolated recovery environment |
| BDR-09 | Restore drill verifies data | Checks schema, counts, member/application links and file references |
| BDR-10 | Restore drill fails | Records evidence and corrective action; does not mark recovery ready |
| BDR-11 | Production restore is requested | Requires separate change plan, authorized approval, reason and go/no-go checkpoint |
| BDR-12 | Backup operator attempts sole Production approval | Denied; separation of duties enforced server-side |
| BDR-13 | Restore crosses fund/tambon boundary | Scope and relationship validation fails safely |
| BDR-14 | Welfare fund recovery runs | Preserves collection-only behavior and creates no application records |
| BDR-15 | Backup retention expires | Applies approved retention/hold policy and records disposal event |
| BDR-16 | Backup credentials are exposed | Access is revoked/rotated and incident is audited without logging secrets |
| BDR-17 | Recovery objective is measured | Reports actual RPO/RTO against approved targets; no invented target values |
| BDR-18 | Sandbox detail is opened | Displays fixture information only; no backup, restore or credential action occurs |

หมายเหตุ: BDR-01 ถึง BDR-04 และ BDR-18 เป็นการตรวจ UI Sandbox; BDR-05 ถึง BDR-17 ต้องทดสอบกับบริการและ Backend ในสภาพแวดล้อมที่ได้รับอนุมัติ


## 19. Security & Access Monitoring Center

| ID | Scenario | Expected result |
|---|---|---|
| SEC-01 | Open Security Center Sandbox | Clearly labels all events as synthetic; no live security claim |
| SEC-02 | Filter by severity | Visible rows and summary counts use the same filtered set |
| SEC-03 | Filter by event type | Only matching event fixtures remain visible |
| SEC-04 | Filter by review status | Rows and review count remain consistent |
| SEC-05 | Search by event/account ID | Search filters fixture rows only |
| SEC-06 | Repeated failed-login fixture appears | Shows a review alert without exposing credentials or suggesting evasion |
| SEC-07 | Suspended-account attempt appears | Shows denied/contained fixture; no real account is changed |
| SEC-08 | Fund/tambon scope mismatch appears | Shows a high-priority review item; real enforcement must occur server-side |
| SEC-09 | Role change is recorded | Requires actor, before/after reference, scope, reason and audit linkage in the real backend |
| SEC-10 | Privileged action lacks a reason | Real backend blocks confirmation until a reason is supplied |
| SEC-11 | Admin activity is reviewed | Does not treat Admin activity as exempt from audit or review |
| SEC-12 | Security event is stored | Append-only audit record preserves actor, timestamp, scope, outcome and correlation ID |
| SEC-13 | Event logging receives a password/token | Secret is excluded; never stored in logs or UI |
| SEC-14 | Member requests staff security queue | Backend denies access; member remains self-only |
| SEC-15 | User requests an event outside assigned scope | Backend enforces trusted server-side scope regardless of client filters |
| SEC-16 | Duplicate event delivery occurs | Idempotency prevents duplicate alert/event processing |
| SEC-17 | Risk signal may be a false positive | Routes to human review; no automatic suspension or role change |
| SEC-18 | Session revocation or account suspension is requested | Requires authorized backend workflow, reason and immutable audit event; Sandbox performs no real action |

หมายเหตุ: SEC-01 ถึง SEC-07 และ SEC-11 เป็นการตรวจ UI fixture; SEC-08 ถึง SEC-10 และ SEC-12 ถึง SEC-18 ต้องทดสอบกับ Backend/identity/logging ที่ได้รับอนุมัติก่อนใช้ข้อมูลจริง.


## 20. System Configuration & Policy Center

| ID | Scenario | Expected result |
|---|---|---|
| POL-01 | Open Policy Center | Clearly labels all settings as Sandbox drafts; no live policy claim |
| POL-02 | Enter valid age range | Format validation passes without asserting regulatory correctness |
| POL-03 | Minimum age exceeds maximum age | Validation rejects the draft |
| POL-04 | Age value is outside allowed numeric range | Validation rejects the draft |
| POL-05 | Opening date is after closing date | Validation rejects the draft |
| POL-06 | Set mode to open without both dates | Validation rejects the draft |
| POL-07 | Save a valid draft without reason | Save is blocked |
| POL-08 | Save a valid draft with reason | Updates Browser-memory draft only and shows clear boundary notice |
| POL-09 | Reset draft | Restores initial unset values without changing a stored policy |
| POL-10 | Review same-fund duplicate rule | Remains blocked and cannot be relaxed in Sandbox controls |
| POL-11 | Review cross-fund duplicate rule | Remains warning-only and cannot be changed in Sandbox controls |
| POL-12 | Review welfare fund application capability | Submission, review and approval remain disabled |
| POL-13 | Admin proposes a policy change | Real backend must verify Admin capability and scope |
| POL-14 | Proposer attempts to approve own high-impact policy | Backend enforces separation of duties |
| POL-15 | Publish a policy version | Requires approved source, approver, effective date and deployment gate |
| POL-16 | Concurrent policy edits occur | Version check prevents silent overwrite and records conflict |
| POL-17 | Policy is rolled back | Creates a new superseding version and append-only audit event |
| POL-18 | User attempts to read or change another fund's policy | Backend enforces fund/tambon scope; client controls are not trusted |

หมายเหตุ: POL-01 ถึง POL-12 เป็นการตรวจ UI Sandbox; POL-13 ถึง POL-18 ต้องทดสอบกับ Backend และกระบวนการอนุมัติที่ได้รับอนุญาตก่อนใช้จริง.


## 21. Document & Form Template Management Center

| ID | Scenario | Expected result |
|---|---|---|
| TPL-01 | Open template inventory | Clearly labels entries as synthetic inventory; no official template is implied |
| TPL-02 | Search by template code or category | Only matching inventory rows remain visible |
| TPL-03 | Filter by fund | Shows only templates assigned to selected fund scope |
| TPL-04 | Filter by lifecycle status | Visible rows and summary counts stay consistent |
| TPL-05 | Open funeral application template | States source verification is pending; does not invent fields/headings |
| TPL-06 | Open supporting document template | Requires source classification before field design |
| TPL-07 | Open shared document entry | Requires exact document type, owner and source reference |
| TPL-08 | Open receipt template entry | Clearly remains paused; no receipt number or format is generated |
| TPL-09 | Attempt to publish without source verification | Backend must reject publication |
| TPL-10 | Compare digital form with source | Every page, heading, field, condition and signature area is checked verbatim |
| TPL-11 | Create a new template revision | Creates a new immutable version with reason, actor and source reference |
| TPL-12 | Approve a high-impact template change | Enforces authorized approver and separation of duties |
| TPL-13 | Access a private source document | Backend enforces role and fund/tambon scope; no public storage URL |
| TPL-14 | Welfare application template is requested | Remains unavailable while welfare is collection-only |
| TPL-15 | Print approved form | A4 output is compared with verified source and approved layout |
| TPL-16 | Use template on mobile | Responsive input does not alter official wording or required fields |
| TPL-17 | Supersede an approved template | Preserves old version and links the new version through audit history |
| TPL-18 | User attempts to change another fund's template | Backend denies out-of-scope access regardless of client controls |

หมายเหตุ: TPL-01 ถึง TPL-08 เป็น UI inventory fixture; TPL-09 ถึง TPL-18 ต้องทดสอบกับ Backend, private storage และเอกสารต้นฉบับที่ผ่านการยืนยัน.


## 23. Document Verification Workflow

| ID | Scenario | Expected result |
|---|---|---|
| DV-01 | Open verification workflow | Explicitly identifies browser-only draft; no upload/OCR claim |
| DV-02 | Save without source reference | Save is rejected with a validation message |
| DV-03 | Enter invalid page count | Rejects empty, non-integer, zero and out-of-range page count |
| DV-04 | Save without reviewer | Save is rejected |
| DV-05 | Save without reason | Save is rejected |
| DV-06 | Leave any required checklist item unchecked | Save is rejected and missing checks are identified |
| DV-07 | Complete all checks with source metadata | Saves a draft in browser memory only |
| DV-08 | Save a completed checklist | Result explicitly says owner review is still required |
| DV-09 | Select another template | Draft references selected template ID |
| DV-10 | Enter sensitive member data in findings | User-facing guidance prohibits sensitive data; backend must enforce secure handling |
| DV-11 | Attempt to treat checklist completion as approval | No approved/published state is created |
| DV-12 | Reviewer lacks fund/tambon scope | Backend denies review action |
| DV-13 | Reviewer attempts own high-impact approval | Backend enforces separation of duties |
| DV-14 | Source is replaced after review | Source checksum/version mismatch invalidates prior verification |
| DV-15 | Page count changes | Requires a fresh all-page review |
| DV-16 | Review is amended | Creates a new append-only review event with reason and actor |
| DV-17 | Access source evidence | Private storage and short-lived authorized access are required |
| DV-18 | Publish template after review | Requires owner approval, authorized approver, version and release gate |

หมายเหตุ: DV-01 ถึง DV-09 เป็น UI Sandbox; DV-10 ถึง DV-18 ต้องทดสอบกับ Backend, ระบบจัดเก็บเอกสารส่วนตัว และกระบวนการอนุมัติจริง.


## 24. Document Version Control & Approval Workflow

| ID | Scenario | Expected result |
|---|---|---|
| VAP-01 | Open version workflow | Clearly labels all entries as synthetic browser-only drafts |
| VAP-02 | Save without proposed version | Blocks save and identifies missing version |
| VAP-03 | Save without source reference | Blocks save; no source verification is inferred |
| VAP-04 | Save without actor | Blocks save |
| VAP-05 | Save without reason/change description | Blocks save |
| VAP-06 | Select receipt template | Keeps receipt workflow paused; no version/numbering action is created |
| VAP-07 | Submit a new-version proposal | Stores browser-memory draft only and labels it unapproved |
| VAP-08 | Submit an approval action | Does not grant approval; requires separate authorized approver in backend |
| VAP-09 | Proposer attempts self-approval | Backend denies self-approval for high-impact changes |
| VAP-10 | Reviewer is outside fund/tambon scope | Backend denies review regardless of UI selection |
| VAP-11 | Approved version is edited | Rejects in-place mutation; requires a new immutable version |
| VAP-12 | Source checksum changes after verification | Invalidates prior verification and requires re-review |
| VAP-13 | Two proposals target same current version | Optimistic version check detects conflict; no silent overwrite |
| VAP-14 | Supersede an approved version | Creates a new linked release event; preserves prior version |
| VAP-15 | Roll back a release | Creates a new audited release event referencing the prior approved version |
| VAP-16 | Publish without owner sign-off | Backend blocks publication |
| VAP-17 | User requests another fund's template history | Backend enforces server-side fund/tambon scope |
| VAP-18 | Open workflow history in Sandbox | Shows synthetic drafts only; no immutable audit or publication claim |

หมายเหตุ: VAP-01 ถึง VAP-08 และ VAP-18 เป็น UI Sandbox; VAP-09 ถึง VAP-17 ต้องทดสอบกับ Backend, private storage และระบบ Audit ที่ได้รับอนุมัติก่อนใช้งานจริง.


## 25. Document Release & Distribution Center

| ID | Scenario | Expected result |
|---|---|---|
| REL-01 | Open release center | Shows sandbox-only status and no actual file actions |
| REL-02 | Submit without version | Blocks request |
| REL-03 | Submit without requester | Blocks request |
| REL-04 | Submit without reason | Blocks request |
| REL-05 | Select receipt template | Blocks request while receipt work is paused |
| REL-06 | Submit a complete request | Stores browser-memory request only; no file or link is created |
| REL-07 | Request a version without approval | Backend release gate denies publication |
| REL-08 | Request member-specific document | Backend validates member identity and self-only access |
| REL-09 | Staff requests outside assigned fund/tambon | Backend denies access |
| REL-10 | Download private document | Uses short-lived authorized URL and records audit event |
| REL-11 | Print private document | Requires permission and records actor, purpose, version and timestamp |
| REL-12 | Share a permanent public URL | Prohibited for private/member documents |
| REL-13 | Superseded version requested | Serves only current approved version unless an authorized archival workflow permits otherwise |
| REL-14 | Approval revoked or version withdrawn | Release gate blocks new access and applies defined revocation policy |
| REL-15 | User changes scope in browser | Server ignores client claim and recalculates access |
| REL-16 | Audit service unavailable | Sensitive release fails closed; no unlogged download/print |
| REL-17 | Bulk export requested | Requires separate elevated permission, reason, scope and audit |
| REL-18 | Release request history opened | Displays synthetic requests only; no claim of actual publication |

หมายเหตุ: REL-01 ถึง REL-06 และ REL-18 เป็น UI Sandbox; REL-07 ถึง REL-17 ต้องทดสอบกับ Backend, private storage, authorization และ Audit ก่อนใช้งานจริง.

 
## 26. Document Access Audit & Retention

| ID | Scenario | Expected result |
|---|---|---|
| DAR-01 | Open access audit center | Clearly identifies synthetic fixtures; no live access-log claim |
| DAR-02 | Filter by access activity | Only matching view/print/download/denied fixtures remain |
| DAR-03 | Filter by review status | Visible rows and summary counts use the same filtered set |
| DAR-04 | Search event, actor or document | Search affects synthetic rows only |
| DAR-05 | Inspect successful view event | Shows safe metadata and no document contents |
| DAR-06 | Inspect denied access event | Shows denial reason without exposing private data |
| DAR-07 | Review print event | Treats print as a distinct capability and event |
| DAR-08 | Review download event | Production requires authorization, short-lived access and audit |
| DAR-09 | Submit retention proposal without owner | Blocks submission |
| DAR-10 | Submit retention proposal without reason/source | Blocks submission |
| DAR-11 | Submit a review or archive proposal | Saves browser-memory proposal only; does not move a file |
| DAR-12 | Propose legal hold | Records a draft proposal only; real hold must be enforced server-side |
| DAR-13 | Propose disposal | Does not delete anything; requires approved schedule, no active hold and independent authorization |
| DAR-14 | Finance/receipt evidence reaches proposed expiry | Must not auto-delete; route to owner/compliance review |
| DAR-15 | Audit record reaches proposed expiry | Preserve required evidentiary history and verify approved audit-retention policy |
| DAR-16 | User requests another fund's access history | Backend denies out-of-scope access |
| DAR-17 | Audit service or hold check is unavailable | Sensitive access/disposal fails closed |
| DAR-18 | Attempt to edit or erase prior access event | Backend prevents mutation; corrections are appended as new events |

หมายเหตุ: DAR-01 ถึง DAR-12 เป็น UI Sandbox; DAR-13 ถึง DAR-18 ต้องทดสอบกับ Backend, private storage, legal-hold control และ Audit ที่ได้รับอนุมัติก่อนใช้งานจริง.


 
## 27. Document Lifecycle & Legal Hold

| ID | Scenario | Expected result |
|---|---|---|
| DLH-01 | Open lifecycle center | Shows synthetic-only and no-execution warnings |
| DLH-02 | Create case without document ID | Blocks submission |
| DLH-03 | Create case without requester or reason | Blocks submission |
| DLH-04 | Create hold request without authority/reference | Blocks submission |
| DLH-05 | Submit valid hold request | Creates Submitted case only |
| DLH-06 | Requester attempts to review own case | Blocks self-approval/review |
| DLH-07 | Independent reviewer accepts submitted case | Moves to Under review and records reason |
| DLH-08 | Hold approval lacks authority/reference | Blocks transition to Hold active |
| DLH-09 | Independent reviewer approves valid hold | Simulates Hold active; no storage enforcement |
| DLH-10 | Release requested while another hold exists | Production must keep document held |
| DLH-11 | Release request | Requires review of underlying matter and other active holds |
| DLH-12 | Release approval | Simulates Hold released only; does not permit disposal |
| DLH-13 | Close released case | Preserves all prior transition events |
| DLH-14 | Reject case | Retains rejection reason and reviewer identity |
| DLH-15 | Concurrent reviewers update same case | Backend uses version/concurrency check; stale update rejected |
| DLH-16 | Retention/archive/delete job encounters active hold | Job must not alter or delete held evidence |
| DLH-17 | Hold service or audit unavailable | Sensitive operation fails closed |
| DLH-18 | Restore backup containing held document | Restored system preserves active hold state and audit history |

หมายเหตุ: DLH-01 ถึง DLH-14 เป็นแบบจำลองหน้าจอ; DLH-15 ถึง DLH-18 ต้องทดสอบกับ Backend, storage, backup และ Audit จริงในสภาพแวดล้อมที่ได้รับอนุมัติก่อนเปิดใช้งาน.



## 28. Document Evidence & Chain of Custody

| ID | Scenario | Expected result |
|---|---|---|
| ECOC-01 | Open evidence center | Clearly labels all records synthetic and browser-memory-only |
| ECOC-02 | Add evidence without ID or provenance | Blocks submission |
| ECOC-03 | Add evidence without receiver, sender, version/reference, or purpose | Blocks submission |
| ECOC-04 | Add an evidence ID already in the register | Rejects duplicate ID |
| ECOC-05 | Add a complete synthetic evidence record | Adds browser-memory record and a creation event only |
| ECOC-06 | Select an evidence item for a custody event | Select list contains registered synthetic evidence IDs only |
| ECOC-07 | Submit transfer without both custodians | Blocks transfer event |
| ECOC-08 | Submit event without actor or reason | Blocks event creation |
| ECOC-09 | Add a valid receipt/review/transfer event | Appends a synthetic event; prior events remain visible |
| ECOC-10 | Filter evidence by class and fund scope | Rows reflect both filters |
| ECOC-11 | Search evidence provenance and references | Search returns matching synthetic records only |
| ECOC-12 | Filter custody history by event and scope | Only matching events remain visible |
| ECOC-13 | Inspect integrity status in Sandbox | Explicitly says checksum is not computed or verified |
| ECOC-14 | Client submits a fabricated checksum | Production backend ignores client proof and computes digest from trusted file bytes |
| ECOC-15 | Checksum mismatch after transfer or restore | Preserves evidence, creates an integrity incident, and restricts release pending review |
| ECOC-16 | Attempt to edit/delete a prior custody event | Backend denies mutation; correction is a new linked event |
| ECOC-17 | Transfer or access request crosses fund/tambon scope or active legal hold | Backend denies or routes to authorized exception workflow |
| ECOC-18 | Open history after backup restore | Restores immutable evidence identity, event history, verification metadata, and active holds |

หมายเหตุ: ECOC-01 ถึง ECOC-13 เป็น UI Sandbox; ECOC-14 ถึง ECOC-18 ต้องทดสอบกับ Backend, private storage, checksum service, authorization, backup และ Audit จริงในสภาพแวดล้อมที่ได้รับอนุมัติก่อนเปิดใช้งาน.


## 29. Evidence Exception & Incident Review

| ID | Scenario | Expected result |
|---|---|---|
| EIR-01 | Open exception center | Clearly identifies synthetic records and browser-memory-only behavior |
| EIR-02 | Submit report without reporter | Blocks submission |
| EIR-03 | Submit report without description or impact | Blocks submission |
| EIR-04 | Submit complete exception report | Creates a new reported case and initial history event only |
| EIR-05 | Filter by severity, status, and scope | Visible cases and summary counts remain consistent |
| EIR-06 | Search by incident ID, evidence ID, reporter, or reference | Returns matching synthetic cases only |
| EIR-07 | Select an exception | Shows provenance references, impact, status, and event history |
| EIR-08 | Advance a reported case directly to resolved | Rejects invalid state transition |
| EIR-09 | Advance reported case to triage | Requires actor and reason and appends history |
| EIR-10 | Record containment action | Appends a containment event; does not actually quarantine or revoke access |
| EIR-11 | Resolve a case | Requires actor and reason; preserves earlier events |
| EIR-12 | Close a resolved case | Appends closure event and prevents further mutation of closed case |
| EIR-13 | Attempt to edit/delete an earlier review event | Production backend denies mutation; correction is a new linked event |
| EIR-14 | High/critical integrity incident | Production preserves original bytes and blocks release pending independent review |
| EIR-15 | Missing or disputed handoff | Routes to custodian reconciliation and preserves both parties' evidence |
| EIR-16 | Scope mismatch or unexpected access | Backend checks authorization, records audit event, and applies approved containment |
| EIR-17 | Audit, identity, or incident service unavailable | Sensitive operations fail closed; no unlogged resolution or release |
| EIR-18 | Reopen a closed incident | Requires a new linked incident/reopen event; original closure history remains immutable |

หมายเหตุ: EIR-01 ถึง EIR-12 เป็น UI Sandbox; EIR-13 ถึง EIR-18 ต้องทดสอบกับ Backend, private storage, identity, authorization, incident response และ Audit จริงก่อนเปิดใช้งาน.

## 30. Evidence Investigation & Root Cause Analysis (RCA)

| ID | Scenario | Expected result |
|---|---|---|
| RCA-01 | Open the RCA center | Shows only synthetic investigation files and a Sandbox limitation notice |
| RCA-02 | Filter by incident, cause domain, and status | Displays only matching synthetic investigation files |
| RCA-03 | Open an investigation | Shows linked exception ID and separates facts, hypotheses, unknowns, factors, and CAPA |
| RCA-04 | Save without investigator | Rejects the draft and requests an investigator |
| RCA-05 | Save without a reason/reference | Rejects the save |
| RCA-06 | Record a fact without supporting evidence reference | UI labels it as a fact field, while production review requires a supporting evidence reference |
| RCA-07 | Record an unverified cause | Keeps it as a hypothesis and does not present it as a proven conclusion |
| RCA-08 | Record unresolved information | Preserves an explicit unknown/evidence-gap field |
| RCA-09 | Save high/critical incident RCA as closed without independent reviewer | Rejects closure |
| RCA-10 | Set reviewer equal to investigator for high/critical incident | Rejects closure due to separation-of-duties requirement |
| RCA-11 | Assign CAPA without owner or due date | Counts it as incomplete and requires completion before production sign-off |
| RCA-12 | Save a complete investigation note | Appends a new note/history entry in browser memory |
| RCA-13 | Update an existing investigation | Preserves prior note events; production must use immutable append-only revisions |
| RCA-14 | Attempt to alter the source exception or evidence from RCA | No source incident/evidence record is changed |
| RCA-15 | Use 5 Whys or Fishbone | Treats the method as an analysis aid, not proof or automated adjudication |
| RCA-16 | Ask AI to decide misconduct or guilt | Prohibited; AI may only organize hypotheses and identify evidence gaps for human review |
| RCA-17 | Check CAPA effectiveness | Production workflow requires a later effectiveness review and recorded outcome |
| RCA-18 | Identity, scope, audit, or linked evidence cannot be verified | Production workflow fails closed and does not approve or close the investigation |

หมายเหตุ: RCA-01 ถึง RCA-15 เป็น UI Sandbox/ข้อกำหนดเชิงทดสอบ; RCA-16 ถึง RCA-18 ต้องทดสอบกับ Backend, authorization, immutable audit, evidence registry และผู้ทบทวนอิสระก่อนใช้งานจริง.

## 31. CAPA Effectiveness Review

| ID | Scenario | Expected result |
|---|---|---|
| CAPA-01 | Open the effectiveness center | Shows synthetic review records and the Sandbox limitation |
| CAPA-02 | Filter by outcome and fund scope | Shows only matching review entries |
| CAPA-03 | Open a review record | Shows linked RCA, action, method, evidence, outcome, residual risk, owner, reviewer, and timestamp |
| CAPA-04 | Save without action, method, findings, owner, reviewer, actor, or reason | Rejects the incomplete review |
| CAPA-05 | Assign reviewer equal to action owner | Rejects the review |
| CAPA-06 | Assign reviewer equal to the person recording the result | Rejects the review |
| CAPA-07 | Mark action effective without an evidence reference | Rejects the success result |
| CAPA-08 | Mark action partially effective without follow-up plan and next review date | Rejects the incomplete follow-up |
| CAPA-09 | Mark action ineffective without follow-up plan and next review date | Rejects the incomplete follow-up |
| CAPA-10 | Mark result as pending | Does not count the action as effective or closed |
| CAPA-11 | Add a new effectiveness review | Appends a new review record; prior review records remain unchanged |
| CAPA-12 | Record residual risk | Displays remaining risk separately from the effectiveness outcome |
| CAPA-13 | Record a follow-up review date | Retains the scheduled date for subsequent review |
| CAPA-14 | Review a CAPA linked to a high/critical incident | Production requires an independent reviewer and approved authority |
| CAPA-15 | Attempt to close the source incident through the CAPA center | Does not change the source incident status |
| CAPA-16 | Evidence or audit reference cannot be verified | Production must not accept an effective result; fail closed |
| CAPA-17 | Review identifies recurrence or ineffectiveness | Requires a new corrective/preventive action and risk reassessment |
| CAPA-18 | Verify long-term effectiveness | Production requires a later independent effectiveness check and immutable audit record |

หมายเหตุ: CAPA-01 ถึง CAPA-15 เป็น UI Sandbox; CAPA-16 ถึง CAPA-18 ต้องทดสอบกับ Backend, immutable audit, evidence registry, authorization และกระบวนการติดตามจริงก่อนใช้งาน.


## GOV. Governance & Approval Workflow Center

| ID | Scenario | Expected result |
|---|---|---|
| GOV-01 | Create an RCA review request without an incident reference | Rejects the incomplete request |
| GOV-02 | Create an RCA review request without an RCA reference | Rejects the incomplete request |
| GOV-03 | Create a CAPA approval request without a CAPA reference | Rejects the incomplete request |
| GOV-04 | Create a CAPA effectiveness request without evidence reference | Rejects the request |
| GOV-05 | Create a request without requester, criteria, title, or reason | Rejects the incomplete request |
| GOV-06 | Requester attempts to approve their own request | Rejects the approval |
| GOV-07 | RCA investigator attempts to approve the same RCA review | Rejects the approval |
| GOV-08 | CAPA owner attempts to approve the CAPA plan | Rejects the approval |
| GOV-09 | CAPA owner attempts to certify their own effectiveness review | Rejects the approval |
| GOV-10 | High/critical request has no evidence reference | Rejects the approval |
| GOV-11 | Reject or request changes without a reason | Rejects the decision |
| GOV-12 | Attempt an invalid state transition | Keeps the prior state unchanged |
| GOV-13 | Approve a request from a non-review state | Rejects the transition |
| GOV-14 | Resubmit a request that is not in changes state | Rejects the transition |
| GOV-15 | Record a valid decision | Appends actor, action, reason, timestamp, and evidence reference to history |
| GOV-16 | Create or decide on a request | Does not mutate the source Incident, RCA, or CAPA record |
| GOV-17 | Propose incident closure | Records a recommendation only; does not close the source incident |
| GOV-18 | Attempt production use without server identity, scope, authority, evidence verification, and immutable audit | Fails closed; Sandbox approval is not treated as a real approval |

หมายเหตุ: GOV-01 ถึง GOV-17 เป็นการตรวจสอบ UI Sandbox ด้วยข้อมูลสังเคราะห์; GOV-18 ต้องทดสอบ Backend และระบบสิทธิ์จริงก่อนเปิดใช้งาน.


## AUTH. Approval Authority Matrix & Delegation

| ID | Scenario | Expected result |
|---|---|---|
| AUTH-01 | Create a delegation without delegator, delegate, dates, or reason | Rejects incomplete request |
| AUTH-02 | Set delegator and delegate to the same account | Rejects request |
| AUTH-03 | Set end date before start date | Rejects request |
| AUTH-04 | Submit a delegation whose end date is already past | Rejects request |
| AUTH-05 | Approve a request as its delegator | Rejects approval |
| AUTH-06 | Approve a request as its delegate | Rejects approval |
| AUTH-07 | Approve an expired delegation | Rejects approval |
| AUTH-08 | Approve a request in an invalid lifecycle state | Rejects transition |
| AUTH-09 | Reject a delegation without a reason | Rejects decision |
| AUTH-10 | Reject a request as its own delegator | Rejects decision |
| AUTH-11 | Revoke a delegation that is not active | Rejects transition |
| AUTH-12 | Revoke an active delegation as an unrelated actor | Rejects action |
| AUTH-13 | Revoke an active delegation by delegator or authorized Admin | Appends revocation event with reason |
| AUTH-14 | Delegate a scope wider than delegator's server-verified scope | Production rejects request |
| AUTH-15 | Delegate a capability the delegate's base role does not possess | Production rejects request; delegation cannot elevate role |
| AUTH-16 | Use delegation outside its fund/tambon or effective date | Authorization denied |
| AUTH-17 | Attempt to bypass requester/investigator/CAPA-owner separation of duties | Authorization denied |
| AUTH-18 | Use Admin or delegation to bypass dual approval for high/critical requests | Authorization denied unless approved authority matrix is satisfied |

หมายเหตุ: AUTH-01 ถึง AUTH-13 เป็นการทดสอบ UI Sandbox ด้วยข้อมูลสังเคราะห์; AUTH-14 ถึง AUTH-18 ต้องทดสอบ Backend, server-derived scope, role authority, audit และ separation-of-duties ก่อน Production.


## AUTO. Workflow Automation & Escalation Center

| ID | Scenario | Expected result |
|---|---|---|
| AUTO-01 | Open the automation center | Clearly labels synthetic records and browser-memory-only behavior |
| AUTO-02 | Create a rule with missing trigger/target/scope | Rejects incomplete rule |
| AUTO-03 | Configure SLA below 1 or above 720 hours | Rejects invalid range |
| AUTO-04 | Configure cooldown below 1 or above 168 hours | Rejects invalid range |
| AUTO-05 | Create a valid rule | Adds a local Sandbox rule; no background scheduler is created |
| AUTO-06 | Disable a rule | Stops future rule matching in Production; Sandbox only toggles local state |
| AUTO-07 | Re-enable a rule | Records a new rule-state event; does not send a notification |
| AUTO-08 | Apply a welfare application trigger | Blocks application submission/review/approval automation while welfare is collection-only |
| AUTO-09 | Open an escalation case | Shows source reference, scope, due date, level, status, and history |
| AUTO-10 | Acknowledge without actor or reason | Rejects action |
| AUTO-11 | Escalate without actor or reason | Rejects action |
| AUTO-12 | Escalate beyond maximum level | Rejects action |
| AUTO-13 | Repeat the same case/rule/level within cooldown | Idempotency prevents duplicate notification |
| AUTO-14 | Pause a case | Requires actor/reason and prevents reminders while paused |
| AUTO-15 | Resolve without actor or reason/evidence outcome | Rejects resolution |
| AUTO-16 | Resolve a tracking case | Closes tracking only; source Governance/Incident/RCA/CAPA remains unchanged |
| AUTO-17 | Attempt out-of-scope recipient or forged client role | Backend denies and records an audit event |
| AUTO-18 | Queue, audit, identity, or source-state service unavailable | Sensitive transitions fail closed; no unlogged delivery or resolution |

หมายเหตุ: AUTO-01 ถึง AUTO-16 เป็นข้อกำหนด/การทดสอบ Sandbox; AUTO-17 ถึง AUTO-18 ต้องทดสอบ Backend, queue, identity, authorization, immutable audit และระบบแจ้งเตือนจริงก่อน Production.


## INT. System Integration & API Readiness Center

| ID | Scenario | Expected result |
|---|---|---|
| INT-01 | Inspect proposed API registry | Every route is clearly marked proposed and not live |
| INT-02 | Run a static contract check | Lists required contract controls without claiming endpoint execution |
| INT-03 | Submit a forged actor or role from Browser | Backend derives identity and authority from trusted session data |
| INT-04 | Submit an out-of-fund or out-of-tambon request | Backend denies access and records a scoped audit event |
| INT-05 | Submit an unknown or malformed payload | Server schema validation rejects it with a stable error code |
| INT-06 | Retry a non-repeatable write with the same idempotency key | Returns the original result without duplicate mutation |
| INT-07 | Update a stale record version | Rejects or requires conflict resolution; no silent overwrite |
| INT-08 | Commit a financial write with a partial failure | Transaction rolls back consistently; ledger remains reconcilable |
| INT-09 | Attempt same-fund duplicate application | Blocks duplicate according to the application policy |
| INT-10 | Detect a cross-fund duplicate | Warns without incorrectly blocking a permitted separate-fund membership |
| INT-11 | Attempt welfare application submit/review/approve | Denies while welfare remains collection-only |
| INT-12 | Attempt self-approval or bypass of dual control | Backend denies according to separation-of-duties and authority matrix |
| INT-13 | Change evidence after request submission | Revalidates source/evidence versions and pauses or rejects stale decision |
| INT-14 | Access a document outside authorized scope or under legal hold | Denies unauthorized access or destructive action |
| INT-15 | Retry notification delivery | Applies outbox idempotency, cooldown, retry, and dead-letter policy |
| INT-16 | Notification recipient is outside fund/tambon scope | Does not deliver; records a security/audit event |
| INT-17 | Restore from backup and execute rollback plan | Demonstrates verified recovery in non-production environment |
| INT-18 | Mark Sandbox checklist items complete | Does not represent live API, database, security, or deployment certification |

หมายเหตุ: INT-01 ถึง INT-02 และ INT-18 เป็นการตรวจ UI/เอกสาร Sandbox; INT-03 ถึง INT-17 ต้องทดสอบกับ Backend และ Staging ที่แยกจาก Production ก่อนอนุมัติใช้งานจริง.


## DBI. Backend & Database Integration Blueprint

| ID | Scenario | Expected result |
|---|---|---|
| DBI-01 | Inspect existing public schema | Uses the observed V67/V70 tables; does not create duplicate domain tables |
| DBI-02 | Map member records | Reuses encrypted/hash identity fields; no national-ID plaintext in logs or new duplicate store |
| DBI-03 | Map funds and member-fund relationships | Preserves central/tambon semantics and relationship identity |
| DBI-04 | Same-fund duplicate application | Server blocks duplicate according to the approved rule |
| DBI-05 | Cross-fund duplicate application | Warns without incorrectly blocking a permitted separate-fund membership |
| DBI-06 | Welfare application command | Server rejects submit/review/approve while welfare is collection-only |
| DBI-07 | Member self-service reads another member ID | Server denies access regardless of client-supplied identifier |
| DBI-08 | Submit forged actor, role, fund or tambon | Server derives identity and scope from trusted records and denies mismatches |
| DBI-09 | Call privileged member-fund correction as non-Admin/inactive Admin | Function denies the operation and leaves relationship unchanged |
| DBI-10 | Call correction with stale expected relationship IDs | Rejects the stale update; no silent overwrite |
| DBI-11 | Correction audit append fails | Entire correction transaction rolls back |
| DBI-12 | Direct client access to portal credentials/sessions/events | RLS explicit-deny policy blocks anon/authenticated access |
| DBI-13 | Member-portal token is expired/revoked/idle | Request is denied; session cannot be reused |
| DBI-14 | Admin-users request has missing/invalid/inactive/non-Admin bearer token | Request is denied before any account mutation |
| DBI-15 | Payment/receipt write is retried with same idempotency key | No duplicate ledger mutation or receipt issuance |
| DBI-16 | Concurrent financial updates use stale version | Conflict is rejected and balances remain reconcilable |
| DBI-17 | Outbox delivery retries or recipient is out of scope | Idempotent retry; out-of-scope delivery is denied and audited |
| DBI-18 | Restore backup containing audit/evidence/legal hold | Verified restore preserves chain, evidence references and active holds |
| DBI-19 | Advisor warns about backup-schema RLS without policies | Backup schema remains unexposed; no permissive policies are added just to clear warning |
| DBI-20 | Leaked-password protection is enabled | Sign-in/reset flows are verified in non-production before approved platform change |
| DBI-21 | Production schema/migration is proposed | Requires reviewed mapping, backup, rollback plan and explicit user approval |
| DBI-22 | Sandbox checklist is marked complete | Does not certify live backend, security, migration, UAT or deployment |

หมายเหตุ: DBI-01 ถึง DBI-02 เป็น read-only discovery; DBI-03 ถึง DBI-22 เป็น acceptance tests ที่ต้องดำเนินการใน non-production ด้วยข้อมูลสังเคราะห์ก่อนเปิดใช้งานจริง. ไม่มีข้อใดอนุญาตให้แก้ Production โดยอัตโนมัติ.


## DBM. Code-to-Schema Mapping Acceptance

| ID | Scenario | Expected result |
|---|---|---|
| DBM-01 | Compare Rebuild V1 with Production V100 source | Rebuild is clearly labelled synthetic and no live integration is claimed |
| DBM-02 | Inspect V67 member projection | Browser receives only approved, purpose-bound member DTO fields; DOB/address/phone are excluded unless specifically authorized |
| DBM-03 | Inspect application list/detail response | Raw `applicant_data` JSONB is never sent in a broad list response |
| DBM-04 | Submit application with missing/forged fund identity | Server rejects; fund is resolved from trusted relational mapping |
| DBM-05 | Submit same-member/same-fund concurrent applications | Exactly one active application is accepted |
| DBM-06 | Submit cross-fund duplicate | Warning is returned; no cross-fund hard block is applied solely due to the match |
| DBM-07 | Submit welfare application while collection-only | Server denies submit/review/approve even if client calls Edge Function directly |
| DBM-08 | Call application sync entity through an unapproved client | Client/server policy prevents activation until application fund and duplicate rules are implemented |
| DBM-09 | Access document object using an out-of-scope member/application/claim | Storage layer denies access independently of metadata table RLS |
| DBM-10 | Access arbitrary object path in private docs bucket | Requires matching authorized document metadata, scope, purpose and version |
| DBM-11 | Upload unsupported MIME or oversized document | Server/storage policy rejects according to approved limits |
| DBM-12 | Replace/delete document under legal hold | Operation is denied and audited |
| DBM-13 | Retry V70 sync after business write succeeded but ledger finalize failed | Existing operation key is inspected; no duplicate business write occurs |
| DBM-14 | Reuse operation key with changed payload | Server returns conflict and does not mutate business data |
| DBM-15 | Attempt permanent delete of payment, application, claim or expense | Domain command denies; use approved reversal/status transition |
| DBM-16 | Attempt delete of member_fund or beneficiary | Requires explicit authorization, reason, and audit; prefer lifecycle/status/end-date where policy requires |
| DBM-17 | Issue same receipt number in v67_payments | Unique constraint rejects collision |
| DBM-18 | Issue same receipt number in v70_donations | A verified sequence/uniqueness guard must reject collision before production use |
| DBM-19 | Generate receipt numbers across payment and donation sources | Approved group/fund sequence is collision-safe across both domains |
| DBM-20 | Call legacy staff-admin with app_metadata role differing from v67_profiles | New integration uses v67_profiles authority only; legacy function is not used until reconciled |
| DBM-21 | Invoke v67-user-admin with non-Admin/inactive Admin token | Edge Function rejects before privileged Auth/profile operations |
| DBM-22 | Read notification outbox as another recipient | RLS denies recipient data not owned by the current user/member, except explicitly authorized Admin scope |
| DBM-23 | Read audit history as ordinary member/collector | RLS denies broad audit access |
| DBM-24 | Complete code-to-schema checklist | No direct browser PostgREST write path; DTOs, scope, audit and transactional commands are reviewed |


## API. Server-side API Contract & Security Acceptance

| ID | Scenario | Expected result |
|---|---|---|
| API-01 | Inspect proposed route registry | Every route is labelled proposed/inactive; no live endpoint is implied |
| API-02 | Call staff API without bearer token | Returns AUTH_REQUIRED; no data or mutation |
| API-03 | Call staff API with expired/revoked/inactive profile | Rejects before reading protected data or mutating |
| API-04 | Supply forged actor_id, role or tambon_id | Server ignores/rejects client authority fields and derives trusted identity/scope |
| API-05 | Member portal requests another member ID | Session-derived member identity prevails; other-member data is denied |
| API-06 | Request member list | Returns minimal list DTO; excludes national-ID material, full DOB, phone, address, notes and beneficiary bank data |
| API-07 | Request member detail without sensitive-field capability/purpose | Sensitive fields omitted or denied and access is audited |
| API-08 | Request application list | Never returns raw applicant_data JSONB; returns approved list projection only |
| API-09 | Request application detail with unapproved form-template version | Rejects or requires approved template mapping; unknown JSON keys are not exposed |
| API-10 | Submit unknown DTO field or malformed payload | Returns VALIDATION_ERROR/UNKNOWN_FIELD; no partial mutation |
| API-11 | Submit application with browser-forged fund_id | Server resolves fund from trusted mapping or rejects |
| API-12 | Concurrently submit same member/fund active applications | Exactly one command succeeds; other returns DUPLICATE_APPLICATION |
| API-13 | Submit permitted cross-fund duplicate | Returns warning; does not hard-block solely on cross-fund match |
| API-14 | Submit/review/approve welfare application while collection-only | Returns WORKFLOW_DISABLED at server boundary |
| API-15 | Reviewer/Registrar attempts unauthorized final approval | Returns ROLE_FORBIDDEN or SEPARATION_OF_DUTIES |
| API-16 | Submit command with stale expected_version | Returns VERSION_CONFLICT; no silent overwrite |
| API-17 | Retry command_id with identical canonical payload | Returns original result; no duplicate side effect |
| API-18 | Reuse command_id with different payload | Returns IDEMPOTENCY_CONFLICT; no mutation |
| API-19 | Payment/receipt command fails during ledger/audit/outbox write | Entire transaction rolls back or returns a formally recoverable uncertain state; no duplicate receipt |
| API-20 | Retry after uncertain financial outcome | Server reconciles command ledger first; never blindly repeats write |
| API-21 | Issue receipt across payment and donation sources | Approved global sequence scope prevents collision across both sources |
| API-22 | Attempt receipt-number reset without reconciliation approval | Operation is not exposed/allowed |
| API-23 | Correct or void issued payment/receipt | Uses reasoned reversal/void lineage; original history remains immutable |
| API-24 | Request arbitrary Storage path | Denied; API accepts document ID and verifies metadata/parent scope |
| API-25 | Download out-of-scope or legal-hold document | Denied regardless of metadata list visibility |
| API-26 | Upload unsupported MIME, oversized, unscanned or mismatched object | Rejects/quarantines; no trusted document binding is created |
| API-27 | Enqueue notification to out-of-scope recipient | Denied and audited; delivery worker revalidates recipient scope |
| API-28 | Generate report/export with unauthorized columns or unbounded filters | Rejects or redacts; export request and artifact are audited |
| API-29 | Attempt client edit/delete of audit history | Denied; protected mutation fails if audit append cannot be committed |
| API-30 | Complete API readiness checklist while endpoints remain design-only | Does not certify live integration, staging, security or Production readiness |

หมายเหตุ: API-01 และ API-30 เป็นเอกสาร/การตรวจ Sandbox; API-02 ถึง API-29 ต้องทดสอบกับ implementation ใน isolated non-production environment ด้วย synthetic data, negative authorization, concurrency และ failure-injection ก่อนอนุมัติ staging.


## API-MAP. API-to-Database Traceability Acceptance

| ID | Scenario | Expected result |
|---|---|---|
| API-MAP-01 | Review API-to-table mapping | Every API maps only to observed existing objects or is explicitly marked proposed |
| API-MAP-02 | API references an unverified table/view | Implementation is blocked until read-only catalog inspection confirms it |
| API-MAP-03 | API references an existing Edge Function by name only | No route is assumed equivalent without source and authorization review |
| API-MAP-04 | Read overview aggregate | Server applies fund/tambon scope to every contributing domain |
| API-MAP-05 | Read member list | DTO excludes national-ID material, full DOB, phone, address, notes and beneficiary data by default |
| API-MAP-06 | Read member detail outside assigned scope | Returns denial/concealed not-found; no field leakage |
| API-MAP-07 | Read application list | Raw applicant_data JSONB is never exposed |
| API-MAP-08 | Resolve application fund | Uses approved relational mapping; does not trust browser-supplied fund_id |
| API-MAP-09 | Submit same-fund applications concurrently | Exactly one active application succeeds |
| API-MAP-10 | Submit cross-fund duplicate | Warning only; does not hard-block permitted cross-fund application |
| API-MAP-11 | Invoke welfare application command through every write path | All paths reject while collection-only |
| API-MAP-12 | Access private docs object without matching metadata | Storage and API deny access |
| API-MAP-13 | Access matching document with wrong parent scope | Denied even if object path is guessed |
| API-MAP-14 | Download legal-hold document for destructive action | Destructive operation denied and audited |
| API-MAP-15 | Retry V70 sync after uncertain ledger finalization | Operation key and business state reconciled before retry |
| API-MAP-16 | Record payment with concurrent identical idempotency key | One ledger effect and one receipt allocation |
| API-MAP-17 | Record payment with same key but changed payload | IDEMPOTENCY_CONFLICT; no second mutation |
| API-MAP-18 | Issue receipt across payments and donations | Sequence allocator prevents cross-source collision |
| API-MAP-19 | Read notification belonging to another recipient | Denied unless explicit scoped Admin capability and audit |
| API-MAP-20 | Generate report with out-of-scope filter | Rejected or safely redacted; no cross-scope aggregation |
| API-MAP-21 | Admin user mutation through v67-user-admin | Active Admin profile verified server-side; legacy staff-admin authority ignored |
| API-MAP-22 | Attempt to mark mapping complete without testing RLS | Remains unverified; no security certification implied |
| API-MAP-23 | Schema changes after mapping snapshot | Re-run catalog/source inspection and update matrix before implementation |
| API-MAP-24 | Complete mapping review | Design traceability only; does not certify live API, staging or Production readiness |

หมายเหตุ: API-MAP-01 ถึง API-MAP-24 เป็นการตรวจเอกสาร/แผนทดสอบ; การยืนยันพฤติกรรมจริงต้องรันกับ implementation ใน isolated non-production environment.


## SEC. RLS & Edge Function Security Acceptance

| ID | Scenario | Expected result |
|---|---|---|
| SEC-01 | Anonymous caller queries public business tables | No direct table privilege/data exposure |
| SEC-02 | Authenticated user without active v67_profiles | Denied by every staff API and RLS helper |
| SEC-03 | Registrar reads another tambon member | Denied with no metadata/field leakage |
| SEC-04 | Registrar reads application in own tambon | Only approved application DTO fields are returned |
| SEC-05 | Registrar attempts application decision through generic sync | Rejected; only dedicated decision workflow can transition state |
| SEC-06 | Registrar attempts to set application status via generic update | Rejected even if row-level UPDATE scope passes |
| SEC-07 | User submits arbitrary applicant_data keys | Strict original-form field schema rejects unknown/sensitive fields |
| SEC-08 | Treasurer attempts to mark own expense paid/approved | Separation-of-duties rule denies where dual control applies |
| SEC-09 | Treasurer attempts hard-delete expense | Denied; use approved reversal/archive process |
| SEC-10 | Treasurer attempts hard-delete fund | Denied; use deactivation/archive with dependency checks |
| SEC-11 | Admin attempts hard-delete donation/financial history | Denied; use immutable reversal/void lineage |
| SEC-12 | Generic sync updates claim to approved/paid | Rejected; dedicated state transition and independent approval required |
| SEC-13 | Generic sync delete member_fund or beneficiary | Explicitly denied or routed to a purpose-built lifecycle command |
| SEC-14 | Staff reads member DTO | Excludes DOB, phone, address, notes and sensitive beneficiary data unless a specific capability/purpose is granted |
| SEC-15 | User guesses a Storage object path within docs bucket | Denied unless matching document metadata, parent scope and purpose all pass |
| SEC-16 | Treasurer accesses document outside assigned tambon | Denied at Storage object layer, not only metadata table |
| SEC-17 | Upload oversized or unsupported document | Rejected before trusted metadata binding |
| SEC-18 | Upload object with no matching v67_documents row | Remains quarantined/untrusted; no download path granted |
| SEC-19 | Legal-hold document deletion/replacement | Denied and audited |
| SEC-20 | Member login with concurrent failed PIN attempts | Atomic counter and lockout enforce the threshold deterministically |
| SEC-21 | Member login repeatedly from distributed clients | Rate limit and monitoring prevent unbounded PIN guessing |
| SEC-22 | Member session after logout/revocation | Rejected immediately |
| SEC-23 | Member session after 30-minute idle timeout | Rejected and revoked |
| SEC-24 | Member session after 12-hour absolute expiry | Rejected and revoked |
| SEC-25 | Member A requests Member B payment history | Session-derived member identity returns only Member A's records |
| SEC-26 | Staff Registrar uses member portal staff action for another tambon | Denied |
| SEC-27 | v67-user-admin audit append fails | Command does not report unqualified success; recoverable state is visible |
| SEC-28 | v67-user-admin Auth/profile update partially fails | Reconciliation record permits deterministic repair without duplicate account |
| SEC-29 | Two Admins are demoted concurrently leaving zero active Admins | At least one active Admin remains |
| SEC-30 | Legacy staff-admin/admin-users is invoked by a v67-profile Admin with no matching app_metadata role | New system does not depend on legacy authority; legacy route is retired or explicitly isolated |
| SEC-31 | admin-users called without Authorization bearer | Returns 401 despite verify_jwt=false |
| SEC-32 | CORS preflight from unapproved origin | Production allowlist policy is applied; CORS is not treated as authentication |
| SEC-33 | RLS enabled but role uses table owner/service credential | Privileged bypass is explicit, server-only and independently authorization-checked |
| SEC-34 | Security-definer function is invoked by non-Admin | Function body validates active v67_profiles Admin and reason; no bypass |
| SEC-35 | API/RLS tests are performed only as Admin | Test suite remains incomplete; must include every role and four tambon scopes |
| SEC-36 | Static policy inspection is marked as runtime proof | Rejected; negative tests must run in isolated non-production with synthetic users |
| SEC-37 | v70-sync matrix says application entity is absent | Correct matrix to state application is allowlisted, but workflow remains unsafe/incomplete |
| SEC-38 | Release review checks P0 remediation | Rebuild remains blocked until Storage scope, workflow state transitions and financial deletion controls pass |

หมายเหตุ: SEC-01 ถึง SEC-38 เป็น acceptance criteria; ยังไม่ได้รันทดสอบ impersonation/negative access กับบัญชีจริงหรือแก้ policy บน Production.


## P0. Staging remediation implementation acceptance

| ID | Scenario | Expected result |
|---|---|---|
| P0-01 | Create staging project for remediation | Project ref and environment are independently verified; no Production credentials/data are copied |
| P0-02 | Restore schema backup into disposable project | Restore completes and schema/grants/policies are reconciled |
| P0-03 | Create upload intent for in-scope member document | Server derives actor and parent scope; intent is short-lived and single-use |
| P0-04 | Create upload intent for out-of-scope member | Denied before signed upload authorization is issued |
| P0-05 | Upload to guessed or unissued object path | Denied by Storage policy |
| P0-06 | Upload with MIME header inconsistent with file signature | Rejected/quarantined |
| P0-07 | Upload oversized document | Rejected by both bucket and server limits |
| P0-08 | Finalize an object with expired/consumed intent | Denied; no trusted metadata row is created |
| P0-09 | Finalize object against different parent than intent | Denied and security event recorded |
| P0-10 | Download using raw object path instead of document ID | API rejects path-based request |
| P0-11 | Download document belonging to another tambon | Denied at server and Storage layer |
| P0-12 | List bucket objects as Registrar/Auditor | Only explicitly approved list behavior is available; no broad object enumeration |
| P0-13 | Delete/replace legal-hold document | Denied and audited |
| P0-14 | Generic v70-sync application update includes status/decision fields | Rejected before ledger business mutation |
| P0-15 | Direct PostgREST application status update | Denied by database privilege/transition guard |
| P0-16 | Generic v70-sync claim update includes claim_status/approved_at/paid_at | Rejected |
| P0-17 | Direct PostgREST claim workflow update | Denied |
| P0-18 | Generic v70-sync expense update includes status/approved_by/paid_by | Rejected |
| P0-19 | Direct PostgREST expense workflow update | Denied |
| P0-20 | Application decision with wrong role or tambon | Denied; no state or audit inconsistency |
| P0-21 | Requester attempts to approve own application/claim/expense | Denied by separation-of-duties rule |
| P0-22 | Approver attempts payout where independent payer required | Denied |
| P0-23 | Command uses stale expected_version | VERSION_CONFLICT; no partial update |
| P0-24 | Same idempotency key and same canonical payload retried | Original result returned; no duplicate write |
| P0-25 | Same idempotency key reused with changed payload | IDEMPOTENCY_CONFLICT; no write |
| P0-26 | Audit insert fails during workflow transition | State transition rolls back or enters explicitly recoverable command state; never silently succeeds |
| P0-27 | Welfare application submit/review/approve attempted | Server rejects while collection-only flag remains active |
| P0-28 | Admin attempts hard-delete posted expense | Denied; reasoned reversal/archive is available |
| P0-29 | Treasurer attempts hard-delete posted expense | Denied |
| P0-30 | Admin or Treasurer attempts hard-delete fund with dependencies | Denied; deactivate/archive only |
| P0-31 | Admin attempts hard-delete posted donation | Denied; reversal lineage required |
| P0-32 | Direct REST DELETE bypasses Edge Function UI | Denied by effective grants and RLS |
| P0-33 | Reversal is created for a posted payment/expense/donation | Original row remains unchanged and linked reversal is audited |
| P0-34 | Fund is archived while active member/financial references exist | Blocked with dependency report |
| P0-35 | Registrar/treasurer from each tambon attempts cross-tambon object access | All out-of-scope attempts denied |
| P0-36 | Test suite executed only with Admin | Release gate remains incomplete |
| P0-37 | Storage object metadata has no matching document record | Object remains untrusted and cannot be downloaded |
| P0-38 | Bucket MIME/size limits are unset | Release gate fails |
| P0-39 | Security-definer command has default PUBLIC execute or mutable search_path | Release gate fails |
| P0-40 | Restore and rollback rehearsal | Restored isolated project passes schema, authorization, workflow and finance smoke tests |

หมายเหตุ: P0-01 ถึง P0-40 เป็น acceptance criteria สำหรับ isolated staging เท่านั้น ยังไม่ได้รันทดสอบหรือเปลี่ยน Production.
