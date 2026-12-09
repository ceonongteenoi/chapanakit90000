import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../mixed-design-preview.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('V97 visual layer is loaded after the existing V93 layer', () => {
  assert.match(html, /modern-professional-ui\.css\?v=93/);
  assert.match(html, /mixed-design-preview\.css\?v=97/);
  assert.ok(html.indexOf('modern-professional-ui.css?v=93') < html.indexOf('mixed-design-preview.css?v=97'));
});

test('V97 styles cover desktop, mobile, and accessibility motion preferences', () => {
  assert.match(css, /\.side/);
  assert.match(css, /\.main/);
  assert.match(css, /@media\(max-width:820px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /@media print/);
});

test('V97 retains the application visual hooks without adding business logic', () => {
  for (const selector of ['#login', '.top', '.card', '.kpi', '.btn', '.input', 'table.t', '.v70-mobile-dock']) {
    assert.ok(css.includes(selector), `missing visual hook: ${selector}`);
  }
  assert.doesNotMatch(css, /<script|localStorage|supabase|fetch\(/i);
});
