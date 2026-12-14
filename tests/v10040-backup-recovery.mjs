import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html=fs.readFileSync('index.html','utf8');
const start=html.indexOf('function v10040NormalizeBackup(parsed){');
const end=html.indexOf('CHG.importFile=el=>{',start);
assert.ok(start>=0&&end>start,'V100.40 normalizer must exist');
const helper=html.slice(start,end);
const context={};
vm.runInNewContext(helper+';this.normalize=v10040NormalizeBackup;',context);

const legacy={version:52,members:[{id:'M-DEMO-1'}],apps:[],pays:[],funds:[]};
const wrapped={format:'chapanakit-local-backup',version:'V86',scope:'local-loaded-dataset-only',data:legacy};
const a=context.normalize(legacy),b=context.normalize(wrapped);
assert.equal(a.wrapped,false);
assert.equal(a.state,legacy);
assert.equal(b.wrapped,true);
assert.equal(b.state,legacy);
assert.equal(b.version,52);
assert.throws(()=>context.normalize(null),/JSON object/);
assert.throws(()=>context.normalize({format:'chapanakit-local-backup',data:null}),/data/);
assert.throws(()=>context.normalize({members:{}}),/สมาชิก/);
assert.throws(()=>context.normalize({members:[],apps:{}}),/apps/);

const handler=html.slice(end,html.indexOf('/* ===== events ===== */',end));
for(const token of ['MAX_BACKUP_BYTES=25*1024*1024','file.size>MAX_BACKUP_BYTES','v10040NormalizeBackup(parsed)','confirmBox(','undoPush(\'นำเข้าไฟล์\')','S=defaults(s)','audit(\'backup.import\'']) {
 assert.ok(handler.includes(token),'Missing restore guard: '+token);
}
console.log('V100.40 backup recovery tests passed: legacy, wrapped, malformed schema, array validation, size cap and confirm-before-replace.');
