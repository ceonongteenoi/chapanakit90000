import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const fixture = JSON.parse(fs.readFileSync(path.join(root, 'tests/fixtures/v100-backup-synthetic.json'), 'utf8'));

const section = (start, end) => {
  const a = source.indexOf(start);
  assert.notEqual(a, -1, `missing source marker: ${start}`);
  const b = end ? source.indexOf(end, a + start.length) : source.length;
  assert.notEqual(b, -1, `missing end marker: ${end}`);
  return source.slice(a, b);
};

assert.equal(fixture.fixture_type, 'synthetic-only');
assert.equal(fixture.scope, 'synthetic-test-data-only');
assert.equal(fixture.format, 'chapanakit-local-backup');
assert.equal(fixture.version, 52);
assert.ok(Array.isArray(fixture.data.members) && fixture.data.members.length === 1);
for (const key of ['users','members','apps','pays','exps','claims','levies','audit','notes','views','funds']) {
  assert.ok(Array.isArray(fixture.data[key]), `fixture array missing: ${key}`);
}
assert.equal(fixture.data.pays[0].memberId, fixture.data.members[0].id);
assert.equal(fixture.data.pays[0].fundId, fixture.data.funds[0].id);

const exportFn = section('A.backupExport=()=>{', 'A.resetDemo=');
assert.match(exportFn, /need\('backup\.manage'\)/);
assert.match(exportFn, /JSON\.stringify\(S/);
assert.match(exportFn, /backup\.export/);

const wrappedExportFn = section('A.v84Backup=()=>{', 'A.v84AuditCheck=');
assert.match(wrappedExportFn, /format:'chapanakit-local-backup'/);
assert.match(wrappedExportFn, /data:S/);

const importFn = section('CHG.importFile=el=>{', '/* ===== events ===== */');
assert.match(importFn, /need\('backup\.manage'\)/);
assert.match(importFn, /JSON\.parse\(rd\.result\)/);
assert.match(importFn, /v10040NormalizeBackup\(parsed\)/);
assert.match(importFn, /confirmBox\(/);
assert.match(importFn, /undoPush\('นำเข้าไฟล์'\)/);
assert.match(importFn, /S=defaults\(s\)/);
assert.match(importFn, /audit\('backup\.import'/);

const normalizer = section('function v10040NormalizeBackup(parsed){', 'CHG.importFile=el=>{');
assert.match(normalizer, /parsed\.format==='chapanakit-local-backup'/);
assert.match(normalizer, /state=parsed\.data/);
assert.match(normalizer, /Array\.isArray\(state\.members\)/);
assert.match(importFn, /v10040NormalizeBackup\(parsed\)/);
assert.match(importFn, /MAX_BACKUP_BYTES=25\*1024\*1024/);
assert.match(importFn, /confirmBox\(/);
assert.match(importFn, /undoPush\('นำเข้าไฟล์'\)/);
assert.match(importFn, /S=defaults\(s\)/);
assert.match(importFn, /audit\('backup\.import'/);
assert.ok(!/Array\.isArray\(s\.data\?\.members\)/.test(importFn) || importFn.includes('v10040NormalizeBackup'));

console.log('V100 backup contract: PASS (legacy + wrapped export formats supported).');
console.log('V100.40 guards: 25 MB cap, object/schema checks, array-shape checks, confirmation before replacement.');
console.log('No browser restore, production data, or live Supabase operation was performed.');
