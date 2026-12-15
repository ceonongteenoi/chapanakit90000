import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const plan = JSON.parse(await readFile(new URL('./fixtures/v10080-supabase-metadata-inventory.json', import.meta.url), 'utf8'));

 test('inventory is explicitly isolated, read-only, and not executed', () => {
  assert.equal(plan.environment, 'isolated_preview_only');
  assert.equal(plan.executionStatus, 'specification_only_not_executed');
  assert.equal(plan.productionAllowed, false);
  assert.equal(plan.applicationRowsAllowed, false);
  assert.equal(plan.secretValuesAllowed, false);
  assert.equal(plan.evidenceStatus, 'not_collected');
});

test('metadata inventory covers required authorization surfaces', () => {
  const areas = new Set(plan.queryCatalog.map(item => item.area));
  for (const area of ['schemas_and_relations', 'rls_policies', 'table_grants', 'column_grants', 'triggers', 'edge_and_database_functions']) {
    assert.ok(areas.has(area), `missing metadata area: ${area}`);
  }
  assert.equal(new Set(plan.queryCatalog.map(item => item.id)).size, plan.queryCatalog.length);
});

test('inventory excludes application rows, function bodies, and secret material', () => {
  const serialized = JSON.stringify(plan.queryCatalog).toLowerCase();
  for (const forbidden of ['select * from public.', 'pg_get_functiondef', 'routine_definition', 'secret_value', 'auth.users', 'storage.objects']) {
    assert.ok(!serialized.includes(forbidden), `forbidden catalog scope present: ${forbidden}`);
  }
  for (const item of plan.queryCatalog) {
    assert.ok(item.collect.length > 0);
    assert.ok(item.exclude.length > 0);
    assert.equal(item.scope, 'approved application schemas only');
  }
});

test('stop conditions and least-privilege controls are documented', () => {
  assert.ok(plan.requiredControls.some(x => x.includes('read-only database role')));
  assert.ok(plan.requiredControls.some(x => x.toLowerCase().includes('public application tables')));
  assert.ok(plan.stopConditions.length >= 5);
});
