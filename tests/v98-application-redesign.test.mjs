import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const css=readFileSync(new URL('../application-redesign.css',import.meta.url),'utf8');

test('V98.7 stylesheet is loaded after the V97 visual layer',()=>{
  assert.match(html,/mixed-design-preview\.css\?v=97/);
  assert.match(html,/application-redesign\.css\?v=98\.7/);
  assert.ok(html.indexOf('application-redesign.css?v=98.7')>html.indexOf('mixed-design-preview.css?v=97'));
});

test('V98 groups existing application keys without renaming data fields',()=>{
  for(const key of ['applyDate','idc','prefix','first','last','dob','age','idExpiry','spouse','nationality','houseNo','moo','soi','road','tambon','district','province','phone','addr','agent','notes']){
    assert.ok(html.includes("'"+key+"'")||html.includes('"'+key+'"'),'missing field key '+key);
  }
  assert.match(html,/V98-APPLICATION-REDESIGN/);
  assert.match(html,/typeof W==='undefined' \|\| !W \|\| W\.step!==3/);
  assert.match(html,/data-wf="consent"/);
  assert.match(html,/data-wf="readAck"/);
});

test('typed and handwritten application entries use blue ink',()=>{
  assert.match(html,/x\.strokeStyle='#1458A8'/);
  assert.match(css,/color:#1458a8!important/);
  assert.match(css,/\.sig\{height:155px/);
});

test('V98 is responsive and respects reduced motion and print',()=>{
  assert.match(css,/@media\(max-width:620px\)/);
  assert.match(css,/@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css,/@media print/);
});

test('V98.5 retains the all-page visual refresh the initial login and authenticated workspace',()=>{
  assert.match(css,/#login\.login\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css,/#login \.lcard\{[\s\S]*?border-radius:24px/);
  assert.match(css,/body::after[\s\S]*?V98 · DESIGN PREVIEW/);
  assert.match(css,/#app \.main\{[\s\S]*?padding:90px 28px 82px/);
  assert.match(css,/#app \.kpi\{[\s\S]*?background:linear-gradient/);
  assert.match(css,/#app \.ni\.on\{[\s\S]*?inset 3px 0 #E4C47D/);
  assert.match(css,/#app \.side\{[\s\S]*?box-shadow/);
  assert.match(css,/\.srcs\{[\s\S]*?repeat\(4,minmax\(0,1fr\)\)/);
  assert.match(css,/\.src\.hot\{[\s\S]*?border:2px solid #16877E/);
  assert.match(css,/\.wst\.on\{[\s\S]*?border-color:#16877E/);
  assert.match(css,/@media\(max-width:560px\)[\s\S]*?\.srcs\{grid-template-columns:1fr 1fr/);
});


test('V98.5 preserves unmapped fields and improves keyboard and screen-reader access',()=>{
  assert.match(html,/const extraNodes=oldNodes\.filter\(node=>!node\.classList\?\.contains\('lb-form-section'\)&&!placed\.has\(node\)\)/);
  assert.match(html,/setAttribute\('aria-required','true'\)/);
  assert.match(html,/label\.htmlFor=control\.id/);
  assert.match(html,/setAttribute\('inputmode','numeric'\)/);
  assert.match(html,/setAttribute\('aria-current','step'\)/);
  assert.match(css,/\.input:focus-visible/);
  assert.match(css,/\.input\[aria-invalid="true"\]/);
});


test('V98.6 also labels existing non-data-w controls such as the calculated age field',()=>{
  assert.match(html,/const primaryControl=field\.querySelector\('input,select,textarea'\)/);
  assert.match(html,/if\(!control\)\{[\s\S]*?label\.htmlFor=primaryControl\.id/);
  assert.match(html,/id="wizAge"/);
});


test('V98.7 exposes a local-only demo login only on the V98 Preview branch host',()=>{
  assert.match(html,/chapanakit90000-git-v98-application-rede-/);
  assert.match(html,/SB\.cfg\.url='';SB\.cfg\.key='';SB\.cfg\.sess=null/);
  assert.match(html,/sessionStorage\.setItem\('v98_preview_demo','1'\)/);
  assert.match(html,/ไม่เข้าสู่ Supabase ไม่อ่านหรือบันทึกข้อมูลสมาชิกจริง/);
  assert.match(css,/\.v98-demo-panel/);
});


test('V98.7 preview demo is gated to the V98 branch hostname',()=>{
  assert.match(html,/startsWith\('chapanakit90000-git-v98-application-rede-'\)/);
  assert.match(html,/endsWith\('-chapanakij90000\.vercel\.app'\)/);
  assert.match(html,/v98PreviewDemoStart/);
});


test('V98.7 displays a persistent demo-only warning inside the workspace',()=>{
  assert.match(html,/v98-demo-banner/);
  assert.match(html,/ไม่อ่านหรือเขียนข้อมูลจริง/);
  assert.match(css,/\.v98-demo-banner/);
});
