import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/V10317-role-capability-matrix-adversarial-tests.md', import.meta.url), 'utf8');

test('all known staff roles remain explicitly unapproved except audited Admin exception', () => {
  for (const role of ['Executive', 'Treasurer', 'Registrar', 'Collector', 'Auditor']) {
    assert.ok(doc.includes(`| ${role} | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved | Unapproved |`), role);
  }
  assert.match(doc, /Admin exception/);
  assert.match(doc, /does not grant it to any account/i);
});

test('authorization requires active identity, capability, exact fund assignment and scope', () => {
  for (const phrase of ['active staff profile', 'explicitly granted capability', 'exact fund', 'tambon scope', 'Deny by default']) {
    assert.ok(doc.toLowerCase().includes(phrase.toLowerCase()), phrase);
  }
});

test('adversarial matrix covers spoofing, revoked assignments, cross-fund evidence and welfare application denial', () => {
  for (const id of ['A02','A04','A05','A06','A09','A10','A11','A12','A13','A14','A15','A16','A17','A22','A23','A24']) {
    assert.match(doc, new RegExp(`\\| ${id} \\\|`), id);
  }
});

test('welfare fund remains collection-only and duplicate semantics are preserved', () => {
  assert.match(doc, /collection-only/);
  assert.match(doc, /Same-fund duplicate applications are blocked/);
  assert.match(doc, /cross-fund matches produce a warning only/);
});

test('Production gates require real Auth integration and explicit user approval', () => {
  assert.match(doc, /GoTrue/);
  assert.match(doc, /explicitly approves the final matrix/);
  assert.match(doc, /does not grant roles/);
});
