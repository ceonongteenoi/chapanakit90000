# P2 — Application Read DTO Contract

สถานะ: summary-only Edge Function handler + pure DTO mapper + contract tests; ยังไม่เชื่อม browser และยังไม่ deploy  
Branch: `fix/application-review-minimize-sensitive-fields`  
Production: read-only metadata inspection only; no schema, RLS, Auth, Edge Function or data changes.

## สิ่งที่ตรวจจาก Production metadata

ตรวจเฉพาะ catalog metadata และ policy/grant definitions ไม่อ่านแถวสมาชิก/ใบสมัคร/การเงิน

- `v67_applications` มี `applicant_data jsonb` เป็น payload รวม และมี `tambon_id`, `status`, `application_no`, timestamps, decision fields
- `v67_members` เก็บเลขบัตรใน `id_card_ciphertext`, `id_card_hash`, `id_card_last4`
- `v67_member_beneficiaries` เก็บเลขบัตรผู้รับผลประโยชน์แบบ ciphertext/hash/last4 แยกคอลัมน์
- RLS ปัจจุบัน (ตรวจ catalog ซ้ำ 2026-12-18) ให้ Admin อ่าน application ได้ทุกตำบล และให้ Registrar อ่านได้เมื่อ active profile, มี effective `applications.read=true` และอยู่ตำบลเดียวกัน; Executive/Auditor ไม่มีสิทธิ์ SELECT ตารางใบสมัครโดยตรง
- RLS ปัจจุบันยังคุม row access ไม่ได้ทำ field-level masking ให้ `applicant_data`

## Permission override ที่ตรวจพบ\n\n`private.v67_has_permission(text)` ใช้ active profile ของ `auth.uid()`. สำหรับ non-admin, key ที่มีใน `permission_overrides` override ค่า role default: string `true` ให้สิทธิ์, `false` ปฏิเสธ, ค่าอื่น fail-closed; ถ้าไม่มี key จึงใช้ role defaults. Admin ได้สิทธิ์เสมอตาม helper. SELECT policy ปัจจุบันจำกัด application rows ให้ Admin หรือ Registrar ที่มี effective `applications.read` และอยู่ตำบลเดียวกัน; Executive/Auditor ไม่มี direct SELECT. Review DTO ยังคงจำกัด Admin หรือ Registrar ที่มีสิทธิ์และอยู่ตำบลเดียวกัน.\n\n## DTO ที่เพิ่ม

ไฟล์ `supabase/functions/_shared/application-read-dto.ts` เป็น pure mapper สำหรับ allowlist DTO; Edge Function summary-only เรียกใช้ mapper นี้แล้ว

### Summary DTO

ส่งเฉพาะ metadata ของใบสมัคร:
- id, applicationNo, status
- submittedAt, decidedAt, createdAt, updatedAt
- deliberately omits applicantMemberId, tambonId and decisionNote from the low-privilege summary

ไม่ส่ง `applicant_data`, เลขบัตร, ที่อยู่, โทรศัพท์, OCR หรือไฟล์แนบ

### Review DTO (mapper only; not an enabled endpoint)

- Admin: mapper allows review DTO
- Registrar: mapper requires `applications.read` and same tambon
- Executive/Auditor: the DTO mapper can produce a summary shape, but the current Edge Function does not serve these roles; requests receive 503 until a separately authorized summary path is implemented.
- Other roles: no review DTO

Review DTO mapper allowlists applicant prefix, first/last name, DOB, phone, tambon, address components, nationality, spouse, ID-card expiry and ID-card last four; fund labels; and beneficiary name, relationship, address, age, phone, ID-card last four and pair-applicant flag. Health answers are deliberately excluded from the DTO (including their keys and values), alongside full ID, attachment data URLs, signatures, OCR raw, arbitrary JSON fields and the full `applicant_data` object. This mapper is not an authorization boundary and does not authorize runtime exposure.\n\nRuntime PII review must use a dedicated transaction-safe RPC. The proposed SECURITY DEFINER design must explicitly enforce Admin-or-Registrar authorization, active profile, Registrar effective permission and same-tambon scope because SECURITY DEFINER may bypass ordinary RLS. Executive/Auditor are not currently served by this handler; the current SELECT policy denies them direct application-row access. A separate summary-only endpoint remains future work.

## Summary-only Edge Function (source only)

เพิ่ม `supabase/functions/application-read/index.ts` และ `handler.ts` เป็น endpoint อ่านรายการใบสมัครแบบ metadata เท่านั้น

- รับเฉพาะ POST พร้อม Bearer JWT; ตรวจ token ด้วย `auth.getUser(token)`
- โหลด `v67_profiles` ของผู้ใช้จาก caller-scoped client และตรวจ `is_active=true`
- อนุญาตเฉพาะ app_role: admin และ registrar; Executive/Auditor ได้รับ 503 not-ready เพราะ Production RLS ยังไม่อนุญาต direct SELECT และยังไม่มี summary endpoint แยก
- ใช้ public/anon key + Authorization JWT ของผู้เรียกทุก query; ไม่ใช้ service-role key
- อ่าน `v67_applications` ด้วย projection คงที่ 7 fields และใช้ RLS เป็นตัวกำหนด row/tambon scope
- จำกัดผลลัพธ์สูงสุด 100 รายการ; ไม่รับ filter/query fields จาก client
- ไม่อ่าน `applicant_data` และไม่ส่งข้อมูลส่วนบุคคล
- ส่ง error แบบ generic โดยไม่เผย database detail

