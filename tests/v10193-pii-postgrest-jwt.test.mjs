import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';

const baseUrl = process.env.POSTGREST_URL ?? 'http://127.0.0.1:3000';
const secret = process.env.PGRST_JWT_SECRET;
assert.ok(secret && secret.length >= 32, 'test JWT secret must be configured');

const applicationId = '99999999-9999-4999-8999-999999999999';
const actors = {
  admin: '11111111-1111-4111-8111-111111111111',
  registrarSameTambon: '22222222-2222-4222-8222-222222222222',
  registrarOtherTambon: '33333333-3333-4333-8333-333333333333',
  registrarInactive: '44444444-4444-4444-8444-444444444444',
};

function b64url(value) {
  return Buffer.from(value).toString('base64url');
}

function signJwt(sub, overrides = {}) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64url(JSON.stringify({
    role: 'authenticated',
    sub,
    aud: 'authenticated',
    iss: 'https://v10193-disposable.supabase.test/auth/v1',
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300,
    ...overrides,
  }));
  const signingInput = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(signingInput).digest('base64url');
  return `${signingInput}.${signature}`;
}

async function rpc(token) {
  return fetch(`${baseUrl}/rpc/read_application`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      'content-profile': 'v10193_fixture',
      accept: 'application/json',
    },
    body: JSON.stringify({ p_application_id: applicationId }),
  });
}

const sameTambon = await rpc(signJwt(actors.registrarSameTambon));
assert.equal(sameTambon.status, 200, 'same-tambon Registrar should be authorized');
const sameBody = await sameTambon.json();
assert.equal(sameBody.applicationNo, 'APP-SYN-003');
assert.equal(sameBody.idCardLast4, '0123');
assert.equal('health' in sameBody, false, 'health data must not be returned');
assert.equal('phone' in sameBody, false, 'phone data must not be returned');
assert.equal('idc' in sameBody, false, 'full ID card must not be returned');

for (const [label, actor] of [
  ['cross-tambon Registrar', actors.registrarOtherTambon],
  ['inactive Registrar', actors.registrarInactive],
]) {
  const response = await rpc(signJwt(actor));
  assert.notEqual(response.status, 200, `${label} must be denied`);
}

const admin = await rpc(signJwt(actors.admin));
assert.equal(admin.status, 200, 'Admin should be authorized across tambons');

const invalidParts = signJwt(actors.admin).split('.');
invalidParts[2] = Buffer.alloc(32, 0).toString('base64url');
const invalid = invalidParts.join('.');
const invalidResponse = await rpc(invalid);
assert.equal(invalidResponse.status, 401, 'invalid JWT signature must be rejected');

const directTableRead = await fetch(
  `${baseUrl}/applications?id=eq.${applicationId}`,
  {
    headers: {
      authorization: `Bearer ${signJwt(actors.admin)}`,
      'accept-profile': 'v10193_fixture',
      accept: 'application/json',
    },
  },
);
assert.notEqual(directTableRead.status, 200, 'authenticated browser role must not read application table directly');

process.stdout.write('V101.93 PostgREST JWT integration passed: same-tambon Registrar, Admin, cross-tambon denial, inactive denial, bad signature denial, masked DTO, and no direct table read.\\n');
