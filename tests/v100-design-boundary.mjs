import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('/* ===== V100.34: Code and Chill-inspired visual refinement');
const end = html.indexOf('</style>', start);
assert.ok(start >= 0 && end > start, 'V100.34 visual refinement block must exist inside the document stylesheet');
const css = html.slice(start, end);
const executableCss = css.replace(/\/\*[\s\S]*?\*\//g, '');

for (const token of [
  '[data-theme="paper"]{',
  '.top{',
  '.side{',
  '.card,',
  '.btn.primary{',
  '.input:focus{',
  '@media(hover:hover)',
  'prefers-reduced-motion:reduce'
]) assert.ok(executableCss.includes(token), `missing expected design or preservation marker: ${token}`);

for (const protectedSelector of [
  /^\s*\.ap(?:[\s,{:#.]|$)/m,
  /^\s*\.lb-paper(?:[\s,{:#.]|$)/m,
  /^\s*\.lb-original-page(?:[\s,{:#.]|$)/m,
  /^\s*\.pd(?:[\s,{:#.]|$)/m,
  /^\s*#printArea(?:[\s,{:#.]|$)/m
]) assert.equal(protectedSelector.test(executableCss), false, 'official form and print selectors must not be restyled in V100.34 block');

console.log('V100.34 design boundary passed: presentation-only CSS, responsive/accessibility hooks, official form/print selectors excluded.');
