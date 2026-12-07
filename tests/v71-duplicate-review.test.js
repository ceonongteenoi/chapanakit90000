'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { noFullNationalId, validKey, stagingOnly } = require('../api/v71-duplicate-review');

test('rejects Thai national ID digits separated by hyphens', () => {
  assert.equal(noFullNationalId('เลขบัตร 1-2345-67890-12-3'), false);
});

test('rejects Thai numeral national ID with spaces', () => {
  assert.equal(noFullNationalId('เลขบัตร ๑ ๒๓๔๕ ๖๗๘๙๐ ๑๒ ๓'), false);
});

test('rejects full-width digits after Unicode normalization', () => {
  assert.equal(noFullNationalId('ID １ ２３４５ ６７８９０ １２ ３'), false);
});

test('allows ordinary notes without a 13-digit identifier', () => {
  assert.equal(noFullNationalId('ตรวจสอบเอกสารแล้ว รอผู้รับผิดชอบยืนยัน'), true);
});

test('validates only SHA-256 hexadecimal case keys', () => {
  assert.equal(validKey('a'.repeat(64)), true);
  assert.equal(validKey('z'.repeat(64)), false);
  assert.equal(validKey('a'.repeat(63)), false);
});

test('staging API is disabled outside Vercel Preview', () => {
  const base = { V71_NEON_ENV: 'development', V71_NEON_DATABASE_URL: 'postgres://u:p@ep-example.neon.tech/db' };
  assert.equal(stagingOnly({ ...base, VERCEL_ENV: 'preview' }), true);
  assert.equal(stagingOnly({ ...base, VERCEL_ENV: 'production' }), false);
  assert.equal(stagingOnly({ ...base, VERCEL_ENV: 'preview', V71_NEON_DATABASE_URL: 'postgres://localhost/db' }), false);
});
