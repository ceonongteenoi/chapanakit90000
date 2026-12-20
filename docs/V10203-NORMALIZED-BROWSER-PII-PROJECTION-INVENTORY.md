# V102.03 — Normalized Browser PII Projection Inventory

สถานะ: source audit / regression baseline only  
ฐานตรวจ: `main`  
Runtime changes: none  
Supabase schema / RLS / Auth / Edge Function / data changes: none  
Preview / Merge / Deploy: none

## Finding

การตรวจ `V67Adapter.load()` เพิ่มเติมยืนยันว่า browser projection มีข้อมูลส่วนบุคคลมากกว่า application payload เพียงจุดเดียว โดยเลือกข้อมูลต่อไปนี้จาก normalized tables:

| Table | Fields returned to browser | Risk |
|---|---|---|
| `v67_members` | `phone,address,notes` และข้อมูลชื่อ/วันเกิด/ตำบล | ข้อมูลติดต่อและที่อยู่ถูกส่งเข้า browser state |
| `v67_member_beneficiaries` | `full_name,relationship,phone,age,id_card_last4` | ข้อมูลผู้รับผลประโยชน์และข้อมูลติดต่อ |
| `v67_applications` | `applicant_data` JSONB ทั้งก้อน | payload ใบสมัครอาจมีเลขบัตร/ที่อยู่/ผู้รับผลประโยชน์/ข้อมูลอื่น |
| `v67_notification_outbox` | `recipient_user_id,recipient_member_id,title` | recipient identifiers และเนื้อหาการแจ้งเตือน |
| `v67_audit_events` | `actor_id,entity_id,changed_fields` | actor/entity identifiers และรายละเอียด field changes |

The adapter maps these rows into the shared `S` object. The production `save()` guard prevents the normal browser-localStorage save path on the configured Production hosts, so this audit does **not** claim that this specific path persists Production state to localStorage. However, the browser still receives the selected fields, and they remain in client memory/state.

The existing role gate and RLS are not field-level masking. A role permitted to read a row can receive every selected column in that row.

## Required remediation sequence

1. Replace broad table reads with purpose-specific, role-scoped DTOs and fixed field projections.
2. Keep full application PII behind a server-side review endpoint with explicit permission checks and append-only access audit.
3. Define minimized member and beneficiary views separately; do not include phone/address/beneficiary details in generic dashboards unless the workflow requires them.
4. Remove recipient IDs and audit detail from generic client payloads unless required by an authorized admin workflow.
5. Move duplicate identity matching and same-fund atomic duplicate prevention to a server-side transaction; preserve cross-fund warning behavior.
6. Add synthetic Staging tests for each role, tambon, DTO, export, undo, browser storage and audit path before changing the frontend loader.

## Safety boundary

Do not remove columns from the current frontend projection as an isolated hotfix: multiple screens and checks consume `S.members`, `S.apps`, beneficiary and audit data. Do not enable a new role loader or change Production policies until replacement DTOs and all consumers are integrated and tested in an isolated Staging environment.

This inventory is not a security certification and does not change Production.
