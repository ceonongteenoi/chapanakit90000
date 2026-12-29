# V104.09 — Dashboard Aggregate Data Contract Audit

**Status:** source/schema audit only. No runtime behavior or database schema changed.

## Purpose

Before implementing an aggregate RPC, pin each dashboard metric to a canonical source and define the status/channel translation. A server-side aggregate must not invent semantics by counting a partial browser list or by exposing applicant rows.

## Verified canonical sources

| Metric | Canonical source | Contract |
|---|---|---|
| Total applications | `v67_applications.id` | Count rows within the actor's authorized scope. |
| Monthly applications | `v67_applications.created_at` | Use a half-open timestamp range for the selected calendar month; define timezone explicitly. |
| Pending review | `v67_applications.status='submitted'` | This maps to the browser's legacy `pending` status. |
| Returned for correction | `v67_applications.status='under_review'` | The current adapter maps this to legacy `returned`; confirm whether the label is semantically correct before exposing it as a separate KPI. |
| Approved | `v67_applications.status='approved'` | Count canonical approved rows. |
| Draft | `v67_applications.status='draft'` | Count canonical draft rows only if the actor's scope policy permits drafts. |
| Channel breakdown | Currently `applicant_data->>'channel'` | Not a canonical column. The browser adapter defaults missing values to `paper`. Do not add channel aggregation until a normalized source column and all write paths are defined. |

## Important findings

1. `v67_applications` currently has canonical columns including `id`, `application_no`, `applicant_data`, `tambon_id`, `status`, `submitted_at`, `created_at`, and `updated_at`; there is no `channel` column in the audited select contract.
2. The browser adapter derives channel from `applicant_data.channel` and defaults missing values to `paper`. This JSON object also contains applicant PII and is a known plaintext-at-rest blocker. An aggregate must not return or expose the JSON object.
3. Current canonical status translations in the adapter are `submitted -> pending`, `under_review -> returned`, and `cancelled -> withdrawn`. Other canonical statuses are preserved. The browser-only `verified` status is not in the V103.96 canonical status allowlist; do not count it as a database status without a schema-backed source.
4. Dashboard monthly totals currently compare the application's `createdAt` month to the local UI year/month. A new endpoint must use an explicit timezone and month boundary; UTC-vs-local mismatch can change counts near midnight.
5. Executive Center currently groups pending/verified/returned by applicant JSON tambon text. The safe aggregate must instead group by `v67_applications.tambon_id` and join canonical `v67_tambons`.
6. V103.96's list RPC is paginated and therefore cannot be used to calculate complete dashboard totals from its returned `items`.

## V104.10 implementation prerequisites

- Add a dedicated aggregate RPC using `auth.uid()`, active `v67_profiles`, and the same effective authorization policy as the final V67 application SELECT boundary: Admin or Registrar only; Registrar must have `applications.read` and is always scoped to current `tambon_id`; honor current overrides for non-Admin roles.
- Re-authorize on every call, lock the active profile while aggregating, and append allow/deny audit records to a private table.
- Return only aggregate numbers and canonical tambon IDs/names; no applicant names, IDs, phones, DOB, addresses, raw JSON, funds, beneficiaries, or per-application identifiers. The response must contain no per-application identifiers.
- Define exact totals: all, submitted/pending, under_review/returned, approved, rejected, cancelled, and draft. Do not merge draft into pending.
- Define monthly count using an explicit timezone parameter or a server-owned configured timezone. Reject invalid month inputs and cap requested date ranges.
- Do not return channel buckets until a normalized `source_channel` column has a backfill and every application writer (submit, draft, legacy migration, update) populates it using an allowlist. Preserve unknown legacy values as `unknown`, not `paper`, unless a separately approved data migration proves that fallback is correct.
- Executive grouping must use canonical `tambon_id`, never `applicant_data.tambon`.
- Test Admin cross-tambon totals, Registrar current-tambon totals, explicit false permission override, inactive profile, Treasurer/Executive/Auditor denial, reassignment/revocation on replay, zero-row scope, timezone boundaries, and no per-applicant fields.
- Add caller-JWT Edge Function and browser client in separate increments; no direct browser RPC call.

## Release boundary

This audit changes no live Supabase objects, Auth/RLS policies, secrets, production data, Preview deployment, Production deployment, or merge state. The aggregate endpoint remains unavailable until its migration, disposable PostgreSQL tests, Edge handler, browser client, and real Supabase integration are separately validated.
