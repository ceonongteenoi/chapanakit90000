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


test('V100 gallery includes all eight synthetic application areas', () => {
  const gallery = readFileSync(new URL('../v100-design-gallery.html', import.meta.url), 'utf8');
  for (const page of ['dashboard','members','applications','funds','payments','receipts','reports','settings']) {
    assert.match(gallery, new RegExp('data-view="' + page + '"'));
    assert.match(gallery, new RegExp('data-page="' + page + '"'));
  }
  assert.match(gallery, /ข้อมูลจำลองเท่านั้น/);
  assert.match(gallery, /Static prototype/);
});

test('V100 gallery is isolated from application data and backend services', () => {
  const gallery = readFileSync(new URL('../v100-design-gallery.html', import.meta.url), 'utf8');
  for (const forbidden of [/fetch\s*\(/i, /XMLHttpRequest/i, /localStorage/i, /sessionStorage/i, /config\.js/i, /supabase/i, /neon/i]) {
    assert.doesNotMatch(gallery, forbidden);
  }
  assert.match(gallery, /window\.print\(\)/);
  assert.match(gallery, /addEventListener\('click'/);
});


test('V100.3 gallery has keyboard navigation, skip link, and live announcements', () => {
  const gallery = readFileSync(new URL('../v100-design-gallery.html', import.meta.url), 'utf8');
  assert.match(gallery, /class="skip-link" href="#mainContent"/);
  assert.match(gallery, /id="mainContent" tabindex="-1"/);
  assert.match(gallery, /aria-live="polite"/);
  assert.match(gallery, /ArrowRight.*ArrowLeft.*Home.*End/s);
  assert.match(gallery, /aria-pressed/);
});

test('V100.3 member demo combines text search and status filtering', () => {
  const gallery = readFileSync(new URL('../v100-design-gallery.html', import.meta.url), 'utf8');
  assert.match(gallery, /id="memberStatus"/);
  assert.match(gallery, /matchText&&matchState/);
  assert.match(gallery, /แสดง '\+visible\+' จาก '\+rows.length/);
});


test('V100.5 refines the real application intake wizard without changing its workflow', () => {
  assert.match(css, /V100\.5 — application intake visual refinement/);
  for (const selector of [
    '.ws', '.wst', '.src::after', '.v98-field-group',
    '.v98-field-heading', '.v98-fields-grid', '.bene',
    '.lb-bene-grid', '.v98-support-column .sig'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V100.6 refines existing member, ledger and report data surfaces', () => {
  assert.match(css, /V100\.6 — member, ledger and report data-surface refinement/);
  for (const selector of [
    '#app #mTable .tw', '#app #apTable .tw', '#app #lTable .tw',
    '#app #moTable .tw', '#app #aTable .tw',
    '#app #lTable .t tfoot td', '#app #mTable .pg',
    '#app #lTable .grid.g4'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V100.7 refines dashboard, finance and settings presentation without workflow changes', () => {
  assert.match(css, /V100\.7 — dashboard, finance workspace and settings hierarchy/);
  for (const selector of [
    '#app #view>.tabs', '#app #setForm .sect', '#app #intForm .sect',
    '#app #setForm .checks', '#app #fBody .tb', '#app #fBody .grid.g4>.kpi',
    '#app #fBody .tw', '#app .v70-menu-card:hover', '#app .v70-more-details'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});


test('V100.8 refines report preview and printable document surfaces', () => {
  assert.match(css, /V100\.8 — reports and printable receipt\/document surfaces/);
  for (const selector of [
    '#app #view>.tb + .card.an', '#app #view>.tb + .card.an>.ch',
    '#app #view>.tb + .card.an>.tw .t thead th',
    '#app #view>.tb + .card.an>.tw .t tfoot td',
    '#app .pd .hd', '#app .pd table th', '#app .pd .sg'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:720px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /@media print/);
});


test('V100.9 strengthens accessible touch targets, status readability and mobile navigation', () => {
  assert.match(css, /V100\.9 — accessible controls, status clarity and mobile navigation/);
  assert.match(css, /\.ib,\.v70-dock-tab\)\{\s*min-width:44px!important;min-height:44px!important/);
  assert.match(css, /\.v70-mobile-dock \.v70-dock-tab\{\s*min-width:48px!important;min-height:50px!important/);
  assert.match(css, /\.field label,\.v98-fields-grid \.field label,\.ch \.sub,\.mu,\.fa\)/);
  assert.match(css, /font-size:16px!important/);
  assert.match(css, /@media\(prefers-contrast:more\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
});


test('V100.10 improves semantic status banners, toast controls and empty states', () => {
  assert.match(css, /V100\.10 — feedback messages, status banners and empty-state legibility/);
  for (const selector of [
    ':where(.bn.ok,.bn.bad,.bn.warn,.bn.info)',
    ':where(.bn.ok)', ':where(.bn.bad)', ':where(.bn.warn)', ':where(.bn.info)',
    '#toasts .toast', '#toasts .toast>.ib', '#app .empty'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /min-width:40px!important;min-height:40px!important/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /@media\(prefers-contrast:more\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
});


test('V100.11 improves mobile dock active-state clarity and safe-area presentation', () => {
  assert.match(css, /V100\.11 — mobile navigation state clarity and safe-area polish/);
  for (const selector of [
    '#app .v70-mobile-dock', '#app .v70-mobile-dock .v70-dock-tab',
    '#app .v70-mobile-dock .v70-dock-tab.active',
    '#app .v70-mobile-dock .v70-dock-tab:focus-visible'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /backdrop-filter:blur\(16px\)/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
});


test('V100.12 keeps workspace grids readable across tablet and mobile widths', () => {
  assert.match(css, /V100\.12 — responsive workspace grid and form rhythm/);
  for (const selector of [
    '#app .main .grid.g6', '#app .main .grid.g4', '#app .main .grid.g3',
    '#app .main .grid.g23', '#app .main .grid.g2', '#app .main .kpi .vl',
    '#app .main .ph .acts'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:980px\)/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
});


test('V100.13 polishes modal, drawer and member portal surfaces without changing behavior', () => {
  assert.match(css, /V100\.13 — modal, drawer and member-portal interaction surfaces/);
  for (const selector of [
    '#mw .md', '#mw .mh', '#mw .mb', '#mw .mf',
    '#dw .dh', '#dw .db', '#dw .df', '#dw .tabs',
    '.mp-head', '.mp-tabs', '.mp-tab.on'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /max-height:94svh/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(css, /overscroll-behavior:contain/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
});


test('V100.14 unifies responsive search and filter toolbars across modules', () => {
  assert.match(css, /V100\.14 — consistent search and filter toolbars across workspace modules/);
  for (const selector of [
    '#app .tb', '#app .tb>.input', '#app .tb>select.input',
    '#app .tb>.input.search', '#app .tb>label', '#app .tb>.btn',
    '#app #fBody .tb'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:900px\)/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media\(prefers-contrast:more\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
});


test('V100.15 clarifies existing sync, local audit, and application status surfaces', () => {
  assert.match(css, /V100\.15 — status, sync indicator, and audit history legibility/);
  for (const selector of [
    '#app #sync', '#app #chainBox', '#app #aTable .tw',
    '#app #aTable .t thead th', '#app #apTable .pill',
    '#app #apTable .pill.p-ok', '#app #apTable .pill.p-warn',
    '#app #apTable .pill.p-bad', '#app #apTable .pill.p-info'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /@media\(max-width:900px\)/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)/);
  assert.match(css, /@media\(prefers-contrast:more\)/);
  assert.match(css, /@media\(forced-colors:active\)/);
});


test('V100.16 improves print-safe tables and document legibility without changing print actions', () => {
  assert.match(css, /V100\.16 — print-safe tables and document legibility/);
  for (const selector of [
    '#app .tw', '#app .table-wrap', '#app .table-responsive',
    '#app .t thead', '#app .t tfoot', '#app .t th', '#app .t td',
    '#app .card', '#app .sect', '#app .panel', '#app .kpi', '#app .pill'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /display:table-header-group!important/);
  assert.match(css, /break-inside:avoid!important/);
  assert.match(css, /print-color-adjust:exact!important/);
});


test('V100.17 applies print pagination rules to the isolated print root and .pd documents', () => {
  assert.match(css, /V100\.17 — print-area pagination and document readability/);
  for (const selector of [
    '#printArea', '#printArea .pd', '#printArea .pd .hd',
    '#printArea .pd .sg', '#printArea .pd table',
    '#printArea .pd table thead', '#printArea .pd table tfoot',
    '#printArea .pd table tr', '#printArea .pd table th',
    '#printArea .pd table td'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /display:table-header-group!important/);
  assert.match(css, /page-break-inside:avoid!important/);
  assert.match(css, /overflow-wrap:anywhere!important/);
});


const app = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('V100.18 isolates the Cloudflare Workers Preview host from Supabase', () => {
  assert.ok(app.includes("isV100WorkersPreview=previewHostname.startsWith('v100-design-preview-chapanakit90000.')&&previewHostname.endsWith('.workers.dev')"));
  assert.ok(app.includes("const previewHost=isV98Preview||isV100Preview||isV100WorkersPreview;"));
  assert.ok(app.includes("SB.cfg.url='';SB.cfg.key='';SB.cfg.sess=null;SB.cfg.ready=false;SB.cfg.legacyKvDisabled=true"));
  assert.ok(app.includes("sessionStorage.removeItem('ck57sbauth')"));
});

test('V100.18 retains the same-fund block and cross-fund warning rule', () => {
  const start = app.indexOf('function screen(d,exId,pairMode){');
  const end = app.indexOf('const dis=Object.keys(d.health||{})', start);
  assert.ok(start >= 0 && end > start, 'application screening function must exist');
  const screening = app.slice(start, end);
  assert.ok(screening.includes("issues.push('สมัครกองทุน '+"));
  assert.ok(screening.includes("warns.push('พบประวัติสมัคร/เป็นสมาชิกกองทุนอื่น:"));
  assert.ok(screening.includes(".filter(fid=>!(d.funds||[]).includes(fid))"));
});


test('V100.19 improves application-entry and beneficiary fields without changing workflow', () => {
  assert.match(css, /V100\.19 — application-entry field hierarchy and beneficiary data capture/);
  for (const selector of [
    '#app #wizFields', '#app #wizFields>.field',
    '#app #wizFields .lb-entry', '#app #wizFields .lb-form-section',
    '#app .bene .bh', '#app .bene .lb-bene-grid',
    '#app .bene .lb-pair-row'
  ]) assert.ok(css.includes(selector), selector);
  assert.match(css, /grid-template-columns:repeat\(4,minmax\(0,1fr\)\)!important/);
  assert.match(css, /@media\(max-width:980px\)/);
  assert.match(css, /@media\(max-width:620px\)/);
  assert.match(css, /@media\(max-width:390px\)/);
  assert.match(css, /prefers-reduced-motion:reduce/);
  assert.match(css, /prefers-contrast:more/);
  assert.match(css, /forced-colors:active/);
});


test('V100.20 restores V98-inspired application typography and blue signature ink', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(css, /V100\.20 — V98-inspired application typography and signature ink/);
  assert.match(css, /#app #wizFields\{\s*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /font-size:16px!important/);
  assert.match(html, /x\.strokeStyle=x\.fillStyle='#1458A8'/);
});


test('V100.21 scopes the Lad Bua Khao application design and preserves blue official-form entries', () => {
  assert.match(css, /V100\.21 — Lad Bua Khao application-specific hierarchy and print preview polish/);
  assert.match(css, /#md\.v100-lbk-application-modal \.v98-form-intro/);
  assert.match(css, /#md\.v100-lbk-application-modal \.v98-support-column \.sig/);
  assert.match(css, /#md \.lb-preview\{max-width:100%;overflow-x:auto/);
  assert.match(app, /isLbkApplication=Array\.isArray\(W\.data&&W\.data\.funds\)&&W\.data\.funds\.includes\('F5'\)/);
  assert.match(app, /LAD BUA KHAO · WELFARE FUND/);
  assert.match(app, /const benName=v=>\[v&&v\.prefix,v&&v\.name\]\.filter\(Boolean\)\.join\(' '\)/);
  assert.match(app, /field\(108,385,349,benName\(b\[0\]\)\)/);
  assert.match(app, /field\(108,461,346,benName\(b\[1\]\)\)/);
  assert.match(app, /const ageNode=oldNodes\.find\(node=>node\.querySelector\?\.\('#wizAge'\)\)/);
  assert.match(app, /x\.strokeStyle=x\.fillStyle='#1458A8'/);
});
