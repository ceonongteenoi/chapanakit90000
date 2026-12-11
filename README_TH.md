# ฌาปนกิจสงเคราะห์ 4 ตำบล — v70 (Staging / Read-only DB diagnostics)

## ไฟล์หลัก
- `index.html` — พัฒนาต่อยอดจาก v69 โดยรักษาโมดูลเดิมและเพิ่มหน้าตรวจนับตาราง v67 แบบ Read-only
- `supabase/functions/member-portal/index.ts` — Edge Function สำหรับพอร์ทัลสมาชิก
- `supabase/functions/v67-user-admin/index.ts` — Edge Function สำหรับจัดการบัญชีเจ้าหน้าที่
- `sql/v70_hardening_additions.sql` — SQL hardening additions (ต้อง review และทดสอบบน staging ก่อน)
- `sql/v70_reconcile_legacy_data.sql` — ย้ายความสัมพันธ์สมาชิก-กองทุน 591 รายการ, ผู้รับผลประโยชน์ 622 รายการ และเงินบริจาค 5 รายการไปยังโครงสร้างใหม่ โดยไม่ลบข้อมูลต้นทาง

## สิ่งที่เพิ่มใน v70 frontend
1. เปลี่ยนชื่อรุ่นเป็น v70 Admin โดยไม่แทนที่โครงสร้างระบบเดิมด้วยหน้า preview เปล่า
2. เพิ่มหน้าเชื่อมต่อ Supabase ให้แสดงสถานะชัดเจนว่า `public.kv` รุ่นเดิมยังปิดอยู่ และตัวเชื่อม `v67_*` ยังเป็น Read-only
3. เพิ่มปุ่ม “ตรวจนับข้อมูลจริง” ซึ่งอ่านตาราง v67 ที่มีอยู่ผ่าน adapter เดิม แล้วแสดงจำนวนแถวที่บัญชีปัจจุบันมองเห็นได้ภายใต้ RLS โดยไม่แก้ไขฐานข้อมูล
4. แสดงข้อผิดพลาดจาก RLS/สิทธิ์/การเชื่อมต่อ แทนการรายงานว่าสำเร็จลวง
5. รองรับหน้าจอมือถือและเดสก์ท็อปตาม responsive style เดิม

## ขอบเขตที่ยังไม่เปิดใช้งาน
- ยังไม่เปิด CRUD เขียน/แก้ไข/ลบข้อมูลใน `v67_members`, `v67_payments`, `v67_claims` และตารางธุรกรรมอื่น
- ยังไม่เปลี่ยนระบบ `save()` จาก localStorage ไปเป็น normalized tables
- ยังไม่ย้ายข้อมูล legacy `kv` หรือรวมข้อมูลที่จำนวนไม่ตรงกัน
- การตรวจนับจากหน้าเว็บเป็นการทดสอบการอ่านภายใต้ RLS ของบัญชีที่ล็อกอิน ไม่ใช่หลักฐานว่า role/ทุกตำบลผ่านการทดสอบครบ
- ยังไม่ Deploy Edge Functions หรือรัน SQL กับ Production

## การทดสอบที่ทำกับไฟล์ frontend
- ตรวจ syntax ของ inline JavaScript ทั้ง 2 blocks ด้วย `node --check` — ผ่าน
- ตรวจว่าไฟล์ยังคงมี `V67Adapter` และการเรียก Supabase Auth เดิม — ผ่านจาก static inspection
- ยังไม่ได้ทดสอบ HTTP end-to-end, browser E2E, Supabase staging test หรือทดสอบ RLS จริงในรอบนี้

## แนวทางนำขึ้นทดสอบ
1. สำรอง `index.html` ปัจจุบันใน GitHub ก่อน
2. นำ `index.html` ในแพ็กเกจนี้ขึ้น branch ทดสอบก่อน ไม่ควรแทน production ทันที
3. เข้าระบบด้วยบัญชีเจ้าหน้าที่ที่มีสิทธิ์ `backup.manage`
4. เปิดเมนู “เชื่อม Supabase” แล้วกด “ตรวจนับข้อมูลจริง”
5. บันทึกผลจำนวนแถวและข้อผิดพลาด ส่งกลับมาตรวจสอบก่อนออกแบบ CRUD
6. Edge Functions และ SQL ให้ทำตาม checklist แยกบน staging เท่านั้น

