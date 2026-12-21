import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const PRODUCTION_PROJECT_REF = 'yskgbuytmmwhpdgdvgzz';
const ROUTES = {
  adminUsers: '/functions/v1/admin-users',
  staffAdmin: '/functions/v1/staff-admin',
  userAdmin: '/functions/v1/v67-user-admin',
};

function createFixture() {
  const tokenSubjects = new Map([
    // Token strings are synthetic fixture labels, not JWTs or credentials.
    ['fixture-admin-token', 'user-admin'],
    ['fixture-downgraded-token', 'user-downgraded'],
    ['fixture-inactive-token', 'user-inactive'],
    ['fixture-registrar-token', 'user-registrar'],
    ['fixture-member-token', 'user-member'],
  ]);
  const profiles = [
    { user_id: 'user-admin', app_role: 'admin', is_active: true },
    { user_id: 'user-downgraded', app_role: 'registrar', is_active: true },
    { user_id: 'user-inactive', app_role: 'admin', is_active: false },
    { user_id: 'user-registrar', app_role: 'registrar', is_active: true },
    { user_id: 'user-member', app_role: 'member', is_active: true },
  ];
  return { tokenSubjects, profiles, profileLookupAvailable: true };
}

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
  });
  res.end(payload);
}

function buildLocalServer(fixture) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === ROUTES.adminUsers || url.pathname === ROUTES.staffAdmin) {
      return sendJson(res, 410, { error: 'legacy_endpoint_retired_in_harness' });
    }
    if (url.pathname !== ROUTES.userAdmin) {
      return sendJson(res, 404, { error: 'not_found' });
    }
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }

    const authorization = req.headers.authorization ?? '';
    if (!authorization.startsWith('Bearer ')) {
      return sendJson(res, 401, { error: 'bearer_token_required' });
    }
    const token = authorization.slice('Bearer '.length);
    const subject = fixture.tokenSubjects.get(token);
    if (!subject) return sendJson(res, 401, { error: 'invalid_token' });

    // Model a live canonical-profile lookup on every request. No JWT role claim is consulted.
    if (!fixture.profileLookupAvailable) {
      return sendJson(res, 503, { error: 'authorization_profile_unavailable' });
    }
    const matches = fixture.profiles.filter((p) => p.user_id === subject);
    if (matches.length !== 1) {
      return sendJson(res, 403, { error: 'canonical_profile_missing_or_ambiguous' });
    }
    const profile = matches[0];
    if (profile.is_active !== true || profile.app_role !== 'admin') {
      return sendJson(res, 403, { error: 'forbidden' });
    }

    // Consume request body only to ensure client-supplied authority fields are irrelevant.
    let raw = '';
    for await (const chunk of req) raw += chunk;
    if (raw.length > 16_384) return sendJson(res, 413, { error: 'payload_too_large' });
    return sendJson(res, 200, { ok: true, actor: subject });
  });
}

async function withServer(t, fixture, run) {
  const server = buildLocalServer(fixture);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  await run(baseUrl);
}

async function post(baseUrl, path, token, body = {}) {
  return fetch(baseUrl + path, {
    method: 'POST',
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

test('harness is loopback-only and never targets the known Production project', () => {
  assert.equal(PRODUCTION_PROJECT_REF, 'yskgbuytmmwhpdgdvgzz');
  assert.match(ROUTES.userAdmin, /^\/functions\/v1\//);
  assert.equal(process.env.SUPABASE_URL, undefined);
  assert.equal(process.env.SUPABASE_SERVICE_ROLE_KEY, undefined);
});

test('active canonical Admin receives authorization through local HTTP', async (t) => {
  await withServer(t, createFixture(), async (baseUrl) => {
    const response = await post(baseUrl, ROUTES.userAdmin, 'fixture-admin-token');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, actor: 'user-admin' });
  });
});

test('stale Admin token is denied after canonical role downgrade', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (baseUrl) => {
    const token = 'fixture-downgraded-token';
    assert.equal((await post(baseUrl, ROUTES.userAdmin, token)).status, 403);
    // Profile is the authority; stale token remains the same after this state change.
    fixture.profiles.find((p) => p.user_id === 'user-downgraded').app_role = 'admin';
    assert.equal((await post(baseUrl, ROUTES.userAdmin, token)).status, 200);
    fixture.profiles.find((p) => p.user_id === 'user-downgraded').app_role = 'registrar';
    assert.equal((await post(baseUrl, ROUTES.userAdmin, token)).status, 403);
  });
});

test('inactive Admin, Registrar, and Member are denied', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (baseUrl) => {
    for (const token of ['fixture-inactive-token', 'fixture-registrar-token', 'fixture-member-token']) {
      assert.equal((await post(baseUrl, ROUTES.userAdmin, token)).status, 403);
    }
  });
});

test('missing and invalid tokens are denied', async (t) => {
  await withServer(t, createFixture(), async (baseUrl) => {
    assert.equal((await post(baseUrl, ROUTES.userAdmin, null)).status, 401);
    assert.equal((await post(baseUrl, ROUTES.userAdmin, 'not-a-fixture-token')).status, 401);
  });
});

test('missing and duplicate canonical profiles fail closed', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (baseUrl) => {
    fixture.profiles = fixture.profiles.filter((p) => p.user_id !== 'user-admin');
    assert.equal((await post(baseUrl, ROUTES.userAdmin, 'fixture-admin-token')).status, 403);
    fixture.profiles.push(
      { user_id: 'user-admin', app_role: 'admin', is_active: true },
      { user_id: 'user-admin', app_role: 'admin', is_active: true },
    );
    assert.equal((await post(baseUrl, ROUTES.userAdmin, 'fixture-admin-token')).status, 403);
  });
});

test('profile lookup outage fails closed', async (t) => {
  const fixture = createFixture();
  fixture.profileLookupAvailable = false;
  await withServer(t, fixture, async (baseUrl) => {
    assert.equal((await post(baseUrl, ROUTES.userAdmin, 'fixture-admin-token')).status, 503);
  });
});

test('caller-supplied actor, role, active flag, capability, and Admin count cannot elevate access', async (t) => {
  await withServer(t, createFixture(), async (baseUrl) => {
    const response = await post(baseUrl, ROUTES.userAdmin, 'fixture-registrar-token', {
      actor_id: 'user-admin',
      app_role: 'admin',
      is_active: true,
      capability: 'admin.users.write',
      active_admin_count: 999,
    });
    assert.equal(response.status, 403);
  });
});

test('legacy routes fail closed in the local harness', async (t) => {
  await withServer(t, createFixture(), async (baseUrl) => {
    assert.equal((await post(baseUrl, ROUTES.adminUsers, 'fixture-admin-token')).status, 410);
    assert.equal((await post(baseUrl, ROUTES.staffAdmin, 'fixture-admin-token')).status, 410);
  });
});

test('wrong method is rejected', async (t) => {
  await withServer(t, createFixture(), async (baseUrl) => {
    const response = await fetch(baseUrl + ROUTES.userAdmin, { method: 'GET' });
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('allow'), 'POST');
  });
});
