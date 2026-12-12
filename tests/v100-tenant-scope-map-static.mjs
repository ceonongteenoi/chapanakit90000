import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../supabase/audit/v100-tenant-scope-map.sql', import.meta.url), 'utf8');
const normalized = sql.replace(/--.*$/gm, '').trim();
assert.match(normalized, /^SELECT\b/i, 'inventory must begin with SELECT');
assert.doesNotMatch(normalized, /\b(INSERT|UPDATE|DELETE|MERGE|ALTER|CREATE|DROP|TRUNCATE|GRANT|REVOKE|COMMENT)\b/i,
  'inventory must not contain data/schema/privilege mutations');
for (const token of [
  'information_schema.columns',
  'pg_catalog.pg_constraint',
  'v67_profiles',
  'v67_members',
  'v67_funds',
  'v67_tambons',
  'pg_catalog.pg_policies',
  'v67_applications',
  'v67_payments',
  'v67_claims',
  'v67_documents',
  'v70_donations',
  'v70_sync_operations'
]) assert.ok(normalized.includes(token), 'missing scope inventory target: '+token);

console.log('V100.29 tenant-scope inventory static safety: PASS');
console.log('Checks direct tambon columns, FK inheritance graph, profile scope fields and critical-table policy expressions.');
console.log('Static check only: no database connection and no RLS behavior assertion.');
