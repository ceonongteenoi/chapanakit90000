# V92 Supabase Production Schema-Only Inventory

Captured: 2026-12-09
Source: read-only Supabase catalog via `list_tables` on project `yskgbuytmmwhpdgdvgzz`.
Target: Neon `v92-sync-staging` (schema-only reconstruction planning).

## Safety

- This manifest contains catalog metadata only: table/column names, types, nullability/options, defaults, checks, primary keys, and foreign-key definitions.
- No business-row values, member identifiers, financial records, Auth users, or secrets are included.
- This is an inventory reference, not executable DDL and not authorization to copy grants or policies.
- RLS is enabled on every table in the captured Production inventory. The separate V71 SHA-256 policy and ACL manifests remain the authoritative exact policy/grant assertions.

## Inventory (25 public tables)

### `public.kv`

- RLS enabled: yes
- Columns:
  - `key` — text
  - `data` — jsonb
  - `rev` — integer; default: `1`; check: `rev > 0`
  - `updated_by` — uuid (nullable)
  - `updated_at` — timestamp with time zone; default: `now()`
- Primary key: `key`
- Foreign keys:
  - `kv_updated_by_fkey`: `updated_by` → `auth.users` (`id`)

### `public.v67_app_settings`

- RLS enabled: yes
- Columns:
  - `setting_key` — text
  - `setting_value` — jsonb; default: `'{}'::jsonb`
  - `updated_by` — uuid (nullable)
  - `updated_at` — timestamp with time zone; default: `now()`
- Primary key: `setting_key`
- Foreign keys:
  - `v67_app_settings_updated_by_fkey`: `updated_by` → `auth.users` (`id`)

### `public.v67_applications`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `application_no` — text (nullable, unique)
  - `applicant_member_id` — uuid (nullable)
  - `applicant_data` — jsonb; default: `'{}'::jsonb`
  - `tambon_id` — uuid (nullable)
  - `status` — text; default: `'draft'::text`; check: `status = ANY (ARRAY['draft'::text, 'submitted'::text, 'under_review'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])`
  - `submitted_at` — timestamp with time zone (nullable)
  - `decided_at` — timestamp with time zone (nullable)
  - `decision_note` — text (nullable)
  - `created_by` — uuid (nullable)
  - `updated_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_documents_application_id_fkey`: `application_id` → `public.v67_applications` (`id`)
  - `v67_applications_applicant_member_id_fkey`: `applicant_member_id` → `public.v67_members` (`id`)
  - `v67_applications_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_applications_created_by_fkey`: `created_by` → `auth.users` (`id`)
  - `v67_applications_updated_by_fkey`: `updated_by` → `auth.users` (`id`)

### `public.v67_approval_requests`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `entity_type` — text; check: `entity_type = ANY (ARRAY['application'::text, 'claim'::text, 'expense'::text, 'payment_void'::text, 'member_change'::text])`
  - `entity_id` — uuid
  - `action` — text
  - `status` — text; default: `'pending'::text`; check: `status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text])`
  - `requested_by` — uuid (nullable)
  - `assigned_to` — uuid (nullable)
  - `decided_by` — uuid (nullable)
  - `decision_note` — text (nullable)
  - `requested_at` — timestamp with time zone; default: `now()`
  - `decided_at` — timestamp with time zone (nullable)
- Primary key: `id`
- Foreign keys:
  - `v67_approval_requests_assigned_to_fkey`: `assigned_to` → `auth.users` (`id`)
  - `v67_approval_requests_requested_by_fkey`: `requested_by` → `auth.users` (`id`)
  - `v67_approval_requests_decided_by_fkey`: `decided_by` → `auth.users` (`id`)

### `public.v67_audit_events`

