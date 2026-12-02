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


## Technical review findings from v70-neon-preview (2026-12-02)

The following are confirmed from source inspection; they are release blockers, not production changes:

1. **Role/tambon authorization is incomplete.** The preview API checks global role membership and an active development allowlist, but receipt/member/fund operations do not enforce tambon or assigned-fund scope. Do not expose these routes to production users until server-side scope checks are implemented and negative cross-scope tests pass.
2. **Receipt workflow is not integrated into the existing payment UI.** The API exposes issue/get/void actions, but the preview README confirms that the issue/reprint/void workflow is not yet wired into the payment-entry UI.
3. **The preview API writes into the v67 payment table.** This is isolated to Neon Development by its environment guard and preview-only configuration. It must not be pointed at Supabase or Production.
4. **Void/reversal and receipt numbering need database-backed concurrency tests.** The code uses idempotency and a unique reversal-source index; tests must cover concurrent duplicate issue/void requests against a real isolated Development database, not only mocked SQL.
5. **Reprint presentation needs a verified copy/void visual state.** The renderer and sample page exist, but the original supplied receipt artwork must be compared and approved before release.
6. **Automated checks exist but must be observed passing on the exact candidate commit.** The workflow runs syntax checks and unit tests. A source file or workflow definition alone is not evidence that CI passed.

### Required implementation before production review

- Implement server-side scope authorization for every member/fund/receipt action; deny by default when the actor's scope cannot be resolved.
- Connect receipt issue, get/reprint, and void to the UI with explicit confirmation and immutable audit history.
- Add real isolated-Development integration tests for concurrency, transaction rollback, idempotency, void reversal, and accounting balance.
- Verify that reprints are marked `สำเนา`, voided receipts are visibly marked `ยกเลิก`, and historical receipt snapshots remain unchanged.
- Run all tests on the exact release candidate and attach the CI run result to the release PR.

No database migration, deployment, or production data operation was performed as part of this review.
