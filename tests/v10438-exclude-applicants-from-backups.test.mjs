import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const between=(start,end)=>{
  const a=source.indexOf(start),b=source.indexOf(end,a);
  assert.ok(a>=0&&b>a,'source section exists: '+start);
  return source.slice(a,b);
};

test('all browser backup exports use an applicant-free snapshot',()=>{
  const helper=between('function safeLocalBackupSnapshot(){','A.v84Backup=()=>{');
  assert.match(helper,/const data=clone\(S\)/);
  assert.match(helper,/data\.apps=\[\]/);
  const local=between('A.v84Backup=()=>{','A.v84AuditCheck=');
  const admin=between('A.backupExport=()=>{','A.resetDemo=');
  assert.match(local,/safeLocalBackupSnapshot\(\)/);
  assert.match(admin,/safeLocalBackupSnapshot\(\)/);
  assert.doesNotMatch(local,/data:S/);
  assert.doesNotMatch(admin,/JSON\.stringify\(S,/);
});

test('legacy backup import discards applicant payloads before defaults and persistence',()=>{
  const section=between('CHG.importFile=el=>{','/* ===== events ===== */');
  assert.match(section,/delete s\.apps;delete s\.applications/);
  assert.match(section,/s\.apps=\[\]/);
  assert.doesNotMatch(section,/s\.apps=s\.applications/);
  assert.match(section,/applicant compatibility transforms are intentionally retired/);
  assert.match(section,/ไม่นำเข้าใบสมัครและเอกสารผู้สมัคร/);
});

test('backup UI identifies applicant exclusion and local-only scope',()=>{
  const section=between('function safeLocalBackupSnapshot(){','A.v84AuditCheck=');
  assert.match(section,/ไม่รวมใบสมัครหรือเอกสารผู้สมัคร/);
  assert.match(section,/ไม่ใช่ Supabase backup/);
});
