'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ALLOWED_ROLES,
  isPreviewEnvironment,
  parseBearer
} = require('../lib/v71-backend');

test('development API is enabled only for Preview + explicit development mode', () => {
  assert.equal(isPreviewEnvironment({ VERCEL_ENV: 'preview', V70_NEON_ENV: 'development' }), true);
  assert.equal(isPreviewEnvironment({ VERCEL_ENV: 'production', V70_NEON_ENV: 'development' }), false);
  assert.equal(isPreviewEnvironment({ VERCEL_ENV: 'preview', V70_NEON_ENV: 'production' }), false);
  assert.equal(isPreviewEnvironment({ VERCEL_ENV: 'development', V70_NEON_ENV: 'development' }), false);
});

test('Bearer parser accepts one token and rejects malformed or oversized headers', () => {
  assert.equal(parseBearer('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(parseBearer('bearer token'), 'token');
  assert.equal(parseBearer('Basic token'), null);
  assert.equal(parseBearer('Bearer a b'), null);
  assert.equal(parseBearer(null), null);
  assert.equal(parseBearer('Bearer ' + 'x'.repeat(8193)), null);
});

test('role allowlist matches supported V70 account roles', () => {
  for (const role of ['admin', 'executive', 'treasurer', 'registrar', 'collector', 'auditor', 'member']) {
    assert.equal(ALLOWED_ROLES.has(role), true);
  }
  assert.equal(ALLOWED_ROLES.has('superuser'), false);
});
