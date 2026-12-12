import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /const fileURL\s*=\s*f\s*=>/);
assert.match(html, /readAsDataURL\(f\)/);
assert.match(html, /CHG\.wizDocFile\s*=\s*async/);
assert.match(html, /W\.docs\.push\(\{[^}]*dataUrl:u/s);
assert.match(html, /async function proofRead\(f\)/);
assert.match(html, /localStorage\.setItem\(KEY,JSON\.stringify\(S\)\)/);
for (const api of [/storage\.from\s*\(/,/createSignedUrl\s*\(/,/getPublicUrl\s*\(/]) {
  assert.doesNotMatch(html, api, 'Unexpected Storage SDK API found; re-audit document storage architecture');
}
console.log('V100.32 Storage client-boundary static check: PASS');
console.log('Confirmed: file inputs use Data URLs and application state is persisted to localStorage.');
console.log('Confirmed: no Supabase Storage SDK upload or signed/public URL call site found in index.html.');
console.log('LIMITATION: static source evidence only; does not inspect browser runtime, database, bucket settings, or policies.');