- RLS enabled: yes
- Columns:
  - `id` — bigint (identity)
  - `event_at` — timestamp with time zone; default: `now()`
  - `actor_id` — uuid (nullable)
  - `actor_role` — text (nullable)
  - `action` — text
  - `entity_type` — text
  - `entity_id` — text (nullable)
  - `tambon_id` — uuid (nullable)
  - `changed_fields` — ARRAY; default: `'{}'::text[]`
  - `request_id` — text (nullable)
  - `prev_hash` — text (nullable)
  - `event_hash` — text
  - `metadata` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_audit_events_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_audit_events_actor_id_fkey`: `actor_id` → `auth.users` (`id`)

### `public.v67_claim_beneficiaries`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `claim_id` — uuid
  - `full_name` — text
  - `relationship` — text (nullable)
  - `id_card_ciphertext` — bytea (nullable)
  - `id_card_hash` — text (nullable)
  - `phone` — text (nullable)
  - `bank_name` — text (nullable)
  - `bank_account_ciphertext` — bytea (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_claim_beneficiaries_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)

### `public.v67_claims`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `claim_no` — text (nullable, unique)
  - `member_id` — uuid
  - `fund_id` — uuid (nullable)
  - `tambon_id` — uuid (nullable)
  - `death_date` — date
  - `cause_code` — text (nullable)
  - `requested_amount` — numeric; default: `0`; check: `requested_amount >= 0::numeric`
  - `approved_amount` — numeric (nullable); check: `approved_amount IS NULL OR approved_amount >= 0::numeric`
  - `claim_status` — text; default: `'submitted'::text`; check: `claim_status = ANY (ARRAY['draft'::text, 'submitted'::text, 'under_review'::text, 'approved'::text, 'rejected'::text, 'paid'::text, 'cancelled'::text])`
  - `submitted_at` — timestamp with time zone (nullable)
  - `approved_at` — timestamp with time zone (nullable)
  - `paid_at` — timestamp with time zone (nullable)
  - `created_by` — uuid (nullable)
  - `updated_by` — uuid (nullable)
  - `notes` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_claims_updated_by_fkey`: `updated_by` → `auth.users` (`id`)
  - `v67_claims_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_claims_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_claims_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_claims_created_by_fkey`: `created_by` → `auth.users` (`id`)
  - `v67_levy_rounds_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_expenses_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_documents_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_claim_beneficiaries_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)

### `public.v67_documents`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `member_id` — uuid (nullable)
  - `application_id` — uuid (nullable)
  - `claim_id` — uuid (nullable)
  - `document_type` — text
  - `storage_bucket` — text; default: `'docs'::text`
  - `storage_path` — text
  - `mime_type` — text (nullable)
  - `file_size` — bigint (nullable); check: `file_size IS NULL OR file_size >= 0`
  - `uploaded_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_documents_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_documents_uploaded_by_fkey`: `uploaded_by` → `auth.users` (`id`)
  - `v67_documents_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_documents_application_id_fkey`: `application_id` → `public.v67_applications` (`id`)

### `public.v67_expenses`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `expense_no` — text (nullable, unique)
  - `fund_id` — uuid (nullable)
  - `claim_id` — uuid (nullable)
  - `amount` — numeric; check: `amount > 0::numeric`
  - `payee` — text (nullable)
  - `expense_type` — text (nullable)
  - `expense_date` — date; default: `CURRENT_DATE`
  - `status` — text; default: `'pending'::text`; check: `status = ANY (ARRAY['pending'::text, 'approved'::text, 'paid'::text, 'rejected'::text, 'voided'::text])`
  - `approved_by` — uuid (nullable)
  - `paid_by` — uuid (nullable)
  - `notes` — text (nullable)
  - `created_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_expenses_paid_by_fkey`: `paid_by` → `auth.users` (`id`)
  - `v67_expenses_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_expenses_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_expenses_approved_by_fkey`: `approved_by` → `auth.users` (`id`)
  - `v67_expenses_created_by_fkey`: `created_by` → `auth.users` (`id`)

### `public.v67_funds`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `fund_code` — text (nullable, unique)
  - `name` — text
  - `tambon_id` — uuid (nullable)
  - `is_central` — boolean; default: `false`
  - `opening_balance` — numeric; default: `0`; check: `opening_balance >= 0::numeric`
  - `is_active` — boolean; default: `true`
  - `notes` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `monthly_contribution` — numeric; default: `0`; check: `monthly_contribution >= 0::numeric`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_expenses_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_funds_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_payments_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_claims_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_levy_rounds_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_member_funds_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v70_donations_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)

### `public.v67_levy_items`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `levy_round_id` — uuid
  - `member_id` — uuid
  - `amount` — numeric; check: `amount >= 0::numeric`
  - `payment_id` — uuid (nullable)
  - `status` — text; default: `'unpaid'::text`; check: `status = ANY (ARRAY['unpaid'::text, 'paid'::text, 'waived'::text])`
- Primary key: `id`
- Foreign keys:
  - `v67_levy_items_payment_id_fkey`: `payment_id` → `public.v67_payments` (`id`)
  - `v67_levy_items_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_levy_items_levy_round_id_fkey`: `levy_round_id` → `public.v67_levy_rounds` (`id`)

### `public.v67_levy_rounds`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `round_no` — text (nullable, unique)
  - `fund_id` — uuid (nullable)
  - `claim_id` — uuid (nullable)
  - `amount_per_member` — numeric; default: `0`; check: `amount_per_member >= 0::numeric`
  - `eligible_member_count` — integer; default: `0`; check: `eligible_member_count >= 0`
  - `status` — text; default: `'draft'::text`; check: `status = ANY (ARRAY['draft'::text, 'issued'::text, 'closed'::text, 'cancelled'::text])`
  - `issued_at` — timestamp with time zone (nullable)
  - `due_at` — date (nullable)
  - `notes` — text (nullable)
  - `created_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_levy_rounds_created_by_fkey`: `created_by` → `auth.users` (`id`)
  - `v67_levy_rounds_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)
  - `v67_levy_rounds_claim_id_fkey`: `claim_id` → `public.v67_claims` (`id`)
  - `v67_levy_items_levy_round_id_fkey`: `levy_round_id` → `public.v67_levy_rounds` (`id`)

