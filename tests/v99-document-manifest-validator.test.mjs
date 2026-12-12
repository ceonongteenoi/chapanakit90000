import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDocumentManifest } from '../scripts/v99-document-manifest-validator.mjs';

const validRow = () => ({
  legacy_token: 'b:abc123',
  object_path: 'b/abc123',
  storage_bucket: 'docs',
  parent_type: 'application',
  parent_id: '123e4567-e89b-42d3-a456-426614174000',
  document_type: 'id_card',
  mime_type: 'image/jpeg',
  size_bytes: 34567,
  sha256: 'a'.repeat(64),
  object_exists: true,
  parent_resolved: true,
});

test('accepts a fully verified and uniquely mapped legacy document', () => {
  const result = validateDocumentManifest({ version: 1, mappings: [validRow()] });
  assert.deepEqual(result, { ok: true, error_count: 0, errors: [] });
});

test('rejects duplicate token and duplicate object path without echoing identifiers', () => {
  const row = validRow();
  const result = validateDocumentManifest({ version: 1, mappings: [row, { ...row }] });
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(e => e.code === 'duplicate_legacy_token'));
  assert.ok(result.errors.some(e => e.code === 'duplicate_object_path'));
  assert.equal(JSON.stringify(result).includes(row.legacy_token), false);
  assert.equal(JSON.stringify(result).includes(row.object_path), false);
  assert.equal(JSON.stringify(result).includes(row.parent_id), false);
});

test('rejects unresolved parent, missing object, unsafe mime, and path traversal', () => {
  const row = { ...validRow(), object_path: 'b/../private', parent_resolved: false,
    object_exists: false, mime_type: 'text/html' };
  const result = validateDocumentManifest({ version: 1, mappings: [row] });
  const codes = new Set(result.errors.map(e => e.code));
  assert.ok(codes.has('invalid_object_path'));
  assert.ok(codes.has('object_not_verified'));
  assert.ok(codes.has('parent_not_resolved'));
  assert.ok(codes.has('mime_type_not_allowed'));
});

test('rejects unsupported parent types, non-docs bucket, and invalid checksum/size', () => {
  const row = { ...validRow(), parent_type: 'unknown', storage_bucket: 'public',
    sha256: 'bad', size_bytes: 0 };
  const result = validateDocumentManifest({ version: 1, mappings: [row] });
  const codes = new Set(result.errors.map(e => e.code));
  assert.ok(codes.has('invalid_parent_type'));
  assert.ok(codes.has('wrong_storage_bucket'));
  assert.ok(codes.has('invalid_sha256'));
  assert.ok(codes.has('invalid_size_bytes'));
});

test('rejects malformed manifest envelope', () => {
  assert.equal(validateDocumentManifest(null).errors[0].code, 'manifest_not_object');
  assert.equal(validateDocumentManifest({ version: 2, mappings: [] }).errors[0].code, 'unsupported_manifest_version');
  assert.equal(validateDocumentManifest({ version: 1 }).errors[0].code, 'mappings_not_array');
});
