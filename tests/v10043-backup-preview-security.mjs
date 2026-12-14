import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync('index.html','utf8');
const renderStart=html.indexOf('function v10042RenderBackupHistory(){');
const renderEnd=html.indexOf('CHG.importFile=el=>{',renderStart);
assert.ok(renderStart>=0&&renderEnd>renderStart,'V100.42 history renderer must exist');

const target={innerHTML:''};
const context={
  V10042_BACKUP_HISTORY:[{
    id:'bp-test',name:'<img src=x onerror=alert(1)>.json',size:2048,
    checkedAt:'2026-12-14T09:00:00',version:'52',wrapped:true,
    counts:{members:3,apps:2,pays:1,exps:0,claims:0,levies:0,funds:1},
    errors:0,warnings:0,ok:true
  }],
  $:()=>target,
  esc:s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  v10042CompareBackupPoints:()=>({members:0,apps:0,pays:0,exps:0,claims:0,levies:0,funds:0})
};
vm.runInNewContext(html.slice(renderStart,renderEnd)+';this.render=v10042RenderBackupHistory;',context);
context.render();
assert.ok(target.innerHTML.includes('&lt;img src=x onerror=alert(1)&gt;.json'),'untrusted filename must be HTML-escaped');
assert.ok(!target.innerHTML.includes('<img src=x onerror=alert(1)>'),'renderer must not inject filename markup');
assert.ok(target.innerHTML.includes('จุดกู้คืนในเซสชัน'),'session-only history label must remain visible');
assert.ok(target.innerHTML.includes('ล้างประวัติชั่วคราว'),'history clear action must remain available');

const previewStart=html.indexOf('CHG.backupPreview=el=>{');
const previewEnd=html.indexOf('/* ===== events ===== */',previewStart);
assert.ok(previewStart>=0&&previewEnd>previewStart,'backup preview handler must exist');
const previewSource=html.slice(previewStart,previewEnd);
for(const forbidden of ['localStorage','sessionStorage','indexedDB','fetch(','XMLHttpRequest','navigator.sendBeacon'])
  assert.ok(!previewSource.includes(forbidden),'preview handler must not persist or transmit data: '+forbidden);
assert.ok(previewSource.includes('MAX_BACKUP_BYTES=25*1024*1024'),'25 MB input limit must remain enforced');
assert.ok(previewSource.includes('V10042_BACKUP_HISTORY=V10042_BACKUP_HISTORY.slice(0,8)'),'history must remain capped at eight metadata entries');
assert.ok(previewSource.includes('v10042BuildBackupPoint(file,normalized,integrity,isoNow())'),'only normalized metadata summary should be retained');
console.log('V100.43 backup preview security tests passed: filename escaping, no persistence/network, size cap and bounded metadata history.');
