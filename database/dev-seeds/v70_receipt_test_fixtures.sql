-- Synthetic fixtures for v70 receipt end-to-end tests.
-- TARGET: Neon Development branch / database chapanakit_dev ONLY.
-- Contains no real member data, national-ID values, phone numbers, or addresses.
-- Do not run this file against Supabase Production.

BEGIN;

INSERT INTO public.v67_members
  (id, member_code, first_name, last_name, full_name, member_status, tambon_id)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'V70-TEST-001', 'สมาชิก', 'ทดสอบหนึ่ง', 'สมาชิกทดสอบหนึ่ง', 'active', '3e49c2f0-a116-408f-82a4-6ad647872819'),
  ('11111111-1111-4111-8111-111111111112', 'V70-TEST-002', 'สมาชิก', 'ทดสอบสอง', 'สมาชิกทดสอบสอง', 'active', '3e49c2f0-a116-408f-82a4-6ad647872819')
ON CONFLICT (id) DO UPDATE
SET member_code = EXCLUDED.member_code,
    first_name = EXCLUDED.first_name,
    last_name = EXCLUDED.last_name,
    full_name = EXCLUDED.full_name,
    member_status = 'active',
    tambon_id = EXCLUDED.tambon_id;

INSERT INTO public.v67_funds
  (id, fund_code, name, is_active, is_central)
VALUES
  ('22222222-2222-4222-8222-222222222221', 'V70-TEST-FUND-01', 'กองทุนทดสอบฌาปนกิจ 4 ตำบล', true, true),
  ('22222222-2222-4222-8222-222222222222', 'V70-TEST-FUND-02', 'กองทุนทดสอบสวัสดิการชุมชน', true, true),
  ('22222222-2222-4222-8222-222222222223', 'V70-TEST-FUND-03', 'กองทุนทดสอบช่วยเหลือสมาชิก', true, true)
ON CONFLICT (id) DO UPDATE
SET fund_code = EXCLUDED.fund_code,
    name = EXCLUDED.name,
    is_active = true;

INSERT INTO public.v67_member_funds (member_id, fund_id, status, joined_at)
VALUES
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222221', 'active', current_date),
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', 'active', current_date),
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222223', 'active', current_date),
  ('11111111-1111-4111-8111-111111111112', '22222222-2222-4222-8222-222222222221', 'active', current_date),
  ('11111111-1111-4111-8111-111111111112', '22222222-2222-4222-8222-222222222222', 'active', current_date)
ON CONFLICT (member_id, fund_id) DO UPDATE SET status = 'active';

COMMIT;

-- After creating a dedicated Supabase Auth test user, authorize that Auth UUID separately:
-- INSERT INTO public.v70_dev_access (user_id, app_role, is_active)
-- VALUES ('<SUPABASE_TEST_USER_UUID>', 'treasurer', true)
-- ON CONFLICT (user_id) DO UPDATE
-- SET app_role = EXCLUDED.app_role, is_active = EXCLUDED.is_active;
-- Grant only the intended test scope (both sample members belong to BAN_LAO):
-- INSERT INTO public.v70_dev_user_tambon_scopes (user_id, tambon_id)
-- VALUES ('<SUPABASE_TEST_USER_UUID>', '3e49c2f0-a116-408f-82a4-6ad647872819')
-- ON CONFLICT DO NOTHING;
-- INSERT INTO public.v70_dev_user_fund_scopes (user_id, fund_id)
-- SELECT '<SUPABASE_TEST_USER_UUID>', id FROM public.v67_funds
-- WHERE fund_code IN ('V70-TEST-FUND-01','V70-TEST-FUND-02','V70-TEST-FUND-03')
-- ON CONFLICT DO NOTHING;
