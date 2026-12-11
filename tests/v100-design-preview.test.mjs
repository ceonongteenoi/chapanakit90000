import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../application-redesign.css', import.meta.url), 'utf8');
const plan = readFileSync(new URL('../docs/V100-DESIGN-ROADMAP.md', import.meta.url), 'utf8');

test('V100 design system tokens and preview layer exist', () => {
  assert.match(css, /V100 — design-system refresh foundation/);
  assert.match(css, /--v100-primary:#087F78/);
  assert.match(css, /--v100-accent:#D5A34B/);
});

test('V100 covers responsive and accessibility foundations', () => {
  assert.match(css, /@media\(max-width:1100px\)/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /@media print/);
});

test('V100 reusable module patterns cover audit, sync, filters, and status', () => {
  for (const selector of [
    '.v100-metric-grid', '.v100-audit-row', '.v100-sync-track',
    '.v100-filter-bar', '.v100-status', '.v100-callout'
  ]) assert.ok(css.includes(selector), selector);
});

test('roadmap records all ten requested feature areas and production safety gates', () => {
  for (const phrase of [
    'Backup status', 'audit history', 'permission matrix', 'Sync monitor',
    'LINE notification', 'Cross-fund duplicate', 'Reports by fund',
    'Document vault', 'No Production migrations', 'Do not use Neon'
  ]) assert.ok(plan.includes(phrase), phrase);
});

test('preview slice documents that no data or backend behavior was changed', () => {
  assert.match(plan, /visual refresh itself is CSS-only/);
  assert.match(plan, /No HTML form structure, application payload, production authentication behavior, API call, database schema, RLS policy, or production record was changed/);
});


test('V100.1 improves touch targets, validation states, and narrow-screen layout', () => {
  assert.match(css, /#app :where\(button,\.btn,\[role="button"\]\)\{min-height:40px\}/);
  assert.match(css, /input\[aria-invalid="true"\]/);
  assert.match(css, /@media\(max-width:380px\)/);
  assert.match(css, /overscroll-behavior-inline:contain/);
});

test('V100.1 includes high-contrast, forced-colors, and reduced-motion fallbacks', () => {
  assert.match(css, /@media\(prefers-contrast:more\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media print/);
});
