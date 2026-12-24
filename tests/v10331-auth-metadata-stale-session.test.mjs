import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/V10331-auth-metadata-stale-session-gates.md', import.meta.url), 'utf8');

test('V103.31 defines canonical profile authorization independent of JWT role claims', () => {
  assert.match(doc, /canonical source for staff role and active state/i);
  assert.match(doc, /JWT role claim, Auth `app_metadata`.*must never independently grant authority/i);
  assert.match(doc, /re-read the canonical active staff profile/i);
});

test('V103.31 requires stale-token denial after downgrade and deactivation', () => {
  assert.match(doc, /Admin profile downgraded to Registrar; old JWT still says Admin\s*\| Deny Admin-only operation/);
  assert.match(doc, /Admin profile deactivated; old JWT still valid\s*\| Deny all staff-only operations/);
  assert.match(doc, /old JWT must fail privileged authorization/i);
});

test('V103.31 treats Auth sync and global sign-out as retryable defense in depth', () => {
  assert.match(doc, /pending_auth_sync/);
  assert.match(doc, /retryable and idempotent/i);
  assert.match(doc, /Global sign-out is defense in depth/i);
});

test('V103.31 blocks release while deployed legacy endpoints trust metadata only', () => {
  assert.match(doc, /Production snapshots recorded `admin-users` v5 and `staff-admin` v3 as active endpoints/);
  assert.match(doc, /GitHub 410 stubs do not retire deployed Supabase Edge Functions/i);
  assert.match(doc, /Legacy endpoint still trusts only Auth metadata\s*\| Release blocker/);
});

test('V103.31 preserves last-Admin protection and explicit Production approval', () => {
  assert.match(doc, /last-active-Admin transaction guard/i);
  assert.match(doc, /Obtain explicit user approval before any Production SQL/i);
  assert.match(doc, /does not create or alter database objects/i);
});
