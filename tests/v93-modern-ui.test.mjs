import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../modern-professional-ui.css', import.meta.url), 'utf8');

test('V94 stylesheet is linked with a fresh cache key', () => {
  assert.ok(html.includes('/modern-professional-ui.css?v=94'));
  assert.match(html, /<\/head>/);
});

test('visual layer defines the selected professional palette', () => {
  for (const token of ['--ui-accent:#159B95', '--ui-navy:#142B4A', '--bg:#F2F6F8']) {
    assert.ok(css.includes(token), `missing design token: ${token}`);
  }
});

test('visual layer includes responsive and reduced-motion safeguards', () => {
  assert.match(css, /@media\s*\(max-width:\s*820px\)/);
  assert.match(css, /@media\s*\(max-width:\s*520px\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});

test('V94 explicitly overrides legacy important styles on login and app surfaces', () => {
  assert.ok(css.includes('V94 cascade repair'));
  assert.ok(css.includes('#login .lart{'));
  assert.ok(css.includes('#app .v70-hero{'));
  assert.ok(css.includes('#login .lcard{'));
});

test('visual layer only adds presentation styles and does not contain executable scripts', () => {
  assert.doesNotMatch(css, /<script\b|\beval\s*\(|\bfetch\s*\(/i);
  assert.match(css, /\.v70-menu-card/);
  assert.match(css, /\.v70-mobile-dock/);
});
