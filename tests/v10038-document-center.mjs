import fs from 'node:fs';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('/* ===== V100.38 Document Center — synthetic metadata only ===== */');
const end=html.indexOf('</script>',start);
assert.ok(start>=0&&end>start,'V100.38 script block must be bounded');
const feature=html.slice(start,end);
for(const token of [
 "V.docCenter=function()","NAV.push({p:'docCenter'",
 "perm:'documents.read'","DOC-DEMO-001","DOC-DEMO-008",
 "IN.docCenterSearch=el=>","CHG.docCenterType=el=>",
 "CHG.docCenterFund=el=>","CHG.docCenterStatus=el=>",
 "A.docCenterReset=()=>","v10038-doc-grid",
 "window.__V10038_DOCUMENT_QA__"
])assert.ok(feature.includes(token),'missing V100.38 feature/safety marker: '+token);
for(const forbidden of ['S.members','S.apps','S.pays','S.claims','supabase','fetch(','localStorage','sessionStorage','document.cookie','URL.createObjectURL','createObjectURL('])
 assert.equal(feature.includes(forbidden),false,'Document Center demo must not read live data, access storage or create file URLs: '+forbidden);
assert.ok(feature.includes("noFilePayloads:docs.every"),'metadata-only file payload guard missing');
assert.ok(feature.includes("noPersistence:true"),'no-persistence runtime guard missing');
assert.ok(html.includes('v10038-doc-filters')&&html.includes('@media(max-width:650px)'),'responsive layout markers missing');
console.log('V100.38 passed: synthetic-only document metadata, documents.read gate, filters, responsive cards and no file/network/storage access.');
