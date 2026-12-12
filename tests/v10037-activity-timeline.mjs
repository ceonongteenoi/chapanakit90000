import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const required=[
 'V100.37 Activity Timeline & Audit Log — synthetic demo only',
 "V.activityLog=function(){",
 "p:'activityLog'",
 "perm:'audit.view'",
 'ACT-DEMO-001','ACT-DEMO-007',
 'IN.activitySearch=el=>','CHG.activityFilter=el=>','A.activityReset=()=>',
 'v10037-timeline','v10037-guidance-grid',
 'window.__V10037_ACTIVITY_QA__'
];
for(const token of required)assert.ok(html.includes(token),'missing V100.37 feature/safety marker: '+token);
const start=html.indexOf('/* ===== V100.37 Activity Timeline & Audit Log — synthetic demo only ===== */');
const end=html.indexOf('</script>',start);
assert.ok(start>=0&&end>start,'V100.37 script block must be bounded');
const feature=html.slice(start,end);
for(const forbidden of ['S.members','S.pays','S.exps','S.apps','S.audit','supabase','fetch(','localStorage','sessionStorage','document.cookie'])assert.equal(feature.includes(forbidden),false,'activity demo must not read or persist live data: '+forbidden);
assert.ok(feature.includes("NAV.push({p:'activityLog'"),'activity page must be permission-gated in navigation');
assert.ok(feature.includes("perm:'audit.view'"),'activity page must require audit.view');
assert.ok(feature.includes('hasSensitiveFields:rows.some'),'runtime QA must scan synthetic records for sensitive identifiers');
assert.ok(feature.includes("/password|token|national.?id|เลขบัตรเต็ม/i"),'sensitive-value guard must be present');
console.log('V100.37 passed: synthetic-only timeline, search/filter controls, audit.view navigation gate and no live-data access/persistence.');
