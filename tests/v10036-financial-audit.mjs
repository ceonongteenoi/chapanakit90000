import fs from 'node:fs';
import assert from 'node:assert/strict';

const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const required=[
 'V10036_AUDIT_SAMPLE=',
 'V.finAudit=function(){',
 'function v10036AuditRows(){',
 'function v10036AuditTable(){',
 'IN.finAuditSearch=el=>',
 'CHG.finAuditFilter=el=>',
 'A.finAuditReset=()=>',
 'data-page="finAudit"',
 'perm:\'audit.view\'',
 'DEMO DATA ONLY',
 'ตัวอย่างจำลองเท่านั้น',
 'v10036-audit-table',
 'v10036-check-grid'
];
for(const token of required)assert.ok(html.includes(token),'missing V100.36 feature/safety marker: '+token);
const start=html.indexOf('/* ===== V100.36 Financial Audit & Reconciliation — synthetic demo only ===== */');
const end=html.indexOf('/* ===== shell ===== */',start);
assert.ok(start>=0&&end>start,'V100.36 feature block must be bounded');
const feature=html.slice(start,end);
for(const forbidden of ['S.members','S.pays','S.exps','S.audit','supabase','fetch(','localStorage','sessionStorage'])assert.equal(feature.includes(forbidden),false,'demo audit must not read personal/financial records or persist data: '+forbidden);
assert.ok(feature.includes('V10036_AUDIT_SAMPLE.filter'),'filters must operate only on synthetic rows');
assert.ok(feature.includes('V10036_AUDIT_SAMPLE.reduce'),'summary must use synthetic rows only');
console.log('V100.36 passed: synthetic-only financial audit, filtering, reconciliation indicators and no live/member-data access.');

// Re-run gate after the test file is present on the branch head.
