import test from 'node:test';
import assert from 'node:assert/strict';

const PRODUCTION_PROJECT_REF = 'yskgbuytmmwhpdgdvgzz';

function validateNonProductionTarget(env) {
  if (env.ALLOW_NONPROD_HTTP_TESTS !== 'true') throw new Error('explicit_opt_in_required');
  if (!env.SUPABASE_PROJECT_REF) throw new Error('project_ref_required');
  if (env.SUPABASE_PROJECT_REF === PRODUCTION_PROJECT_REF) throw new Error('production_project_forbidden');
  if (!/^[a-z0-9]{20}$/.test(env.SUPABASE_PROJECT_REF)) throw new Error('invalid_project_ref');
  if (!env.SUPABASE_URL) throw new Error('supabase_url_required');
  const url = new URL(env.SUPABASE_URL);
  if (url.protocol !== 'https:') throw new Error('https_required');
  const match = url.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/);
  if (!match || match[1] !== env.SUPABASE_PROJECT_REF) throw new Error('project_ref_host_mismatch');
  return true;
}

test('refuses to run without explicit opt-in', () => {
  assert.throws(() => validateNonProductionTarget({}), /explicit_opt_in_required/);
});

test('refuses the known Production project even with opt-in', () => {
  assert.throws(() => validateNonProductionTarget({
    ALLOW_NONPROD_HTTP_TESTS: 'true',
    SUPABASE_PROJECT_REF: PRODUCTION_PROJECT_REF,
    SUPABASE_URL: `https://${PRODUCTION_PROJECT_REF}.supabase.co`,
  }), /production_project_forbidden/);
});

test('requires URL host to match isolated project ref', () => {
  assert.throws(() => validateNonProductionTarget({
    ALLOW_NONPROD_HTTP_TESTS: 'true',
    SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
    SUPABASE_URL: 'https://zyxwvutsrqponmlkjihg.supabase.co',
  }), /project_ref_host_mismatch/);
});

test('rejects non-HTTPS and non-Supabase hosts', () => {
  assert.throws(() => validateNonProductionTarget({
    ALLOW_NONPROD_HTTP_TESTS: 'true',
    SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
    SUPABASE_URL: 'http://abcdefghijklmnopqrst.supabase.co',
  }), /https_required/);
  assert.throws(() => validateNonProductionTarget({
    ALLOW_NONPROD_HTTP_TESTS: 'true',
    SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
    SUPABASE_URL: 'https://example.com',
  }), /project_ref_host_mismatch/);
});

test('accepts only an explicitly opted-in isolated Supabase project', () => {
  assert.equal(validateNonProductionTarget({
    ALLOW_NONPROD_HTTP_TESTS: 'true',
    SUPABASE_PROJECT_REF: 'abcdefghijklmnopqrst',
    SUPABASE_URL: 'https://abcdefghijklmnopqrst.supabase.co',
  }), true);
});
