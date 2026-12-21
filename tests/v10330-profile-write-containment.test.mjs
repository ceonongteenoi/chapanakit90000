import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/V10330-profile-write-containment.md', import.meta.url), 'utf8');

test('documents the live authenticated direct-DML risk without overstating Data API reachability', () => {
  assert.match(doc, /Authenticated has table-level SELECT, INSERT, UPDATE, DELETE grants/);
  assert.match(doc, /potential path, not a confirmed exploit/);
  assert.match(doc, /Data API exposed-schema configuration was not established/);
});

test('preserves the server-owned auth.users provisioning trigger as a narrow exception', () => {
  assert.match(doc, /auth\.users AFTER INSERT provisioning behavior/);
  assert.match(doc, /SECURITY DEFINER trigger function is owned by the database owner/);
  assert.match(doc, /raw_user_meta_data must never determine authorization role/);
});

test('requires caller identity preservation and no service-role actor impersonation', () => {
  assert.match(doc, /caller-identity-preserving command/);
  assert.match(doc, /command must see the end-user JWT so auth\.uid\(\) identifies the real actor/);
  assert.match(doc, /do not let a service-role JWT impersonate the acting staff member/);
});

test('requires atomic lock, last-admin guard, idempotency, and transactional audit', () => {
  for (const phrase of [
    'global roster advisory lock',
    'at least one active Admin',
    'profile mutation, idempotency operation record, and audit event in one transaction',
    'Any audit failure rolls back the profile change',
    'exact idempotent replay'
  ]) assert.ok(doc.includes(phrase), phrase);
});

test('requires disposable negative tests and explicit production release approval', () => {
  for (const phrase of [
    'Admin direct INSERT/UPDATE/DELETE denied',
    'Auth user creation still provisions one member profile',
    'Injected audit failure rolls back profile mutation and operation ledger',
    'No Production migration',
    'User explicitly approves the exact Production migration/deployment'
  ]) assert.ok(doc.includes(phrase), phrase);
});
