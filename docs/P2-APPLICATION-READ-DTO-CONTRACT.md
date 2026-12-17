# P2 — Application Read DTO Contract

สถานะ: summary-only Edge Function handler + pure DTO mapper + contract tests; ยังไม่เชื่อม browser และยังไม่ deploy  
Branch: `audit/browser-pii-persistence-inventory`  
Production: read-only metadata inspection only; no schema, RLS, Auth, Edge Function or data changes.

## สิ่งที่ตรวจจาก Production metadata

ตรวจเฉพาะ `information_schema.columns` และ `pg_policies` ไม่อ่านแถวสมาชิก/ใบสมัคร/การเงิน

- `v67_applications` มี `applicant_data jsonb` เป็น payload รวม และมี `tambon_id`, `status`, `application_no`, timestamps, decision fields
- `v67_members` เก็บเลขบัตรใน `id_card_ciphertext`, `id_card_hash`, `id_card_last4`
- `v67_member_beneficiaries` เก็บเลขบัตรผู้รับผลประโยชน์แบบ ciphertext/hash/last4 แยกคอลัมน์
- RLS ปัจจุบันให้ Admin, Executive, Auditor อ่าน application ได้ทั่วระบบ; ผู้มี `applications.read` อ่านได้ใน tambon ของตน
- RLS ปัจจุบันยังคุม row access ไม่ได้ทำ field-level masking ให้ `applicant_data`

## DTO ที่เพิ่ม

ไฟล์ `supabase/functions/_shared/application-read-dto.ts` เป็น pure mapper สำหรับ allowlist DTO; Edge Function summary-only เรียกใช้ mapper นี้แล้ว

### Summary DTO
ส่งเฉพาะ metadata ของใบสมัคร:
- id, applicationNo, status
- submittedAt, decidedAt, createdAt, updatedAt
- deliberately omits applicantMemberId, tambonId and decisionNote from the low-privilege summary

ไม่ส่ง `applicant_data`, เลขบัตร, ที่อยู่, โทรศัพท์, OCR หรือไฟล์แนบ

### Review DTO (จำกัดข้อมูล)
- Admin: ได้ review DTO
- Registrar: ต้องมี `applications.read` และ tambon ตรงกัน
- Executive/Auditor: ได้เพียง summary DTO ใน contract นี้
- บทบาทอื่น: ไม่ได้ review DTO

Review DTO ส่งเฉพาะฟิลด์ที่ระบุใน allowlist: ชื่อ/คำนำหน้า, วันเกิด, โทรศัพท์, tambon, ที่อยู่ประกอบจาก houseNo/moo/soi/road/addr/district/province, กองทุน, health flags, ชื่อ/ความสัมพันธ์/โทรศัพท์ผู้รับผลประโยชน์ (อ่านจาก name/rel/phone) และเลขบัตร 4 หลักท้าย
ไม่ส่งเลขบัตรเต็ม, `card.dataUrl`, `docs[].dataUrl`, OCR raw, arbitrary JSON fields หรือ applicant_data ทั้งก้อน


## Summary-only Edge Function (source only)

เพิ่ม `supabase/functions/application-read/index.ts` และ `handler.ts` เป็น endpoint อ่านรายการใบสมัครแบบ metadata เท่านั้น

- รับเฉพาะ POST พร้อม Bearer JWT; ตรวจ token ด้วย `auth.getUser(token)`
- โหลด `v67_profiles` ของผู้ใช้จาก caller-scoped client และตรวจ `is_active=true`
- อนุญาตเฉพาะ app_role: admin, executive, auditor, registrar
- ใช้ public/anon key + Authorization JWT ของผู้เรียกทุก query; ไม่ใช้ service-role key
- อ่าน `v67_applications` ด้วย projection คงที่ 7 fields และใช้ RLS เป็นตัวกำหนด row/tambon scope
- จำกัดผลลัพธ์สูงสุด 100 รายการ; ไม่รับ filter/query fields จาก client
- ไม่อ่าน `applicant_data` และไม่ส่งข้อมูลส่วนบุคคล
- ส่ง error แบบ generic โดยไม่เผย database detail

ข้อจำกัด: endpoint นี้ยังไม่ถูก deploy และยังไม่ถูกเรียกจาก frontend; การเห็นรายการจริงขึ้นกับ RLS ของ caller token. Review DTO ที่มีข้อมูลส่วนบุคคลยังไม่ถูกเปิดเป็น endpoint เพราะต้องออกแบบ audit event สำหรับการอ่าน PII และตรวจสอบ permission override semantics ก่อน

Production metadata ที่ตรวจเพิ่ม:
- `v67_profiles` มี user_id, app_role, tambon_id, permission_overrides, is_active
- RLS ของ `v67_applications` ให้ admin/executive/auditor อ่านข้ามตำบล; ผู้มี `applications.read` อ่านเฉพาะ tambon ของตน
- RLS ของ `v67_profiles` อนุญาตผู้ใช้เห็นโปรไฟล์ตนเอง
- การตรวจเป็น metadata/policy only; ไม่มีการอ่านแถวใบสมัครหรือข้อมูลสมาชิก และไม่มีการเขียนฐานข้อมูล

## ข้อจำกัดที่ต้องปิดก่อนเปิด PII review runtime

1. Mapper นี้ไม่ใช่ authorization boundary; Edge Function ต้องยืนยัน JWT ด้วย `auth.getUser(token)`, โหลด active profile จากฐานข้อมูล, ไม่เชื่อ role/permission จาก request body หรือ user_metadata และ query ด้วย caller JWT เพื่อให้ RLS บังคับ tambon/row scope
2. RLS Production ปัจจุบันอนุญาต Executive/Auditor อ่านแถว application ทุก tambon; DTO summary ลด PII แต่ต้องทบทวนว่าการเห็น decision_note / application metadata ทั่วระบบเป็นความตั้งใจหรือไม่
3. Form `collect()` ใช้ field keys แบบ dynamic; ต้องทำ schema mapping ที่ตรวจสอบแล้วก่อนเปิด review endpoint เพื่อไม่ให้ชื่อ/ที่อยู่หายจากแบบฟอร์มจริง
4. Intake ปัจจุบันยังเก็บเลขบัตรเต็มใน `applicant_data`; PII detail endpoint ต้องมีสิทธิ์เฉพาะและ audit; การตัดข้อมูลเต็มออกต้องทำหลัง migration ไป dedicated encrypted columns และ HMAC duplicate index ที่ server-side เท่านั้น
5. ห้ามใช้ service-role client เพื่อข้าม RLS ใน endpoint นี้; ห้ามเชื่อ client-supplied tambon/role.
6. ห้ามนำไฟล์แนบออกจาก JSON จนกว่าจะมี private Storage, signed URL, audit, retention และ rollback plan.

## Tests

`tests/application-read-dto.test.ts` covers summary allowlist, Admin/Registrar review gates, same-tambon requirement, ID-card last-four masking, omission of attachment/OCR/arbitrary fields, and malformed input.

DTO contract tests passed locally (5/5). The handler's five security tests also passed locally under Node 22 after separating the Deno.serve entrypoint from the dependency-injected handler. The first GitHub Actions attempt caught that testability issue; the handler was corrected, but a fresh GitHub Actions run has not yet been observed. No frontend wiring, migration, Production Edge Function deployment, Preview, Merge or Production Deploy has occurred.
