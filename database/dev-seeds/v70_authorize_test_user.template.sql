-- TARGET: Neon Development branch / database chapanakit_dev ONLY.
-- Replace the placeholder with the UUID of a dedicated Supabase Auth test user.
-- Never use a Production operator account UUID.
-- Grant the smallest role and tambon/fund scope required for the test.

BEGIN;

INSERT INTO public.v70_dev_access (user_id, app_role, is_active)
VALUES ('<SUPABASE_TEST_USER_UUID>'::uuid, 'treasurer', true)
ON CONFLICT (user_id) DO UPDATE
SET app_role = EXCLUDED.app_role, is_active = EXCLUDED.is_active;

INSERT INTO public.v70_dev_user_tambon_scopes (user_id, tambon_id)
VALUES ('<SUPABASE_TEST_USER_UUID>'::uuid, '3e49c2f0-a116-408f-82a4-6ad647872819'::uuid)
ON CONFLICT DO NOTHING;

INSERT INTO public.v70_dev_user_fund_scopes (user_id, fund_id)
SELECT '<SUPABASE_TEST_USER_UUID>'::uuid, id
FROM public.v67_funds
WHERE fund_code IN ('V70-TEST-FUND-01', 'V70-TEST-FUND-02', 'V70-TEST-FUND-03')
ON CONFLICT DO NOTHING;

COMMIT;
