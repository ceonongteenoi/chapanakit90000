# Submitted HTML v3 — Production Integration Gate

วันที่จัดทำ: 17 ธันวาคม 2569

## เป้าหมาย

ไฟล์ HTML ฉบับ 3/2569 ที่ผู้ใช้ส่งมาเป็นต้นแบบ UI และ workflow สำหรับระบบฌาปนกิจ 4 ตำบล ต้องนำ workflow ที่เหมาะสมมาผสานกับ backend ที่มีอยู่ โดยไม่ยกไฟล์ localStorage ขึ้น Production ตรง ๆ และไม่เขียนทับทะเบียน/ธุรกรรมจริง

## ผลตรวจ static inventory ของไฟล์ต้นฉบับ

- 2,110 บรรทัด; inline JavaScript ผ่าน `node --check`
- 79 unique `data-action` handlers, 9 unique `data-input` names, 6 forms
- 91 declared functions
- Local persistence key: `ck4-online-v3`; business state ถูกอ่าน/เขียนผ่าน `localStorage`
- มี `seed()` พร้อมข้อมูลสมาชิกตัวอย่าง และเริ่มต้นฐานข้อมูลจาก seed เมื่อไม่มี state ที่ตรงรุ่น
- มีปุ่ม `reset-data` ที่แทนที่ state ทั้งชุดด้วยข้อมูล seed
- ป้าย “ซิงก์แล้ว” เป็นการอัปเดต UI ในเครื่อง ไม่ใช่หลักฐานว่า server รับข้อมูลสำเร็จ
- มีการอ้างสิทธิ 90,000 บาท ต้องยืนยันกับข้อบังคับ/มติ/แบบสมัครฉบับที่ใช้อยู่ก่อนเผยแพร่

## Inventory ของ workflow

| กลุ่ม | Actions |
|---|---|
| Navigation / UI | `nav`, `toggle-sidebar`, `close-sidebar`, `drawer-close`, `drawer-tab`, `modal-close`, `toggle-sound` |
| ใบสมัคร | `app-edit`, `app-del`, `app-form-reset`, `app-run-one`, `run-auto`, `toggle-auto` |
| ทะเบียนสมาชิก | `open-member`, `member-edit`, `member-del`, `member-card`, `card-face`, `card-print`, `card-zoom-reset`, `card-zoom` |
| ค้นหา/รายการ/มุมมอง | `gs-member`, `gs-page`, `m-sort`, `m-tambon`, `m-clear-filters`, `m-clear-sel`, `m-export`, `save-view-open`, `view-apply`, `view-del` |
| รับชำระ/ใบเสร็จ | `open-pay`, `pay-pick`, `pay-unpick`, `pay-type`, `pay-channel`, `pay-ref`, `pay-submit`, `pay-del`, `pay-receipt`, `member-pay`, `member-pay-item`, `m-bulk-pay` |
| รอบเรียกเก็บ | `open-round-modal`, `round-detail`, `round-cancel`, `round-close`, `rd-collect`, `rd-collect-all`, `rd-tab`, `round-to-claim` |
| เคลม | `claim-advance`, `claim-approve`, `claim-back`, `claim-doc`, `claim-doc-mark`, `claim-msg`, `claim-pay`, `claim-print` |
| เอกสาร/สื่อสาร | `doc-del`, `doc-verify`, `member-msg`, `msg-copy`, `msg-line`, `msg-sms`, `msg-txt`, `portal-msg`, `portal-sample` |
| งานติดตาม | `task-add`, `task-del`, `task-done`, `task-down`, `task-up`, `task-filter`, `task-link` |
| Utility / confirm | `confirm-ok`, `toast-action`, `toast-close`, `reset-data`, `open-pay`, `pay-search`, `pay-member-search`, `pay-ref`, `rd-search`, `global-search`, `m-search` |

รายการข้างต้นเป็น static inventory ของชื่อ action ที่พบใน markup; ต้องเทียบกับ handler จริง, permission, validation และผลลัพธ์ server ก่อนนำมาใช้

## Backend ที่ตรวจพบใน Supabase เดิม

Project ref: `yskgbuytmmwhpdgdvgzz`

- Legacy `public.kv` มี 14 keys; เป็นแหล่งข้อมูลธุรกิจเดิมที่ต้องรักษาและ reconcile
- Normalized tables มีโครงสร้างแล้ว แต่ `v67_members`, `v67_applications`, `v67_payments`, `v67_claims`, `v67_member_funds` และ `v67_member_beneficiaries` ยังว่าง ณ เวลาตรวจ
- `v67_expenses` มี 11 rows, `v67_funds` มี 5 rows, `v67_audit_events` มี 7,719 rows
- ตารางหลักเปิด RLS อยู่ตาม metadata ที่ตรวจ
- Migration history ปัจจุบันมี migration ถึง `20261217074639`; ก่อนเขียน migration ใหม่ต้องตรวจ migration state และ branch status อีกครั้ง
- Supabase branch `main` อยู่ในสถานะ `RUNNING_MIGRATIONS` ณ เวลาตรวจ จึงยังไม่ถือว่า staging branch พร้อมทดสอบ

