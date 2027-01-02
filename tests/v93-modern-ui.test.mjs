import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const css = await readFile(new URL('../modern-professional-ui.css', import.meta.url), 'utf8');

test('V93 stylesheet is linked as an additive asset', () => {
  assert.match(html, /<link rel="stylesheet" href="\/modern-professional-ui\.css\?v=93">/);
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

test('visual layer only adds presentation styles and does not contain executable scripts', () => {
  assert.doesNotMatch(css, /<script\b|\beval\s*\(|\bfetch\s*\(/i);
  assert.match(css, /\.v70-menu-card/);
  assert.match(css, /\.v70-mobile-dock/);
});


test('V104.88 form controls and mobile layouts retain accessible responsive affordances', () => {
  assert.match(css, /\.field:focus-within label/);
  assert.match(css, /\.chk input\{accent-color:var\(--ui-accent\)\}/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?\.fg:not\(\.c2\):not\(\.c3\)/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?\.btn\{min-height:44px\}/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
});


test('V104.89 dashboard mobile cards and activity remain readable at narrow widths', () => {
  assert.match(css, /\.v70-home \.v70-menu-card\{height:auto!important;min-height:88px!important/);
  assert.match(css, /\.v70-home \.v70-menu-title\{font-size:10px!important/);
  assert.match(css, /\.v70-home \.v70-activity-row\{min-height:44px!important/);
  assert.match(css, /\.v70-home \.v70-ai-panel\{min-height:126px!important/);
  assert.match(css, /\.card \.grid\.g4\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important\}/);
  assert.match(css, /@media\(max-width:380px\)/);
});


test('V104.90 member register keeps filters usable and table navigation readable', () => {
  assert.match(css, /#view #mTable table\.t\{min-width:980px/);
  assert.match(css, /#view #mTable \.t th:first-child\{position:sticky;left:0/);
  assert.match(css, /#view #mTable \.t td:first-child\{position:sticky;left:0/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?\.tb\{display:grid;grid-template-columns:repeat\(2/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?\.tb\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /#view #mBulk \.bulk\{display:flex/);
});


test('V104.91 application paper preview remains usable on tablet and phone widths', () => {
  assert.match(css, /#ppV \.ppck\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /#ppStage\.ppdesk\{min-width:0;max-width:100%;overscroll-behavior:contain/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?#ppStage\.ppdesk\{max-height:58vh/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#ppV \.ppck\{grid-template-columns:minmax\(0,1fr\);gap:6px\}/);
  assert.match(css, /#ppT \.chip\{flex:1 1 auto/);
});


test('V104.92 Financial Control Center has a scoped responsive layout', () => {
  assert.match(html, /<section class="v10492-finance">/);
  assert.match(css, /#view \.v10492-finance \.tw\{max-width:100%;overflow-x:auto/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?#view \.v10492-finance \.grid\.g4\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)!important/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10492-finance \.tw table\.t\{min-width:720px/);
  assert.match(css, /#view \.v10492-finance \.kpi \.vl\{font-size:clamp/);
});


test('V104.93 finance ledger and receipt navigation use a scoped responsive workspace', () => {
  assert.match(html, /<section class="v10493-finance">/);
  assert.match(html, /id="fBody"/);
  assert.match(css, /#view \.v10493-finance #fBody>\.tb\{display:grid/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?#view \.v10493-finance #fBody>\.tb\{grid-template-columns:repeat\(2/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10493-finance #fBody>\.tb\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /#view \.v10493-finance \.tw table\.t\{min-width:850px/);
});


test('V104.94 claims workflow board has scoped responsive horizontal lanes', () => {
  assert.match(html, /<section class="v10494-claims">/);
  assert.match(html, /id="cBoard"/);
  assert.match(css, /#view \.v10494-claims \.kb\{display:grid;grid-template-columns:repeat\(5,minmax\(220px,1fr\)\)/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10494-claims \.kb\{grid-template-columns:repeat\(5,minmax\(245px,1fr\)\)/);
  assert.match(css, /#view \.v10494-claims \.kd \.ff \.btn\{min-width:36px;min-height:36px\}/);
});


test('V104.95 reports and audit use scoped responsive workspaces', () => {
  assert.match(html, /<section class="v10495-reports">/);
  assert.match(html, /<section class="v10495-audit">/);
  assert.match(html, /data-act="reportExport"/);
  assert.match(html, /data-act="auditExport"/);
  assert.match(css, /#view \.v10495-reports \.tw table\.t\{min-width:720px/);
  assert.match(css, /#view \.v10495-audit \.tw table\.t\{min-width:980px/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10495-reports>\.tb,#view \.v10495-audit>\.tb\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V104.96 settings workspace has scoped responsive navigation and form controls', () => {
  assert.match(html, /<section class="v10496-settings">/);
  assert.match(html, /data-act="sTab"/);
  assert.match(css, /#view \.v10496-settings>\.tabs\{width:100%;max-width:760px!important;display:flex/);
  assert.match(css, /#view \.v10496-settings \.checks\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10496-settings \.fg,#view \.v10496-settings \.grid\.g2,#view \.v10496-settings \.checks\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V104.97 member portal has scoped responsive tabs, cards, and tables', () => {
  assert.match(html, /<section class="v10497-member-portal">/);
  assert.match(html, /data-act="pTab"/);
  assert.match(css, /#view \.v10497-member-portal>\.tabs\{display:flex/);
  assert.match(css, /#view \.v10497-member-portal \.tw table\.t\{min-width:680px/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10497-member-portal \.grid\.g2\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V104.98 audited application inbox has scoped responsive root and controls', () => {
  assert.match(html, /<section class="v10498-application-inbox">/);
  assert.match(html, /id="auditedApplicationsRoot" aria-live="polite"/);
  assert.match(css, /#view \.v10498-application-inbox #auditedApplicationsRoot\{min-width:0/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10498-application-inbox #auditedApplicationsRoot \.toolbar/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V104.99 admin correction workspace has scoped responsive layout', () => {
  assert.match(html, /<section class="v10499-admin-correction">/);
  assert.match(html, /v10499AdminCorrectionRender=V\.adminCorrection/);
  assert.match(html, /data-act="adminCorrectionPreview"/);
  assert.match(html, /data-act="adminCorrectionSubmit"/);
  assert.match(css, /#view \.v10499-admin-correction \.tw\{max-width:100%;overflow-x:auto/);
  assert.match(css, /@media\(max-width:820px\)[\s\S]*?#view \.v10499-admin-correction \.grid\.g3\{grid-template-columns:repeat\(2/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10499-admin-correction \.grid\.g3,#view \.v10499-admin-correction \.grid\.g2\{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V105.00 member import workspace has scoped responsive layout', () => {
  assert.match(html, /<section class="v10500-import-workspace">/);
  assert.match(html, /v10500ImportRender=V\.import/);
  assert.match(html, /data-act="imRun"/);
  assert.match(html, /data-act="imTpl"/);
  assert.match(html, /need\('backup\.manage'\)/);
  assert.match(css, /#view \.v10500-import-workspace #imOut \.tw\{max-width:100%;overflow-x:auto/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10500-import-workspace \.btn\{width:100%;min-height:44px\}/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V105.01 staff administration workspace has scoped responsive layout', () => {
  assert.match(html, /<section class="v10501-staff-admin">/);
  assert.match(html, /v10501StaffAdminRender=V\.usersAdmin/);
  assert.match(html, /id="uaCreateForm"/);
  assert.match(html, /id="uaList"/);
  assert.match(html, /id="taPanel"/);
  assert.match(html, /sess\.role!==\'admin\'/);
  assert.match(css, /#view \.v10501-staff-admin #uaList \.tw,#view \.v10501-staff-admin #taPanel \.tw\{max-width:100%;overflow-x:auto/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10501-staff-admin \.g2\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V105.02 permission matrix has scoped responsive table navigation', () => {
  assert.match(html, /<section class="v10502-permission-workspace">/);
  assert.match(html, /v10502PermissionRender=V\.perms/);
  assert.match(html, /id="permT"/);
  assert.match(html, /data-act="permSave"/);
  assert.match(html, /data-act="roleNew"/);
  assert.match(html, /if\(!can\('users\.manage'\)\)/);
  assert.match(css, /#view \.v10502-permission-workspace #permT\{width:100%;min-width:760px/);
  assert.match(css, /@media\(max-width:520px\)[\s\S]*?#view \.v10502-permission-workspace #permT\{min-width:680px/);
});


test('V105.03 login and member access layout is responsive and scoped', () => {
  assert.match(html, /<div id="login" class="login">/);
  assert.match(html, /id="staffForm"/);
  assert.match(html, /id="memberForm"/);
  assert.match(html, /id="memberActivateForm"/);
  assert.match(css, /#login\{min-width:0;grid-template-columns:minmax\(0,1\.05fr\)/);
  assert.match(css, /@media\(max-width:900px\)\{#login\{/);
  assert.match(css, /@media\(max-width:520px\)\{#login \.lart/);
  assert.match(css, /#login \.lcard form\[hidden\]\{display:none!important\}/);
});


test('V105.04 member detail drawer has scoped responsive tabs, data, and actions', () => {
  assert.match(html, /class="dh v10504-member-drawer-header"/);
  assert.match(html, /function memberDrawer\(id,tab\)/);
  assert.match(html, /\['info','ข้อมูลส่วนตัว'\]/);
  assert.match(html, /data-act="drawerTab"/);
  assert.match(css, /\.dw:has\(\.v10504-member-drawer-header\)\{width:min\(640px,100%\)/);
  assert.match(css, /@media\(max-width:640px\)\{\.dw:has\(\.v10504-member-drawer-header\)/);
  assert.match(css, /@media\(max-width:380px\)\{\.dw:has\(\.v10504-member-drawer-header\)/);
});
