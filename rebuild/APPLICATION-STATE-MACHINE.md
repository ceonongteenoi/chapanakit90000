# Application State Machine — Rebuild V1

**Status:** proposed domain contract; not connected to a database and not an authorization policy.
**Environment:** synthetic-data sandbox only.

## 1. States

| State | Meaning | Allowed next states |
|---|---|---|
| draft | เจ้าหน้าที่กำลังจัดทำคำร้อง | submitted, withdrawn |
| submitted | ส่งคำร้องเพื่อเข้าคิวตรวจสอบแล้ว | under_review, withdrawn |
| under_review | เจ้าหน้าที่กำลังตรวจข้อมูลและเอกสาร | returned, pending_decision, withdrawn |
| returned | ส่งกลับให้แก้ไขพร้อมเหตุผล | resubmitted, withdrawn |
| resubmitted | ผู้ยื่นส่งข้อมูลแก้ไขกลับมาแล้ว | under_review, withdrawn |
| pending_decision | ตรวจสอบเบื้องต้นครบ รอผู้มีอำนาจตัดสิน | approved, rejected, returned |
| approved | อนุมัติคำร้องแล้ว | closed (administrative completion only) |
| rejected | ไม่รับคำร้อง พร้อมเหตุผลและผู้ตัดสิน | closed (administrative completion only) |
| withdrawn | ถอนคำร้อง พร้อมผู้ถอนและเหตุผล | closed |
| closed | ปิดงานแล้ว ไม่รับการแก้ไขสถานะทั่วไป | none |

## 2. Transition controls

- Every transition must be checked on the server against actor capability, fund scope, tambon scope, current state, and record version.
- A client-side button or hidden menu is never an authorization control.
- returned and rejected require a non-empty reason.
- approved requires all mandatory checks, required documents, eligibility validation, and duplicate check to have passed.
- pending_decision is a handoff state; reviewer and approver duties should be separable where policy requires.
- A correction after approval/rejection must use a separately authorized amendment/reopen workflow; do not silently rewrite the decision.
- Concurrent submissions must use optimistic version checks and transactional same-fund duplicate enforcement.

## 3. Required audit event

Each accepted transition records an append-only event with:
- application ID and fund ID;
- prior state and next state;
- actor ID and effective capability;
- timestamp from the server;
- reason/comment and checklist result where relevant;
- record version / idempotency key;
- correlation ID for related document or payment actions.

Do not put full identity-card numbers, sensitive documents, or unnecessary personal details in audit text.

## 4. Duplicate policy

- Same person + same fund + active/accepted application: block a new duplicate according to the fund's approved uniqueness rule.
- Possible match in a different fund: warn and route for authorized review; do not auto-block.
- Welfare collection-only fund: application transitions are disabled until the owner separately approves a policy change.

## 5. Sandbox implementation notes

The current UI can demonstrate checklist validation and proposed decisions only. It does not persist a state transition, create an audit event, verify identity, enforce server permissions, or establish legal eligibility. The UI must continue to display the Sandbox warning.

## 6. Acceptance tests before backend enablement

1. Reject a transition not listed in the state table.
2. Reject a transition from a stale record version.
3. Reject returned or rejected without a reason.
4. Reject approved if any required checklist item or document is missing.
5. Reject an actor without the specific capability or fund/tambon scope.
6. Ensure same-fund duplicate attempts are blocked transactionally under concurrent requests.
7. Ensure cross-fund possible matches warn but do not auto-block.
8. Ensure each accepted transition and its audit event commit atomically.
9. Ensure failed transitions do not create partial audit or business records.