ตัวเลขเป็น metadata/count เท่านั้น ไม่ใช่การยืนยันความถูกต้องของข้อมูลรายบุคคล

## Mapping และข้อบังคับที่ต้องคงไว้

1. บุคคลหนึ่งคนมีทะเบียนกลางได้หนึ่งรายการ แต่ความเป็นสมาชิกและการเงินแยกตามกองทุน
2. สมัครซ้ำในกองทุนเดียวกันต้องป้องกัน; พบสมาชิก/ใบสมัครในกองทุนอื่นให้แจ้งเตือนและให้เจ้าหน้าที่ตรวจ ไม่ปฏิเสธอัตโนมัติ
3. กองทุนสวัสดิการลาดบัวขาวปัจจุบันเป็นการเก็บเงิน ยังไม่เปิด workflow รับสมัคร/อนุมัติสมาชิกจนกว่าจะมีการยืนยันนโยบายใหม่
4. เลขใบเสร็จต้องแยก series ตามกองทุน/กลุ่ม; เริ่มเลขใหม่ตามที่กำหนดได้เฉพาะ series ใหม่ และห้ามเปลี่ยนเลขประวัติเดิม
5. การอนุมัติ/จ่ายเงินต้องแยกผู้ทำรายการกับผู้อนุมัติ พร้อม audit event ฝั่ง server
6. ห้ามลบธุรกรรมการเงินจริง; ใช้ void/cancel พร้อมเหตุผลและ audit trail
7. ห้ามนำข้อมูล seed/demo จาก HTML หรือ localStorage เข้าฐานข้อมูลจริง

## แผน integration ที่ต้องทำ

- แยก UI components ออกจาก data adapter; ให้ทุก business read/write ผ่าน server-side Edge Function/RPC ที่ตรวจ Auth, role, tambon, fund scope และ audit
- สร้าง DTO mapping จาก HTML model ไปยัง normalized schema; ทำ field-level allowlist และ mask PII
- ทำ dry-run migration จาก legacy KV → normalized tables โดยใช้ source counts/hash, duplicate review และ row-level reconciliation โดยไม่แก้ข้อมูลต้นทาง
- ทำ Staging ที่แยก project จริง; ใช้ synthetic fixtures ที่ไม่มี PII
- ทำ contract tests ครบ 79 actions และ 9 input groups รวม validation, permission-denied, network failure, retry/idempotency, print/export
- ทดสอบ receipt series ต่อกองทุน, duplicate rules, welfare collection-only, finance totals, audit, restore/rollback
- ปิด Production writes จนกว่า atomicity, RLS, authorization, receipt uniqueness และ restore drill จะผ่าน

## Preflight script

ใช้ `node scripts/production-html-preflight.mjs <path-to-html>` เพื่อจับ syntax errors, localStorage persistence, seed/demo path, reset-data action, service-role leakage และข้อความสิทธิ 90,000 บาทก่อนนำ HTML เข้า branch

สคริปต์นี้เป็น static gate ไม่ใช่ security certification และไม่แทนการทดสอบ backend จริง


## ผลทดสอบเพิ่มเติม — handler coverage

ทดสอบไฟล์ HTML ที่ผู้ใช้ส่งด้วย preflight รุ่นปรับปรุง:

- JavaScript syntax: PASS
- Markup actions: 79
- Click switch cases: 79
- Unhandled actions: 0
- Markup inputs: 9
- Input switch cases: 9
- Unhandled inputs: 0
- Production gate: BLOCKED ตามข้อจำกัดด้าน localStorage/seed/reset/สิทธิ 90,000 บาทที่ระบุข้างต้น

ผลนี้ยืนยันเพียงว่า action/input ที่ประกาศใน markup มี case handler รองรับครบ ไม่ได้ยืนยันว่าการทำงานถูกต้องตามธุรกิจหรือปลอดภัยสำหรับธุรกรรมจริง

## สถานะ Supabase ล่าสุดที่ตรวจซ้ำ

