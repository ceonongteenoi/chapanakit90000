import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function v10042BuildBackupPoint(file,normalized,integrity,at){');
const end=html.indexOf('function v10042RenderBackupHistory(){',start);
assert.ok(start>=0&&end>start,'V100.42 recovery point metadata functions must exist');
const context={V10042_BACKUP_HISTORY:[]};
vm.runInNewContext(html.slice(start,end)+';this.build=v10042BuildBackupPoint;this.compare=v10042CompareBackupPoints;',context);

const file={name:'backup-2026.json',size:2048,lastModified:1760000000000};
const normalized={wrapped:true,version:52};
const integrity={ok:true,errors:[],warnings:[{count:2}],counts:{members:10,apps:4,pays:8,exps:2,claims:1,levies:3,funds:2}};
const point=context.build(file,normalized,integrity,'2026-12-14T09:00:00+07:00');
assert.equal(point.name,'backup-2026.json');
assert.equal(point.size,2048);
assert.equal(point.wrapped,true);
assert.equal(point.version,'52');
assert.equal(point.counts.members,10);
assert.equal(point.warnings,2);
assert.equal(point.ok,true);
assert.equal(Object.hasOwn(point,'data'),false,'recovery point must not retain backup payload');

const older={counts:{members:8,apps:5,pays:6,exps:2,claims:0,levies:2,funds:2}};
const newer={counts:{members:10,apps:4,pays:8,exps:3,claims:1,levies:3,funds:2}};
const delta=context.compare(older,newer);
assert.equal(delta.members,2);
assert.equal(delta.apps,-1);
assert.equal(delta.pays,2);
assert.equal(delta.exps,1);
assert.equal(delta.claims,1);
assert.equal(delta.funds,0);

assert.ok(html.includes('data-onchange="backupPreview"'),'Preview picker must be wired');
assert.ok(html.includes('data-act="backupHistoryClear"'),'Session history clear action must exist');
assert.ok(html.includes('V10042_BACKUP_HISTORY.slice(0,8)'),'Session history must be capped');
assert.ok(html.includes('ประวัตินี้จะหายเมื่อรีโหลดหรือปิดหน้าเว็บ'),'Session-only limitation must be explicit');
console.log('V100.42 backup recovery-point tests passed: metadata-only snapshots, count comparison, bounded session history and explicit no-persistence notice.');
