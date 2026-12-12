import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql = fs.readFileSync(new URL('../docs/v99-document-inventory-readonly.sql', import.meta.url), 'utf8');

test('inventory query is aggregate-only and read-only', () => {
  assert.match(sql, /FROM public\.kv/);
  assert.match(sql, /FROM public\.v67_documents/);
  assert.match(sql, /FROM storage\.objects/);
  assert.match(sql, /regexp_matches\(k\.data::text, '@@\(b:\[0-9a-z\]\+\)', 'g'\)/);
  assert.match(sql, /replace\(token, ':', '\/'\)/);
  assert.match(sql, /objects_mapped_to_legacy_token/);
  assert.match(sql, /objects_unmapped_to_either/);
  assert.match(sql, /tokens_missing_objects/);
  assert.match(sql, /duplicate_path_groups/);
  assert.match(sql, /rows_without_parent/);

  // No data-changing SQL is allowed in this audit artifact.
  assert.doesNotMatch(sql, /^\s*(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE|COPY)\b/im);

  // Final result is strictly aggregate metrics; raw identifiers/paths never leave the CTEs.
  const finalSelect = sql.slice(sql.lastIndexOf('\nSELECT'));
  assert.doesNotMatch(finalSelect, /\b(key|name|storage_path|object_name|token)\b/i);
  assert.match(finalSelect, /count|kv_rows|document_rows|docs_object_count/);
});

test('inventory query explicitly separates legacy mapping from document-row mapping', () => {
  assert.match(sql, /o\.bucket_id = 'docs' AND o\.name = t\.object_name/);
  assert.match(sql, /d\.storage_bucket = 'docs' AND d\.storage_path = storage\.objects\.name/);
  assert.match(sql, /NOT EXISTS \(SELECT 1 FROM legacy_tokens t WHERE t\.object_name = storage\.objects\.name\)/);
});
