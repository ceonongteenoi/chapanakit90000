import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../colorful-bento-magic-ui.css', import.meta.url), 'utf8');
const preview = readFileSync(new URL('../v95-preview.html', import.meta.url), 'utf8');

test('V95 stylesheet is loaded after the existing visual layer', () => {
  const oldLink = app.indexOf('/modern-professional-ui.css?v=93');
  const newLink = app.indexOf('/colorful-bento-magic-ui.css?v=95');
  assert.ok(oldLink >= 0 && newLink > oldLink);
});

test('V95 visual layer covers login, navigation, page headings, cards, forms, tables and actions', () => {
  for (const selector of ['#login .lcard', '.v70-topbar', '#side', '#view>.ph', '#view .card', '#view .input', '#view table', '#view .btn.primary']) {
    assert.ok(css.includes(selector), `missing selector: ${selector}`);
  }
});

test('V95 includes responsive and reduced-motion accessibility fallbacks', () => {
  assert.match(css, /@media\s*\(max-width:\s*760px\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media\s+print/);
});

test('all-page preview is isolated, synthetic, and does not call production services', () => {
  for (const page of ['dashboard','members','applications','funds','payments','claims','receipts','reports','settings']) {
    assert.ok(preview.includes(`data-screen="${page}"`), `missing preview page: ${page}`);
  }
  assert.match(preview, /ข้อมูลจำลอง/);
  assert.doesNotMatch(preview, /yskgbuytmmwhpdgdvgzz\.supabase\.co|createClient\s*\(/i);
});
