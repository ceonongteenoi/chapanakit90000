-- v70 preview receipt API access and idempotency hardening.
-- TARGET: Neon Development branch only. Never apply this file to Supabase or Production.
-- This migration is additive except for replacing actor FKs on empty preview receipt tables.

CREATE SEQUENCE IF NOT EXISTS public.v70_receipt_no_seq;
CREATE SEQUENCE IF NOT EXISTS public.v70_journal_no_seq;

ALTER TABLE public.v70_receipt_batches
  ADD COLUMN IF NOT EXISTS idempotency_key uuid;
CREATE UNIQUE INDEX IF NOT EXISTS v70_receipt_batches_idempotency_key_uidx
  ON public.v70_receipt_batches (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Keep development actors isolated from production profile records.
ALTER TABLE public.v70_receipt_batches
  DROP CONSTRAINT IF EXISTS v70_receipt_batches_created_by_fkey;
ALTER TABLE public.v70_receipt_batches
  ADD CONSTRAINT v70_receipt_batches_created_by_fkey
  FOREIGN KEY (created_by) REFERENCES public.v70_dev_access(user_id);
ALTER TABLE public.v70_receipt_batches
  DROP CONSTRAINT IF EXISTS v70_receipt_batches_received_by_fkey;
ALTER TABLE public.v70_receipt_batches
  ADD CONSTRAINT v70_receipt_batches_received_by_fkey
  FOREIGN KEY (received_by) REFERENCES public.v70_dev_access(user_id);
ALTER TABLE public.v70_receipt_batches
  DROP CONSTRAINT IF EXISTS v70_receipt_batches_voided_by_fkey;
ALTER TABLE public.v70_receipt_batches
  ADD CONSTRAINT v70_receipt_batches_voided_by_fkey
  FOREIGN KEY (voided_by) REFERENCES public.v70_dev_access(user_id);

-- Remove any accidental broad grants from the allowlist: the API must only read it.
REVOKE ALL ON public.v70_dev_access FROM v70_api;
GRANT SELECT ON public.v70_dev_access TO v70_api;
REVOKE ALL ON public.v67_profiles FROM v70_api;

-- Read only the minimal fields required to validate synthetic development receipts.
GRANT SELECT (id, member_status) ON public.v67_members TO v70_api;
GRANT SELECT (id, is_active) ON public.v67_funds TO v70_api;
GRANT SELECT (member_id, fund_id, status) ON public.v67_member_funds TO v70_api;
GRANT INSERT ON public.v67_payments TO v70_api;
GRANT UPDATE (payment_status, void_reason, voided_by, voided_at, updated_at) ON public.v67_payments TO v70_api;

GRANT SELECT, INSERT, UPDATE ON public.v70_receipt_batches TO v70_api;
GRANT SELECT, INSERT ON public.v70_receipt_items TO v70_api;
GRANT SELECT, INSERT, UPDATE ON public.v70_journal_entries TO v70_api;
GRANT SELECT, INSERT ON public.v70_journal_lines TO v70_api;
GRANT INSERT ON public.v70_audit_events TO v70_api;
GRANT USAGE, SELECT ON SEQUENCE public.v70_receipt_no_seq TO v70_api;
GRANT USAGE, SELECT ON SEQUENCE public.v70_journal_no_seq TO v70_api;
GRANT USAGE, SELECT ON SEQUENCE public.v70_audit_events_event_id_seq TO v70_api;

-- RLS is enabled on these v70 tables. Explicit preview-service policies are required.
ALTER TABLE public.v70_receipt_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_receipt_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_journal_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.v70_journal_lines ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS v70_api_receipt_batches_access ON public.v70_receipt_batches;
CREATE POLICY v70_api_receipt_batches_access ON public.v70_receipt_batches
  FOR ALL TO v70_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS v70_api_receipt_items_access ON public.v70_receipt_items;
CREATE POLICY v70_api_receipt_items_access ON public.v70_receipt_items
  FOR ALL TO v70_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS v70_api_journal_entries_access ON public.v70_journal_entries;
CREATE POLICY v70_api_journal_entries_access ON public.v70_journal_entries
  FOR ALL TO v70_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS v70_api_journal_lines_access ON public.v70_journal_lines;
CREATE POLICY v70_api_journal_lines_access ON public.v70_journal_lines
  FOR ALL TO v70_api USING (true) WITH CHECK (true);

-- Audit remains append-only for the API.
DROP POLICY IF EXISTS v70_api_audit_insert ON public.v70_audit_events;
CREATE POLICY v70_api_audit_insert ON public.v70_audit_events
  FOR INSERT TO v70_api WITH CHECK (true);

-- Prevent editing receipt allocations once their parent receipt is issued or voided.
CREATE OR REPLACE FUNCTION public.v70_guard_receipt_items()
RETURNS trigger LANGUAGE plpgsql SET search_path=public
AS $$
DECLARE
  v_batch uuid;
  v_status text;
BEGIN
  v_batch := CASE WHEN TG_OP = 'DELETE' THEN OLD.batch_id ELSE NEW.batch_id END;
  SELECT status INTO v_status FROM public.v70_receipt_batches WHERE id = v_batch;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Issued receipt items are immutable; void and reissue instead';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS v70_receipt_items_guard ON public.v70_receipt_items;
CREATE TRIGGER v70_receipt_items_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.v70_receipt_items
  FOR EACH ROW EXECUTE FUNCTION public.v70_guard_receipt_items();

-- Posted journal lines cannot be edited; a void creates a separate reversing journal.
CREATE OR REPLACE FUNCTION public.v70_guard_journal_lines()
RETURNS trigger LANGUAGE plpgsql SET search_path=public
AS $$
DECLARE
  v_entry uuid;
  v_status text;
BEGIN
  v_entry := CASE WHEN TG_OP = 'DELETE' THEN OLD.entry_id ELSE NEW.entry_id END;
  SELECT status INTO v_status FROM public.v70_journal_entries WHERE id = v_entry;
  IF v_status IN ('posted', 'reversed') THEN
    RAISE EXCEPTION 'Posted journal lines are immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS v70_journal_lines_guard ON public.v70_journal_lines;
CREATE TRIGGER v70_journal_lines_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.v70_journal_lines
  FOR EACH ROW EXECUTE FUNCTION public.v70_guard_journal_lines();

COMMENT ON COLUMN public.v70_receipt_batches.idempotency_key IS
  'Client-generated request UUID; prevents duplicate receipt issuance on retries.';

-- A receipt can have at most one reversal journal, even under concurrent void requests.
CREATE UNIQUE INDEX IF NOT EXISTS v70_journal_entries_receipt_void_source_uidx
  ON public.v70_journal_entries (source_type, source_id)
  WHERE source_type = 'receipt_void';

-- Enforce balanced postings in the database, not only in API code.
CREATE OR REPLACE FUNCTION public.v70_guard_journal_posting()
RETURNS trigger LANGUAGE plpgsql SET search_path=public
AS $$
DECLARE
  v_debit numeric;
  v_credit numeric;
  v_lines integer;
BEGIN
  IF NEW.status = 'posted' AND OLD.status IS DISTINCT FROM 'posted' THEN
    SELECT coalesce(sum(debit), 0), coalesce(sum(credit), 0), count(*)
      INTO v_debit, v_credit, v_lines
      FROM public.v70_journal_lines
      WHERE entry_id = NEW.id;
    IF v_lines < 2 OR v_debit <= 0 OR v_debit <> v_credit THEN
      RAISE EXCEPTION 'Journal entry must have at least two lines and balanced debit/credit';
    END IF;
    NEW.posted_at := coalesce(NEW.posted_at, now());
  END IF;
  IF OLD.status = 'posted' AND
     (NEW.description IS DISTINCT FROM OLD.description OR NEW.entry_date IS DISTINCT FROM OLD.entry_date) THEN
    RAISE EXCEPTION 'Posted journal is immutable';
  END IF;
  RETURN NEW;
END
$$;
DROP TRIGGER IF EXISTS v70_journal_posting_guard ON public.v70_journal_entries;
CREATE TRIGGER v70_journal_posting_guard
  BEFORE UPDATE ON public.v70_journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.v70_guard_journal_posting();

-- The status endpoint exposes only aggregate period-close counts.
GRANT SELECT ON public.v70_period_closes TO v70_api;
DROP POLICY IF EXISTS v70_api_period_closes_read ON public.v70_period_closes;
CREATE POLICY v70_api_period_closes_read ON public.v70_period_closes
  FOR SELECT TO v70_api USING (true);

-- Snapshot printable member/fund labels at issue time so historical reprints stay stable.
ALTER TABLE public.v70_receipt_items
  ADD COLUMN IF NOT EXISTS member_name_snapshot text,
  ADD COLUMN IF NOT EXISTS member_code_snapshot text,
  ADD COLUMN IF NOT EXISTS fund_name_snapshot text;

GRANT SELECT (first_name, last_name, full_name, member_code) ON public.v67_members TO v70_api;
GRANT SELECT (name) ON public.v67_funds TO v70_api;