### `public.v67_member_beneficiaries`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `member_id` — uuid
  - `full_name` — text
  - `relationship` — text (nullable)
  - `phone` — text (nullable)
  - `age` — integer (nullable); check: `age IS NULL OR age >= 0 AND age <= 120`
  - `id_card_ciphertext` — bytea (nullable)
  - `id_card_hash` — text (nullable)
  - `id_card_last4` — character (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `legacy_source_key` — text (nullable)
- Primary key: `id`
- Foreign keys:
  - `v67_member_beneficiaries_member_id_fkey`: `member_id` → `public.v67_members` (`id`)

### `public.v67_member_funds`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `member_id` — uuid
  - `fund_id` — uuid
  - `status` — text; default: `'active'::text`; check: `status = ANY (ARRAY['active'::text, 'inactive'::text, 'ended'::text])`
  - `joined_at` — date (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_member_funds_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_funds_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)

### `public.v67_member_portal_credentials`

- RLS enabled: yes
- Columns:
  - `member_id` — uuid
  - `pin_salt` — text
  - `pin_hash` — text
  - `iterations` — integer; default: `310000`; check: `iterations >= 100000 AND iterations <= 1000000`
  - `failed_attempts` — integer; default: `0`; check: `failed_attempts >= 0 AND failed_attempts <= 5`
  - `locked_until` — timestamp with time zone (nullable)
  - `pin_updated_at` — timestamp with time zone; default: `now()`
  - `last_login_at` — timestamp with time zone (nullable)
  - `created_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `member_id`
- Foreign keys:
  - `v67_member_portal_credentials_created_by_fkey`: `created_by` → `auth.users` (`id`)
  - `v67_member_portal_credentials_member_id_fkey`: `member_id` → `public.v67_members` (`id`)

### `public.v67_member_portal_events`

- RLS enabled: yes
- Columns:
  - `id` — bigint (identity)
  - `event_at` — timestamp with time zone; default: `now()`
  - `action` — text
  - `member_id` — uuid (nullable)
  - `member_code` — text (nullable)
  - `actor_id` — uuid (nullable)
  - `metadata` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_member_portal_events_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_portal_events_actor_id_fkey`: `actor_id` → `auth.users` (`id`)

### `public.v67_member_portal_sessions`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `member_id` — uuid
  - `token_hash` — text (unique)
  - `expires_at` — timestamp with time zone
  - `last_seen_at` — timestamp with time zone; default: `now()`
  - `revoked_at` — timestamp with time zone (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_member_portal_sessions_member_id_fkey`: `member_id` → `public.v67_members` (`id`)

### `public.v67_member_requests`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `member_id` — uuid
  - `request_type` — text
  - `request_data` — jsonb; default: `'{}'::jsonb`
  - `status` — text; default: `'submitted'::text`; check: `status = ANY (ARRAY['submitted'::text, 'under_review'::text, 'approved'::text, 'rejected'::text, 'closed'::text])`
  - `assigned_to` — uuid (nullable)
  - `decided_by` — uuid (nullable)
  - `decision_note` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_member_requests_decided_by_fkey`: `decided_by` → `auth.users` (`id`)
  - `v67_member_requests_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_requests_assigned_to_fkey`: `assigned_to` → `auth.users` (`id`)

### `public.v67_members`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `member_code` — text (nullable, unique)
  - `prefix` — text (nullable)
  - `first_name` — text
  - `last_name` — text
  - `full_name` — text (generated, nullable); default: `TRIM(BOTH FROM ((((COALESCE(prefix, ''::text) || ' '::text) || first_name) || ' '::text) || last_name))`
  - `id_card_ciphertext` — bytea (nullable)
  - `id_card_hash` — text (nullable, unique)
  - `id_card_last4` — character (nullable)
  - `date_of_birth` — date (nullable)
  - `phone` — text (nullable)
  - `address` — jsonb; default: `'{}'::jsonb`
  - `tambon_id` — uuid (nullable)
  - `member_status` — text; default: `'pending'::text`; check: `member_status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'deceased'::text, 'archived'::text])`
  - `applied_at` — date (nullable)
  - `coverage_start` — date (nullable)
  - `deceased_at` — date (nullable)
  - `consent_at` — timestamp with time zone (nullable)
  - `notes` — text (nullable)
  - `created_by` — uuid (nullable)
  - `updated_by` — uuid (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_member_funds_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_requests_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_documents_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_levy_items_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_claims_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_payments_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_applications_applicant_member_id_fkey`: `applicant_member_id` → `public.v67_members` (`id`)
  - `v67_profiles_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_members_updated_by_fkey`: `updated_by` → `auth.users` (`id`)
  - `v67_members_created_by_fkey`: `created_by` → `auth.users` (`id`)
  - `v67_members_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_member_portal_credentials_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_beneficiaries_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_notification_outbox_recipient_member_id_fkey`: `recipient_member_id` → `public.v67_members` (`id`)
  - `v67_member_portal_sessions_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_member_portal_events_member_id_fkey`: `member_id` → `public.v67_members` (`id`)

### `public.v67_notification_outbox`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `recipient_user_id` — uuid (nullable)
  - `recipient_member_id` — uuid (nullable)
  - `channel` — text; default: `'in_app'::text`; check: `channel = ANY (ARRAY['in_app'::text, 'email'::text, 'sms'::text, 'line'::text])`
  - `title` — text
  - `body` — text
  - `payload` — jsonb; default: `'{}'::jsonb`
  - `status` — text; default: `'queued'::text`; check: `status = ANY (ARRAY['queued'::text, 'sent'::text, 'failed'::text, 'read'::text])`
  - `scheduled_at` — timestamp with time zone; default: `now()`
  - `sent_at` — timestamp with time zone (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_notification_outbox_recipient_user_id_fkey`: `recipient_user_id` → `auth.users` (`id`)
  - `v67_notification_outbox_recipient_member_id_fkey`: `recipient_member_id` → `public.v67_members` (`id`)

### `public.v67_payments`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `receipt_no` — text (nullable, unique)
  - `member_id` — uuid
  - `fund_id` — uuid (nullable)
  - `payment_type` — text; check: `payment_type = ANY (ARRAY['entry'::text, 'annual_due'::text, 'levy'::text, 'other'::text])`
  - `payment_period` — text (nullable)
  - `amount` — numeric; check: `amount > 0::numeric`
  - `payment_method` — text (nullable)
  - `payment_status` — text; default: `'paid'::text`; check: `payment_status = ANY (ARRAY['pending'::text, 'paid'::text, 'voided'::text, 'refunded'::text])`
  - `paid_at` — timestamp with time zone (nullable)
  - `collector_id` — uuid (nullable)
  - `voided_at` — timestamp with time zone (nullable)
  - `voided_by` — uuid (nullable)
  - `void_reason` — text (nullable)
  - `notes` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v67_payments_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_levy_items_payment_id_fkey`: `payment_id` → `public.v67_payments` (`id`)
  - `v67_payments_voided_by_fkey`: `voided_by` → `auth.users` (`id`)
  - `v67_payments_collector_id_fkey`: `collector_id` → `auth.users` (`id`)
  - `v67_payments_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)

### `public.v67_profiles`

- RLS enabled: yes
- Columns:
  - `user_id` — uuid
  - `display_name` — text (nullable)
  - `app_role` — text; default: `'member'::text`; check: `app_role = ANY (ARRAY['admin'::text, 'executive'::text, 'treasurer'::text, 'registrar'::text, 'collector'::text, 'auditor'::text, 'member'::text])`
  - `tambon_id` — uuid (nullable)
  - `member_id` — uuid (nullable, unique)
  - `permission_overrides` — jsonb; default: `'{}'::jsonb`; check: `jsonb_typeof(permission_overrides) = 'object'::text`
  - `is_active` — boolean; default: `true`
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
- Primary key: `user_id`
- Foreign keys:
  - `v67_profiles_member_id_fkey`: `member_id` → `public.v67_members` (`id`)
  - `v67_profiles_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_profiles_user_id_fkey`: `user_id` → `auth.users` (`id`)

### `public.v67_tambons`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `code` — text (unique)
  - `name` — text (unique)
  - `active` — boolean; default: `true`
  - `created_at` — timestamp with time zone; default: `now()`
- Primary key: `id`
- Foreign keys:
  - `v67_applications_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_audit_events_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_claims_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_members_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_profiles_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)
  - `v67_funds_tambon_id_fkey`: `tambon_id` → `public.v67_tambons` (`id`)

### `public.v70_donations`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `legacy_id` — text (nullable, unique)
  - `receipt_no` — text (nullable)
  - `legacy_member_id` — text (nullable)
  - `fund_id` — uuid (nullable)
  - `donation_date` — date
  - `amount` — numeric; check: `amount >= 0::numeric`
  - `payment_method` — text (nullable)
  - `payment_status` — text; default: `'paid'::text`
  - `collector_name` — text (nullable)
  - `notes` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `legacy_meta` — jsonb; default: `'{}'::jsonb`
- Primary key: `id`
- Foreign keys:
  - `v70_donations_fund_id_fkey`: `fund_id` → `public.v67_funds` (`id`)

### `public.v70_sync_operations`

- RLS enabled: yes
- Columns:
  - `id` — uuid; default: `gen_random_uuid()`
  - `user_id` — uuid
  - `operation_key` — text; check: `char_length(operation_key) >= 8 AND char_length(operation_key) <= 128`
  - `entity_type` — text; check: `entity_type = ANY (ARRAY['member'::text, 'payment'::text, 'expense'::text, 'claim'::text, 'member_fund'::text, 'beneficiary'::text, 'donation'::text])`
  - `operation_type` — text; check: `operation_type = ANY (ARRAY['insert'::text, 'update'::text, 'delete'::text])`
  - `entity_id` — uuid (nullable)
  - `payload_hash` — text; check: `payload_hash ~ '^[0-9a-f]{64}$'::text`
  - `status` — text; default: `'pending'::text`; check: `status = ANY (ARRAY['pending'::text, 'completed'::text, 'failed'::text])`
  - `response` — jsonb (nullable)
  - `error_code` — text (nullable)
  - `created_at` — timestamp with time zone; default: `now()`
  - `updated_at` — timestamp with time zone; default: `now()`
  - `completed_at` — timestamp with time zone (nullable)
  - `expires_at` — timestamp with time zone; default: `(now() + '30 days'::interval)`
- Primary key: `id`
- Foreign keys:
  - `v70_sync_operations_user_id_fkey`: `user_id` → `auth.users` (`id`)

## Next gates

1. Compare this inventory to the target Neon branch before any DDL.
2. Reconstruct Supabase platform dependencies (`auth.users`, `auth.uid()`, `private` helpers, extensions) in an isolated test harness; do not imitate them with permissive stubs.
3. Recreate schema, indexes, constraints, triggers, and policies from reviewed migration/catalog sources.
4. Run the exact V71 policy and ACL parity manifests in a compatible staging database.
5. Run behavioral tests for all seven roles and four tambons.

Do not use this file to seed real Production data.