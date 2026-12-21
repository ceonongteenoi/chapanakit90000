import test from 'node:test';
import assert from 'node:assert/strict';

// Deterministic local HTTP boundary model. No network calls and no real credentials.
const ROUTES = {
  legacyAdminUsers: '/functions/v1/admin-users',
  legacyStaffAdmin: '/functions/v1/staff-admin',
  canonicalUserAdmin: '/functions/v1/v67-user-admin',
};

function makeHarness({ profiles, tokenSubjects, profileLookup = 'ok' }) {
  const calls = [];
  async function request(path, { authorization, body = {} } = {}) {
    calls.push({ path, authorization: Boolean(authorization) });
    if (path === ROUTES.legacyAdminUsers || path === ROUTES.legacyStaffAdmin) {
      return { status: 410, body: { error: 'endpoint_retired' } };
    }
    if (path !== ROUTES.canonicalUserAdmin) return { status: 404, body: {} };
    if (!authorization?.startsWith('Bearer ')) return { status: 401, body: { error: 'unauthorized' } };
    const token = authorization.slice(7);
    const subject = tokenSubjects[token];
    if (!subject) return { status: 401, body: { error: 'invalid_token' } };
    if (profileLookup !== 'ok') return { status: 503, body: { error: 'authorization_unavailable' } };
    const matches = profiles.filter((p) => p.user_id === subject);
    if (matches.length !== 1) return { status: 403, body: { error: 'profile_not_authoritative' } };
    const profile = matches[0];
    if (!profile.is_active || profile.app_role !== 'admin') {
      return { status: 403, body: { error: 'forbidden' } };
    }
    // Caller-supplied authorization fields are ignored; only server profile controls this mock.
    return { status: 200, body: { ok: true, actor: subject, action: 'authorized' } };
  }
  return { request, calls };
}

test('legacy admin-users route fails closed even with stale Admin token', async () => {
  const h = makeHarness({ profiles: [], tokenSubjects: { oldAdmin: 'u1' } });
  const r = await h.request(ROUTES.legacyAdminUsers, { authorization: 'Bearer oldAdmin' });
  assert.equal(r.status, 410);
});

test('legacy staff-admin route fails closed even with stale Admin token', async () => {
  const h = makeHarness({ profiles: [], tokenSubjects: { oldAdmin: 'u1' } });
  const r = await h.request(ROUTES.legacyStaffAdmin, { authorization: 'Bearer oldAdmin' });
  assert.equal(r.status, 410);
});

test('active canonical Admin is authorized', async () => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'admin', is_active: true }],
    tokenSubjects: { valid: 'u1' },
  });
  const r = await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer valid' });
  assert.equal(r.status, 200);
});

test('downgraded Admin with stale Admin token is denied', async () => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'registrar', is_active: true }],
    tokenSubjects: { staleAdminJwt: 'u1' },
  });
  const r = await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer staleAdminJwt' });
  assert.equal(r.status, 403);
});

test('inactive Admin with stale Admin token is denied', async () => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'admin', is_active: false }],
    tokenSubjects: { staleAdminJwt: 'u1' },
  });
  const r = await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer staleAdminJwt' });
  assert.equal(r.status, 403);
});

test('Registrar and Member are denied', async (t) => {
  for (const role of ['registrar', 'member']) {
    await t.test(role, async () => {
      const h = makeHarness({
        profiles: [{ user_id: 'u1', app_role: role, is_active: true }],
        tokenSubjects: { token: 'u1' },
      });
      const r = await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' });
      assert.equal(r.status, 403);
    });
  }
});

test('missing, invalid and unverifiable bearer tokens fail closed', async (t) => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'admin', is_active: true }],
    tokenSubjects: {},
  });
  await t.test('missing', async () => {
    assert.equal((await h.request(ROUTES.canonicalUserAdmin)).status, 401);
  });
  await t.test('invalid', async () => {
    assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer unknown' })).status, 401);
  });
});

test('missing or ambiguous canonical profile fails closed', async (t) => {
  await t.test('missing', async () => {
    const h = makeHarness({ profiles: [], tokenSubjects: { token: 'u1' } });
    assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' })).status, 403);
  });
  await t.test('ambiguous', async () => {
    const p = { user_id: 'u1', app_role: 'admin', is_active: true };
    const h = makeHarness({ profiles: [p, p], tokenSubjects: { token: 'u1' } });
    assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' })).status, 403);
  });
});

test('profile lookup outage fails closed rather than trusting token metadata', async () => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'admin', is_active: true }],
    tokenSubjects: { token: 'u1' },
    profileLookup: 'unavailable',
  });
  assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' })).status, 503);
});

test('caller cannot spoof actor, role, active state, capability, or Admin count', async () => {
  const h = makeHarness({
    profiles: [{ user_id: 'u1', app_role: 'registrar', is_active: true }],
    tokenSubjects: { token: 'u1' },
  });
  const r = await h.request(ROUTES.canonicalUserAdmin, {
    authorization: 'Bearer token',
    body: { actor_id: 'u2', app_role: 'admin', is_active: true, capability: 'admin.users.write', active_admin_count: 99 },
  });
  assert.equal(r.status, 403);
});

test('authorization boundary checks the current profile on every request', async () => {
  const profiles = [{ user_id: 'u1', app_role: 'admin', is_active: true }];
  const h = makeHarness({ profiles, tokenSubjects: { token: 'u1' } });
  assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' })).status, 200);
  profiles[0].app_role = 'registrar';
  assert.equal((await h.request(ROUTES.canonicalUserAdmin, { authorization: 'Bearer token' })).status, 403);
  assert.equal(h.calls.length, 2);
});

test('test source makes no outbound HTTP requests', async () => {
  const source = await import('node:fs/promises');
  const content = await source.readFile(new URL(import.meta.url), 'utf8');
  assert.doesNotMatch(content, /fetch\s*\(|https?:\/\//);
});
