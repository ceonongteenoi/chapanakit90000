'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scripts = [...html.matchAll(/<script\\b([^>]*)>([\\s\\S]*?)<\\/script>/gi)];
let checked = 0;
for (let i = 0; i < scripts.length; i++) {
  const attrs = scripts[i][1] || '';
  const source = scripts[i][2] || '';
  if (/\\bsrc\\s*=/.test(attrs) || !source.trim()) continue;
  const type = (attrs.match(/\\btype\\s*=\\s*["']([^"']+)["']/i) || [])[1] || '';
  if (type && !/^(text|application)\\/(javascript|ecmascript)$|^module$/i.test(type)) continue;
  new vm.Script(source, { filename: `index.html:inline-script-${i + 1}` });
  checked++;
}
if (!checked) throw new Error('No inline JavaScript blocks were found');
console.log(`Validated ${checked} inline JavaScript blocks in index.html`);
