# V99 role and data-access matrix

**Snapshot date:** 2026-12-12  
**Source:** read-only inspection of the active Production database function `private.v67_has_permission(text)` and the current `v67` RLS policies. This document records observed policy behavior; it does not change Production.

## How permission resolution works

1. The caller must have an active row in `public.v67_profiles`.
2. If `permission_overrides` contains the requested key and its value is a boolean, that value replaces the role default. An explicit `false` is a deny; an explicit `true` is a grant.
3. Otherwise the role default below applies.
4. Permission checks do not replace row-level security. RLS still limits which rows a permitted user can read or change.

## Base role permissions

| สิทธิ์ | ผู้ดูแลระบบ | ผู้บริหาร | เหรัญญิก | นายทะเบียน | เจ้าหน้าที่จัดเก็บเงิน | ผู้ตรวจสอบ | สมาชิก |
|---|---:|---:|---:|---:|---:|---:|---:|
| dashboard.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| members.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| members.create | Yes | No | No | Yes | No | No | No |
| members.update | Yes | No | No | Yes | No | No | No |
| applications.read | Yes | Yes | No | Yes | No | Yes | No |
| applications.create | Yes | No | No | Yes | No | No | No |
| applications.update | Yes | No | No | Yes | No | No | No |
| payments.read | Yes | No | Yes | No | Yes | Yes | No |
| payments.create | Yes | No | Yes | No | Yes | No | No |
| payments.update | Yes | No | Yes | No | No | No | No |
| claims.read | Yes | Yes | Yes | No | No | Yes | No |
| claims.create | Yes | No | No | Yes | No | No | No |
| expenses.read | Yes | No | Yes | No | No | Yes | No |
| expenses.create | Yes | No | Yes | No | No | No | No |
| expenses.update | Yes | No | Yes | No | No | No | No |
| funds.read | Yes | No | Yes | No | No | Yes | No |
| reports.read | Yes | Yes | Yes | Yes | Yes | Yes | No |
| audit.read | Yes | Yes | No | No | No | Yes | No |
| approvals.decide | Yes | Yes | No | No | No | No | No |
| approvals.read | Yes | No | Yes | No | No | No | No |
| documents.read | Yes | No | No | Yes | No | No | No |
| documents.create | Yes | No | No | Yes | No | No | No |
| member_portal.read | Yes | No | No | No | No | No | Yes |
| member_requests.create | Yes | No | No | No | No | No | Yes |

**Note:** ฟังก์ชันฐานข้อมูลของผู้ดูแลระบบ (`admin`) คืนค่า `true` for any permission key unless that key has an explicit boolean override. The table shows named permissions observed in the role function, not an exhaustive list of possible future keys.

## Sensitive fields in application reads

| Field | Default visibility | Per-account override |
|---|---|---|
| เลขบัตรประชาชนผู้สมัคร/ผู้รับผลประโยชน์ | ผู้ดูแลระบบและนายทะเบียน | `applications.idcard.read` |
| คำตอบด้านสุขภาพ | ผู้ดูแลระบบเท่านั้น | `applications.health.read` |

The filtered read Edge Function checks the authenticated user's active profile and applies these field-level rules after row access is authorized through RLS. Health permission is independent of the ordinary application-read permission. An explicit boolean override takes precedence over the default.

## Observed row-level scope

- `v67_applications`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ตามนโยบายปัจจุบัน ส่วนผู้มีสิทธิ์อ่านใบสมัครรายอื่นถูกจำกัดตามตำบลในโปรไฟล์ นโยบายเพิ่ม/แก้ไขต้องมีสิทธิ์ใบสมัครที่เกี่ยวข้อง และจำกัดเจ้าหน้าที่ที่ไม่ใช่ผู้ดูแลระบบให้อยู่ในตำบลของตน
- `v67_members`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ ส่วนเจ้าหน้าที่อื่นถูกจำกัดตามตำบล โดยมีช่องทางอ่านข้อมูลสมาชิกของตนเองแยกต่างหาก การลบทำได้เฉพาะผู้ดูแลระบบ
- `v67_funds`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ เหรัญญิกอ่านได้เฉพาะกองทุนที่ไม่ใช่กองทุนส่วนกลางในตำบลเดียวกัน การเขียนทำได้โดยผู้ดูแลระบบหรือเหรัญญิกในตำบลเดียวกันสำหรับกองทุนที่ไม่ใช่ส่วนกลาง
- `v67_member_funds`: ผู้ดูแลระบบ ผู้บริหาร และผู้ตรวจสอบ อ่านข้อมูลข้ามตำบลได้ ส่วนช่องทางอ่านความสัมพันธ์ของสมาชิกเองและเหรัญญิกในตำบลเดียวกันมีข้อจำกัดแยกกัน การเขียนทำได้โดยผู้ดูแลระบบหรือเหรัญญิกในตำบลเดียวกันตามนโยบายปัจจุบัน
- `v67_profiles`: ผู้ใช้สามารถอ่านโปรไฟล์ของตนเองได้ โดยนโยบายปัจจุบันกำหนดให้ผู้ดูแลระบบ/ผู้บริหารอ่านได้ และผู้ดูแลระบบเขียนได้

## Remaining verification before operational use

- [ ] Run the regression script in CI or a local Node environment; the test source is not evidence that tests have passed.
- [ ] Exercise all seven roles against synthetic accounts in an isolated Supabase project.
- [ ] Exercise four distinct tambon profiles and verify cross-tambon SELECT/INSERT/UPDATE denials for non-privileged roles.
- [ ] Verify explicit allow and deny overrides, inactive accounts, and session revocation.
- [ ] Confirm the deployed Edge Function versions match reviewed source before relying on field-level redaction.
- [ ] Keep Production functions and schema unchanged until a separate explicit rollout approval.

## Operational boundary

This matrix is a read-only policy snapshot. No Production rows, RLS policies, Auth settings, database functions, or Edge Functions were changed while preparing it. The corrected `v67-user-admin` and filtered `v67-application-read` source remain Preview-only.
