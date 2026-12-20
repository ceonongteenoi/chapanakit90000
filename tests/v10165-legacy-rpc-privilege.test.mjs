import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync('supabase/migrations/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql', 'utf8');
const workflow = readFileSync('.github/workflows/v101-postgres-rls-runtime.yml', 'utf8');
const sql = readFileSync('tests/postgres/v10165-legacy-rpc-privilege.sql', 'utf8');

test('V101.65 revokes only the legacy six-argument RPC from all API roles', () => {
  assert.match(migration, /revoke\s+all\s+on\s+function\s+public\.v67_admin_correct_member_fund_relationship\s*\(\s*uuid,\s*uuid,\s*uuid,\s*uuid,\s*uuid,\s*text\s*\)\s+from\s+public,\s*anon,\s*authenticated,\s*service_role/is);
  assert.doesNotMatch(migration, /alter\s+default\s+privileges/i);
  assert.doesNotMatch(migration, /v67_admin_correct_member_fund_relationship_v2/i);
});

test('CI reproduces Production default ACL before creating legacy RPC and verifies after V101.65', () => {
  const fixture = workflow.toLowerCase().indexOf('alter default privileges for role postgres in schema public grant execute on functions to service_role;');
  const v10155 = workflow.indexOf('-f /tmp/20261218091500_v10155_admin_member_fund_correction.sql');
  const v10165 = workflow.indexOf('-f /tmp/20261220150000_v10165_revoke_legacy_admin_correction_service_role.sql');
  const verify = workflow.indexOf('-f /tmp/v10165-legacy-rpc-privilege.sql');
  assert.ok(fixture >= 0 && v10155 > fixture, 'default ACL fixture must precede V101.55 function creation');
  assert.ok(v10165 > v10155, 'V101.65 must run after legacy RPC creation');
  assert.ok(verify > v10165, 'catalog assertions must run after V101.65');
  assert.match(workflow, /v10165-legacy-rpc-privilege\.sql/);
});

test('SQL regression verifies fixture, legacy denial and V2 authenticated-only access', () => {
  assert.match(sql, /Test fixture does not reproduce postgres\/public default EXECUTE for service_role/);
  assert.match(sql, /Legacy six-argument RPC remains executable by an API role/);
  assert.match(sql, /V2 RPC has an unexpected API-role EXECUTE grant/);
  assert.match(sql, /PUBLIC unexpectedly retains EXECUTE on legacy RPC/);
  assert.match(sql, /PUBLIC unexpectedly retains EXECUTE on V2 RPC/);
});
