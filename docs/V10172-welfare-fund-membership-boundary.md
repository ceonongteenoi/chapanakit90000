# V101.72 — Collection-only welfare fund versus legacy membership paths

## Scope

Read-only audit of the production fund records and the current `index.html` application/finance paths. This document does not change runtime behavior or classify/migrate any production row.

## Confirmed business boundary

The user-defined rule for this project is that `กองทุนสวัสดิการลาดบัวขาว` is collection-only. It must not accept membership applications, create member-fund relationships, accrue membership entry/annual dues, or enter membership duplicate checks. Collection records must remain separate from member payments.

## Production read-only snapshot (2026-12-19)

The live Supabase project was inspected using SELECT-only queries. Aggregate counts:

| Table | Rows |
|---|---:|
| `v67_funds` | 5 |
| `v67_members` | 0 |
| `v67_member_funds` | 0 |
| `v67_applications` | 0 |
| `v67_payments` | 0 |
| `v67_claims` | 0 |
| `v67_expenses` | 11 |
| `v67_levy_rounds` | 0 |
| `v67_levy_items` | 0 |
| `v70_donations` | 0 |

The five fund rows include:
- `F1 / CENTRAL`: กองทุนกลาง ฌาปนกิจ 4 ตำบล.
- `F2 / BAN_LAO`: กองทุนเสริม บ้านเหล่า.
- `F3 / NONG_BUA`: กองทุนเสริม หนองบัว.
- `F4 / PA_FAEK`: กองทุนสวัสดิการ ป่าแฝก-ดอนตาล (inactive).
- `F5 / LAD_BUA_KHAO`: กองทุนสวัสดิการตำบลลาดบัวขาว (active).

The F5 row currently has legacy metadata values for entry fee 200, annual fee 50, per-death fee 50, intake dates, and age/paired-applicant rules. No member, membership, application, payment, claim, levy, or donation rows currently exist in the inspected tables. Eleven expense rows exist, mapped to F1 (4), F2 (3), and F3 (4). These counts are a snapshot only; they do not establish the correctness of future writes or prove that other legacy sources contain no history.

## Source-level conflicts

1. The `v67_funds` database schema contains `legacy_meta`, and the F5 row has fee/intake metadata. However, `selectByTable.v67_funds` in `index.html` omits `legacy_meta`. The mapper later reads `f.legacy_meta` for fees and intake rules, so the production adapter projection drops those values. The UI's seed data independently hardcodes F5's fee and enrollment rules, which can mask this projection gap in some paths.
2. The member application wizard currently renders every active fund as selectable. F5 is active in the live fund table and is also hardcoded as active in the local seed definition.
3. F5 has dedicated membership/application behavior in source, including `fundRuleSummary`, an official application preview, beneficiary expansion, and legacy benefit evaluation.
4. `fin(m)` builds fund IDs from a member's fund list plus payment history. `finForFund` treats a missing membership row as active. Without an explicit fund classification gate, a member-linked payment for F5 could therefore enter membership arrears calculations.
5. The adapter maps `v70_donations` to payment-like client records with `memberId: null`, which is the appropriate separation direction for collection-only contributions. That alone does not prevent F5 from being selected through the member/application paths.

## Required remediation gates

- Introduce one authoritative, explicit fund-purpose classification (membership/application versus collection-only versus inactive/historical). Do not infer purpose from Thai display names, `legacy_id`, `fund_code`, or `is_active` alone.
- F5 must be rejected by all membership application, member-fund link, membership duplicate, member arrears, and member claim eligibility paths; keep collection records in the separate donations/collection flow.
- Unknown or absent classification must fail closed and be surfaced for administrative review; it must never default to membership.
- Preserve existing F4 inactive/historical semantics and avoid reactivating it as a side effect.
- Add source and behavior tests for F5 exclusion, F1/F2/F3 intended membership scope (after authoritative mapping is confirmed), unknown-fund rejection, and collection-only donation separation.
- Before any schema change, review the exact migration and obtain explicit approval. No Production schema or data write is authorized by this audit.

## Safety / implementation status

- Documentation only.
- No application runtime changes.
- No Supabase schema, migration, RLS, Auth, Storage, RPC, Edge Function, or real-data changes.
- No Preview, Deploy, or Production changes.
- Keep full-table loading in place until fund-purpose classification and finance parity are verified.