## คำเตือน
แพ็กเกจนี้เป็นรุ่น staging สำหรับตรวจความพร้อมและการอ่านข้อมูล ไม่ใช่การรับรองว่าระบบ v70 พร้อมใช้งานจริงครบทุกโมดูล ห้ามรัน SQL ที่เปลี่ยนโครงสร้างหรือ Deploy Edge Functions ไป Production โดยไม่สำรองข้อมูลและตรวจสิทธิ์ก่อน


## ผลตรวจเทียบข้อมูลจริง (อ่านอย่างเดียว ณ 30 พ.ย. 2569)
- สมาชิก: `public.kv` 460 ราย และ `v67_members` 460 ราย; รหัสอ้างอิงตรงกันครบ
- ความสัมพันธ์สมาชิก-กองทุน: legacy 591 รายการ แต่ `v67_member_funds` ยังว่าง — migration เตรียม backfill ครบ 591 รายการ
- ผู้รับผลประโยชน์สมาชิก: legacy 622 รายการ แต่ `v67_member_beneficiaries` ยังว่าง — migration เตรียม backfill 622 รายการ โดยไม่คัดลอกเลขบัตรประชาชนแบบ plaintext
- การชำระ: legacy 3,356 รายการ, `v67_payments` 3,351 รายการ; ที่ขาด 5 รายการเป็นเงินบริจาคที่ไม่มี member_id รวม 21,000 บาท จึงแยกไป `v70_donations` ไม่ยัดใส่ `v67_payments` ซึ่งบังคับ member_id
- Audit: legacy 66 รายการ ขณะที่ normalized audit 3,862 รายการ; ไม่รวม/ไม่ลบ เนื่องจากรูปแบบ hash chain และต้นทางต่างกัน ต้องตรวจสอบเฉพาะทาง

## ลำดับทดสอบ migration
1. สำรองฐานข้อมูลก่อน และตรวจสอบว่า backup เปิดอ่าน/กู้คืนได้
2. ใช้ `sql/v70_reconcile_legacy_data.sql` บนฐานข้อมูลทดสอบก่อนเท่านั้น; สคริปต์มี preflight และ postflight assertions และไม่มีคำสั่งลบข้อมูล
3. จากนั้น deploy `index.html` เพื่อให้ adapter อ่าน `v70_donations` เพิ่มเติม
4. ทดสอบด้วย admin/treasurer/auditor/registrar แยกบทบาทและตรวจ RLS; ห้ามเปิด CRUD เต็มระบบก่อนผ่าน test matrix
5. `public.kv` ยังคงอยู่เป็นแหล่งอ้างอิงเดิม ห้ามลบทิ้งจนกว่าจะผ่าน reconciliation, backup/restore drill และอนุมัติ cutover
6. ต้องรัน migration เพื่อสร้าง `v70_donations` ก่อนใช้ frontend รุ่นที่เพิ่มการอ่านตารางนี้; จำนวนที่แสดงเป็นจำนวนที่บัญชีปัจจุบันอ่านได้ตาม RLS ไม่ใช่ยอดรวมทุกบทบาท

## Neon Development API (Read-only pilot)
- `api/health.js` — ตรวจการเชื่อมต่อฐานข้อมูล Neon
- `api/v1/session.js` — ตรวจ access token กับ Supabase Auth และอ่าน staff profile จาก Neon
- `api/v1/tambons.js` — อ่านรายชื่อตำบลโดยบังคับขอบเขตตาม role/tambon
- `api/_lib/security.js` — shared auth, role checks และ response helpers
- ใช้ `DATABASE_URL` เฉพาะฝั่ง Vercel Function; ห้ามใส่ใน browser หรือ `index.html`
- คง Supabase Auth เดิม และยังไม่ย้ายข้อมูล Production มา Neon
- API ทุก endpoint เป็น GET-only; ยังไม่เปิด CRUD หรือเปลี่ยน frontend adapter
- ดูวิธีตั้งค่าและข้อจำกัดที่ `reports/NEON_API_SETUP_TH.md`
