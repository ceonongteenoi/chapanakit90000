# V101.51 — Historical fund seed and import mapping evidence

## Scope and evidence

This note records what the repository's reviewed migrations define. It is not an authoritative register of the owner's current operating funds and must not be used by itself to alter Production records.

Reviewed files on `main`:

- `supabase/migrations/20261129150434_v67_core_schema_and_rls.sql`
- `supabase/migrations/20261129150514_v67_seed_funds_profiles_and_indexes.sql`
- `supabase/migrations/20261129152135_v67_import_synthetic_members_and_payments.sql`
- `supabase/migrations/20261129152303_v67_import_synthetic_applications_and_claims.sql`
- `supabase/migrations/20261129152333_v67_import_synthetic_expenses_and_levy_rounds.sql`

## Repository-defined seed rows

The seed migration conditionally inserts four fund rows, identified by `legacy_id`:

| legacy_id | fund_code | Seed name | tambon mapping | Seed active |
|---|---|---|---|---|
| F1 | CENTRAL | กองทุนกลาง ฌาปนกิจ 4 ตำบล | no tambon; central | true |
| F2 | BAN_LAO | กองทุนเสริม บ้านเหล่า | BAN_LAO | true |
| F3 | NONG_BUA | กองทุนเสริม หนองบัว | NONG_BUA | true |
| F4 | PA_FAEK | กองทุนสวัสดิการ ป่าแฝก-ดอนตาล | PA_FAEK | false |

The seed notes state that opening balances begin at zero pending verification of actual balances. F4's seed note says it is inactive and its opening balance has not been imported.

The reviewed seed migration does not insert a `LAD_BUA_KHAO` fund row. That absence does not prove when or why any such row was later created; it may exist in live data or other migrations not represented by this seed statement.

## Legacy import mapping

The reviewed import migrations map legacy fund labels as follows:

| Legacy value | fund_code |
|---|---|
| F1 | CENTRAL |
| F2 | BAN_LAO |
| F3 | NONG_BUA |
| F4 | PA_FAEK |

The import SQL labels the member/payment migration as a one-time import of synthetic legacy test members and payments. Applications, claims, expenses, and levy rounds are also imported from `public.kv` using these mappings. Levy rounds are assigned to `CENTRAL` in the reviewed migration, independent of a per-row fund identifier.

## What this evidence does not establish

- It does not identify which two funds are the owner's current membership/application funds.
- It does not establish that F1/F2/F3/F4 are all active or valid current operating funds.
- It does not classify `LAD_BUA_KHAO` as collection-only by database evidence alone; that classification comes from the owner's explicit operating instruction.
- It does not establish that existing live fund rows should be renamed, merged, disabled, deleted, or remapped.
- It does not establish which historical transactions should be transferred to a different fund.

## Safe reconciliation requirements

1. Obtain the owner-confirmed three-fund register, including the two membership/application funds and the collection-only welfare fund.
2. Read the live fund inventory and linked record counts using the SELECT-only report in `docs/v10150-read-only-fund-reconciliation.sql`.
3. Review unresolved `fund_id` and `tambon_id` rows separately.
4. Compare historical payment, donation, expense, claim, levy, and membership links against source records.
5. Produce a proposed mapping with evidence and exception rows for owner review.
6. Make no Production changes until the owner explicitly approves the exact mapping and a separately reviewed, reversible migration plan.

## Safety boundary

Documentation only. No SQL was executed. No Production data, schema, RLS, Auth, Storage, or financial records were changed. No Preview, deployment, or merge is included in this work.
