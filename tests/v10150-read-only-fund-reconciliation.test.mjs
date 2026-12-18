import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('../docs/v10150-read-only-fund-reconciliation.sql', import.meta.url), 'utf8');
const executable = sql.replace(/--[^\r\n]*/g, '').trim();
const statements = executable.split(';').map(s => s.trim()).filter(Boolean);

assert.equal(statements.length, 5, 'reconciliation script must contain exactly five report statements');
for (const [index, statement] of statements.entries()) {
  assert.match(statement, /^select\b/i, 'statement ' + (index + 1) + ' must be SELECT-only');
  assert.doesNotMatch(statement, /\b(insert|update|delete|merge|truncate|alter|drop|create|grant|revoke|call|do|copy)\b/i,
    'statement ' + (index + 1) + ' must not contain a write, DDL, privilege, or procedural command');
}

for (const table of [
  'v67_funds', 'v67_tambons', 'v67_member_funds', 'v67_payments',
  'v70_donations', 'v67_expenses', 'v67_claims', 'v67_levy_rounds',
  'v67_applications', 'v67_members'
]) {
  assert.match(sql, new RegExp('public\\.' + table + '\\b'), 'report must reference reviewed table ' + table);
}

assert.match(sql, /where fund_id is null/i, 'unassigned fund rows must be reported explicitly');
assert.match(sql, /where x\.tambon_id = t\.id/i, 'application and member counts must remain tambon-scoped');
assert.doesNotMatch(sql, /coalesce\([^\n]*fund_id[^\n]*'F1'/i, 'missing fund IDs must never fall back to F1');

console.log('V101.50 read-only reconciliation SQL guard: PASS');
console.log('Covered: five SELECT statements, no write/DDL commands, reviewed table inventory, null-fund reporting, and no F1 fallback.');
