-- V103.73 SQL runtime assertions against a fixed cross-runtime HMAC test vector.
-- Run only after v10373-signed-application-envelope.sql in disposable PostgreSQL.
-- The fixed clock is fixture-only; Production must use clock_timestamp().
-- All role-boundary assertions run inside one disposable transaction.
begin;

do $valid$
declare
  v_payload constant text := $json${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"beneficiaries":[{"name":"Synthetic Beneficiary"}],"consent":true,"dob":"1970-01-01","first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"AAECAwQFBgcICQoLDA0ODw==","encryptionKeyVersion":"enc-v1","last4":"1568","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1798000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],"issuedAt":1798000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$json$;
  v_signature constant text := '212013fdc789d68a058b8eb2d5938ff0fbf7cfc1e41a1f577f0ea08b7fddc523';
  v_applicant jsonb := '{"first":"Synthetic","last":"Applicant","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}],"consent":true,"readAck":true}'::jsonb;
begin
  if not private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array[
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid,
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid
    ],
    v_applicant,
    1798000000
  ) then
    raise exception 'cross-runtime valid HMAC vector was rejected';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload || ' ',
    v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant, 1798000000
  ) then
    raise exception 'tampered canonical payload was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '44444444-4444-4444-8444-444444444444',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant, 1798000000
  ) then
    raise exception 'actor substitution was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant, 1798000121
  ) then
    raise exception 'expired signed payload was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant || '{"last":"Changed"}'::jsonb,
    1798000000
  ) then
    raise exception 'applicant payload substitution was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '44444444-4444-4444-8444-444444444444',
    '33333333-3333-4333-8333-333333333333',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant, 1798000000
  ) then
    raise exception 'request UUID substitution was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '44444444-4444-4444-8444-444444444444',
    array[
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
    ],
    v_applicant, 1798000000
  ) then
    raise exception 'tambon UUID substitution was accepted';
  end if;

  if private.v10373_verify_submission_envelope(
    v_payload, v_signature, 'sign-v1',
    '11111111-1111-4111-8111-111111111111',
    '22222222-2222-4222-8222-222222222222',
    '33333333-3333-4333-8333-333333333333',
    array['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid],
    v_applicant, 1798000000
  ) then
    raise exception 'fund selection substitution was accepted';
  end if;
end;
$valid$;

set local role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);
select v10373_fixture.submit_gate(
  $json${"actorId":"11111111-1111-4111-8111-111111111111","applicantData":{"beneficiaries":[{"name":"Synthetic Beneficiary"}],"consent":true,"dob":"1970-01-01","first":"Synthetic","last":"Applicant","readAck":true},"applicantPii":{"ciphertextBase64":"AAECAwQFBgcICQoLDA0ODw==","encryptionKeyVersion":"enc-v1","last4":"1568","nonceBase64":"AAECAwQFBgcICQoL"},"expiresAt":1798000120,"fundIds":["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"],"issuedAt":1798000000,"lookupTokens":[{"keyVersion":"lookup-v1","tokenHex":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}],"protocol":"chapanakit.application-submit.v1","requestId":"22222222-2222-4222-8222-222222222222","signingKeyVersion":"sign-v1","tambonId":"33333333-3333-4333-8333-333333333333"}$json$,
  '212013fdc789d68a058b8eb2d5938ff0fbf7cfc1e41a1f577f0ea08b7fddc523',
  'sign-v1',
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  array[
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'::uuid,
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'::uuid
  ],
  '{"first":"Synthetic","last":"Applicant","dob":"1970-01-01","beneficiaries":[{"name":"Synthetic Beneficiary"}],"consent":true,"readAck":true}'::jsonb,
  1798000000
);
reset role;

do $privilege$
begin
  if has_function_privilege('authenticated',
    'private.v10373_verify_submission_envelope(text,text,text,uuid,uuid,uuid,uuid[],jsonb,bigint)','execute') then
    raise exception 'authenticated unexpectedly can execute private verifier';
  end if;
  if has_table_privilege('authenticated','v10373_fixture.signing_keys','select') then
    raise exception 'authenticated unexpectedly can read signing keys';
  end if;
end;
$privilege$;

commit;
