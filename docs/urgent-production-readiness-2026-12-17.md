# แผนเร่งนำ HTML ฉบับ 3/2569 เข้าระบบ Production

วันที่ตรวจ: 17 ธันวาคม 2569

## ขอบเขต

ไฟล์ HTML ที่ผู้ใช้ส่งมาเป็นต้นแบบหน้าจอและ workflow ของระบบฌาปนกิจสงเคราะห์ 4 ตำบล ฉบับ 3/2569 ไม่ใช่ระบบพร้อม Production

ผลตรวจไฟล์ต้นฉบับ:
- ขนาด 243,605 bytes; HTML 2,110 บรรทัด
- JavaScript inline ผ่าน `node --check`
- พบ `localStorage` 4 จุด และ UI ระบุว่าเป็นข้อมูลเดโม/รีเซ็ตข้อมูลตัวอย่าง
- ไม่พบการเชื่อมต่อ Supabase หรือ `fetch()` ในไฟล์ต้นฉบับ
- พบ data-action 79 ชนิด (121 จุดใน markup) และ data-input 9 ชนิด (17 จุด) ซึ่งต้องทำ action/validation mapping ก่อนย้าย backend
- มี Offline banner และข้อความซิงก์อัตโนมัติ แต่ไม่มี transport/sync implementation จริงในไฟล์ต้นฉบับ
- มีข้อความและ workflow ที่ระบุสิทธิ 90,000 บาทและยอด/วิธีชำระเงิน ต้องตรวจเทียบข้อบังคับและข้อมูลที่ได้รับอนุมัติก่อนเปิดใช้จริง

## ข้อมูล Production ที่ต้องรักษา

จากการอ่าน metadata ของ `public.kv` ใน Supabase Project เดิม:
- members: 460
- pays: 6,712
- apps: 48
- claims: 24
- exps: 22
- funds: 5
- levies: 6
- audit: 155

ห้ามลบ เขียนทับ หรือย้ายข้อมูลจริงจนกว่าจะมี independent backup, mapping, reconciliation และแผน rollback ที่ผ่านการตรวจสอบ

## ลำดับงานก่อน Production

1. เก็บไฟล์ HTML เป็น design/workflow reference ภายในงานพัฒนา ห้ามคัดลอกข้อมูลเดโมเข้า Production
2. ทำ inventory ของทุกหน้าจอ, action, field, validation, print/export และ localStorage key
3. ทำ mapping ระหว่าง workflow กับ schema ปัจจุบัน (legacy KV และ normalized v67/v70) โดยหลีกเลี่ยงการส่ง PII ออกมาจากฐานข้อมูล
4. ออกแบบ adapter/API ฝั่ง server และ authorization/RLS; ห้ามฝัง service-role key ใน browser
5. ทำ migration แบบ idempotent พร้อม dry-run, count/hash reconciliation, duplicate review และ rollback
6. แยก Staging ออกจาก Production และทดสอบด้วยข้อมูลสังเคราะห์ที่ไม่ใช่ข้อมูลสมาชิกจริง
7. ทำ regression, security, accessibility, mobile, print และ finance reconciliation tests
8. เปิด Production หลังผลทดสอบผ่านและมี backup ที่กู้คืนได้

## เกณฑ์ห้ามเปิดใช้

- มี workflow ใดที่ยังบันทึกข้อมูลธุรกิจผ่าน localStorage
- ยังไม่มีการตรวจสิทธิ์ฝั่ง server/RLS สำหรับทุก write
- ยอดสมาชิก/รับเงิน/สมัคร/เคลมไม่ตรงกับต้นทาง
- ยังไม่ได้ตรวจ receipt numbering, fund scoping, audit trail และ duplicate rules
- ยังไม่มี rollback/restore drill ที่ผ่านการทดสอบ

## สถานะ

เอกสารนี้เป็นงานเตรียมความพร้อมแบบ read-only ต่อ Production เท่านั้น ไม่ได้แก้ schema, RLS, Auth, Edge Functions, ข้อมูลจริง, Vercel Preview, Merge หรือ Deploy
