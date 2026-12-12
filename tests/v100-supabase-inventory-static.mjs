import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../supabase/audit/v100-security-inventory.sql', import.meta.url), 'utf8');
const normalized = sql.replace(/--[^\n]*/g, ' ').replace(/\s+/g, ' ').trim();
assert.match(normalized, /^SELECT\b/i, 'inventory must start with SELECT');
assert.doesNotMatch(normalized, /\b(INSERT|UPDATE|DELETE|MERGE|UPSERT|CREATE|ALTER|DROP|TRUNCATE|GRANT|REVOKE|COMMENT|CALL|DO)\b/i, 'inventory must contain no write/DDL/privilege commands');
assert.match(normalized, /pg_catalog\.pg_class/i, 'must inspect relation RLS metadata');
assert.match(normalized, /pg_catalog\.pg_policies/i, 'must inspect policy definitions');
assert.match(normalized, /information_schema\.role_table_grants/i, 'must inspect table grants');
assert.match(normalized, /prosecdef/i, 'must inventory SECURITY DEFINER routines');
assert.match(normalized, /pg_get_triggerdef/i, 'must inventory triggers');
assert.match(normalized, /storage\.buckets/i, 'must inventory storage bucket metadata');
console.log('V100.27 read-only Supabase security inventory static checks: PASS');
console.log('Limit: validates the SQL text only; it does not connect to or execute against Supabase.');
