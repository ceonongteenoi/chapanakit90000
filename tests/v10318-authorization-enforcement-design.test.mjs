import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/V10318-authorization-enforcement-design.md', import.meta.url), 'utf8');

test('every protected surface has a server-side enforcement rule and negative test', () => {
  for (const surface of ['Initial application bootstrap', 'Dashboard and aggregate counters', 'Member and application search', 'Application detail', 'Reports and dashboard exports', 'Attachments, ID-card images, signatures, payment proof', 'Timeline, audit, and lifecycle history', 'Staff directory and assignment management', 'Self-service eligibility/check', 'Notifications and LINE delivery', 'Background jobs']) {
    assert.ok(doc.includes(surface), surface);
  }
  assert.match(doc, /server enforcement/);
  assert.match(doc, /negative test/);
});

test('authority is resolved from trusted server state and denies missing or mismatched conditions', () => {
  for (const phrase of ['verified token/session', 'Active staff profile', 'Explicit capability', 'exact fund', 'Tambon scope', 'returns deny']) {
    assert.ok(doc.toLowerCase().includes(phrase.toLowerCase()), phrase);
  }
  assert.match(doc, /Admin superuser capability/);
  assert.match(doc, /Member session is not a staff session/);
});

test('client-side visibility and local state are never authorization controls', () => {
  assert.match(doc, /Hiding a menu item or disabling a button is usability only/);
  assert.match(doc, /localStorage/);
  assert.match(doc, /URL parameters/);
});

test('application atomicity, duplicate semantics, and welfare restriction remain intact', () => {
  assert.match(doc, /atomic command boundary/);
  assert.match(doc, /Same-fund duplicate/);
  assert.match(doc, /Cross-fund possible duplicate: warning only/);
  assert.match(doc, /Welfare collection-only fund application action: reject/);
});

test('no Production implementation or deployment is authorized by this document', () => {
  assert.match(doc, /Explicit user approval before any live schema/);
  assert.match(doc, /No Production or Preview operation/);
  assert.match(doc, /do not prove real Supabase JWT/);
});