- Project health: ACTIVE_HEALTHY
- Migration ledger แสดง migration ล่าสุดถึง `20261217074639`
- Development branch `main` ยังคงรายงาน `MIGRATIONS_FAILED` แม้ project health เป็น ACTIVE_HEALTHY
- ตรวจ Postgres logs ช่วง 24 ชั่วโมงล่าสุด ไม่พบ migration SQL ที่มี severity ERROR; พบ warning เรื่อง BEGIN/COMMIT ซ้อนจาก migration runner และ error หนึ่งรายการจากคำสั่งตรวจสอบ catalog ที่ใช้ `pg_get_functiondef` กับ aggregate โดยไม่ใช่ migration failure
- Supabase issue checks ที่สำเร็จพบคำเตือนเดียว: leaked password protection ปิดอยู่

ข้อสรุป: ยังระบุ migration ใดเป็นต้นเหตุของสถานะ `MIGRATIONS_FAILED` ไม่ได้จากข้อมูลที่เข้าถึงได้ และไม่ควร reset/rebase/merge branch หรือรัน migration ซ้ำโดยเดา


## Mapping เชิงโครงสร้าง: HTML v3 → Supabase normalized schema

การ map นี้เป็นแบบจำลองสำหรับพัฒนา adapter เท่านั้น ไม่ใช่คำสั่ง import และยังไม่อนุญาตให้เขียนข้อมูลจริง

| HTML v3 state | Supabase destination | ข้อกำหนด |
|---|---|---|
| `members[]` | `v67_members` | บุคคลกลาง; เก็บเลขบัตรฉบับเต็มในรูปเข้ารหัส/hash ตามระบบเดิม ไม่ส่งค่าเต็มไป browser |
| สมาชิกในกองทุน | `v67_member_funds` | แยกสถานะ/วันเข้าร่วมตาม fund_id; ห้ามใช้ `member_status` แทนสมาชิกภาพรายกองทุน |
| `members[].heir` | `v67_member_beneficiaries` | แยกผู้รับผลประโยชน์จากข้อมูลบุคคล; เก็บข้อมูลอ่อนไหวแบบเข้ารหัส |
| `payments[]` | `v67_payments` | ต้องกำหนด fund_id, mapping ประเภทเงิน, status, collector และเลขใบเสร็จ; uniqueness ปัจจุบันเป็น global ที่ receipt_no จึงยังไม่รองรับ series ซ้ำข้ามกองทุน |
| `rounds[]` | `v67_levy_rounds` | ต้องผูก fund_id และ claim_id; snapshot ที่ปิดงวดแล้วต้องเก็บ immutable |
| สมาชิกที่ถูกเรียกเก็บในแต่ละรอบ | `v67_levy_items` | หนึ่งแถวต่อสมาชิก/รอบ; ผูก payment_id เมื่อรับชำระ |
| `claims[]` | `v67_claims` | map status และยอดขอ/อนุมัติ/จ่าย; ผู้รับผลประโยชน์ของเคลมใช้ตาราง claim beneficiaries แยก |
| ผู้รับเงินเคลม | `v67_claim_beneficiaries` | แยกจากผู้รับผลประโยชน์ทั่วไป; เก็บข้อมูลบัญชีธนาคารแบบเข้ารหัส |
| `applications[]` | `v67_applications` | applicant_member_id อาจยังไม่มีในช่วงยื่นใบสมัคร; applicant_data ต้องเป็น allowlist และอ่านผ่าน endpoint ที่มี scope เท่านั้น |
| เอกสารในสมาชิก/ใบสมัคร/เคลม | `v67_documents` + Supabase Storage | เก็บเฉพาะ metadata/path ในตาราง; ห้ามเก็บไฟล์ base64 หรือรูปบัตรใน localStorage |
| `fundOpening` | `v67_funds.opening_balance` | แยกยอดตั้งต้นตามกองทุน ไม่ใช่ยอดรวมทุกกลุ่ม |
| `tasks[]` | ยังไม่มี normalized table ที่ตรงกัน | ต้องออกแบบตารางงานติดตามใหม่ หรือเก็บเป็น task เฉพาะผู้ใช้; ห้ามฝังใน member/fund ledger |
| `activity[]` | `v67_audit_events` เฉพาะเหตุการณ์ธุรกิจที่ตรวจสอบได้ | ห้ามนำข้อความ activity จาก browser มาเขียนเป็น audit event ที่เชื่อถือได้; audit ต้องเกิดฝั่ง server |
| `savedViews[]` | preference ต่อผู้ใช้ (อาจ local-only) | ไม่ใช่ข้อมูลธุรกิจ; ต้องแยก namespace ผู้ใช้ |
| `settings` | `v67_app_settings` | เฉพาะค่ากำหนดที่ผ่านการอนุมัติและมี audit; ไม่ย้ายค่าตัวอย่างจาก seed |