ข้อจำกัด: endpoint นี้ยังไม่ถูก deploy และยังไม่ถูกเรียกจาก frontend; การเห็นรายการจริงขึ้นกับ RLS ของ caller token. Review DTO ที่มีข้อมูลส่วนบุคคลยังไม่ถูกเปิดเป็น endpoint.

## CORS and request validation gate

The summary endpoint now fails closed unless `APPLICATION_READ_ALLOWED_ORIGINS` is configured as a non-empty comma-separated list of exact serialized origins.

- Production origins must use HTTPS.
- Plain HTTP is accepted only for local development hosts: `localhost`, `127.0.0.1`, or `[::1]`.
- Entries containing paths, credentials, malformed URLs, empty list items, or non-local HTTP origins invalidate the entire setting and return 503.
- Incoming browser `Origin` must exactly match an allowlisted value; it is never reflected from an untrusted request.
- Requests without an `Origin` may proceed only after the server-side allowlist itself has passed validation; JWT and database authorization remain mandatory.
- Unsupported methods return 405. The public Supabase key may be supplied as either `SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`; the endpoint never accepts or requires a service-role key.
- Configure only the exact origins actually used by the approved environment. Do not add temporary Preview domains by default.
- The endpoint accepts only POST and OPTIONS; malformed JSON returns 400 instead of being silently treated as an empty request.
- CORS is not authentication or authorization. The caller JWT, active profile check, and database RLS remain required.

Before any future deployment, verify `SUPABASE_URL`, one public key variable (`SUPABASE_ANON_KEY` or `SUPABASE_PUBLISHABLE_KEY`), and `APPLICATION_READ_ALLOWED_ORIGINS` in that environment. Never configure a service-role key for this endpoint. Environment values must be set independently per environment and must not be copied into browser code.

## PII read audit gate

ตรวจ Production catalog เพิ่มเมื่อ 2026-12-17:
- `public.v67_audit_events` มี RLS enabled; authenticated มี SELECT only; ไม่พบ INSERT policy
- มี immutable trigger ป้องกัน UPDATE/DELETE
- `private.v67_audit_row()` เป็น SECURITY DEFINER trigger function สำหรับ INSERT/UPDATE/DELETE row events และ hash-chain lock; ไม่ใช่ read-audit API
- ดังนั้นห้ามใช้ row-mutation trigger แทนการบันทึก PII_READ และห้ามให้ browser เขียน audit row โดยตรง

รายละเอียด transaction design, event allowlist, security requirements และ integration-test gates อยู่ใน `docs/P2-PII-READ-AUDIT-GATE.md`. PII review runtime จะยังปิดไว้จนกว่าจะพิสูจน์ได้ว่า authorized read และ hash-chained audit append สำเร็จภายใน transaction boundary ที่ปลอดภัย; หาก audit append ล้มเหลว ต้องไม่ส่ง PII กลับ client.

## ข้อจำกัดที่ต้องปิดก่อนเปิด PII review runtime

1. Mapper นี้ไม่ใช่ authorization boundary; Edge Function ต้องยืนยัน JWT, โหลด active profile จากฐานข้อมูล, ไม่เชื่อ role/permission จาก request body หรือ user_metadata และ query ด้วย caller JWT เพื่อให้ RLS บังคับ row scope
2. RLS Production ปัจจุบันอนุญาต Admin อ่านทุกตำบล และจำกัด Registrar ตามสิทธิ์และตำบล; Executive/Auditor ถูกปฏิเสธ direct SELECT. หากต้องการ summary สำหรับสองบทบาทนี้ ต้องออกแบบ endpoint แยกที่มี projection และ authorization เฉพาะ
3. Form `collect()` ใช้ field keys แบบ dynamic; ต้องทำ schema mapping ที่ตรวจสอบแล้วก่อนเปิด review endpoint
4. Intake ปัจจุบันยังเก็บเลขบัตรเต็มใน `applicant_data`; ห้ามตัดข้อมูลนี้ออกจนกว่าจะมี migration ไป dedicated encrypted columns และ HMAC duplicate index ที่ server-side พร้อม rollback
5. ห้ามใช้ service-role client เพื่อข้าม RLS ใน summary endpoint; ห้ามเชื่อ client-supplied tambon/role.
6. ห้ามนำไฟล์แนบออกจาก JSON จนกว่าจะมี private Storage, signed URL, audit, retention และ rollback plan.
7. ทบทวน permission override semantics รวมถึง allow/deny, inactive profile และการเปลี่ยน role ก่อน runtime authorization.
8. ไม่ส่ง health flags ใน PII review เริ่มต้น เว้นแต่มีเหตุผลการปฏิบัติงานและสิทธิ์ที่แคบชัดเจน.

## Tests and CI

- `tests/application-read-dto.test.ts`: summary allowlist, Admin/Registrar review gates, same-tambon, ID-card last-four masking, omission of attachment/OCR/arbitrary fields, malformed input.
- `tests/application-read-handler.test.ts`: JWT/profile checks, caller JWT/public key, fixed projection, result cap, no PII leakage, generic DB errors, missing/malformed origin allowlist, exact Origin matching, and malformed JSON rejection.
- `tests/v10095-browser-pii-persistence-inventory.test.mjs`: browser PII persistence inventory regression checks.
- `tests/p2-pii-read-audit-gate.test.mjs`: preserves the PII audit design and release-safety requirements.

Earlier CI runs on commit `181ec942e9771303b2983660dce0537a91a59b17` are historical only. The latest source and test changes must pass their own GitHub Actions run before this endpoint can be considered source-verified.

The P2 summary endpoint and PII review DTO remain unwired to the frontend and have not been deployed as an Edge Function. This documentation-only PR does not change the database, deploy the endpoint, create a Preview, or authorize a Production release.
