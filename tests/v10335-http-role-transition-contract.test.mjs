import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const ROUTE = '/functions/v1/staff-role-transition';
const ALLOWED_ROLES = new Set(['admin', 'executive', 'treasurer', 'registrar', 'collector', 'auditor', 'member']);

function createFixture() {
  return {
    tokenSubjects: new Map([
      ['token-admin-a', 'admin-a'],
      ['token-admin-b', 'admin-b'],
      ['token-registrar', 'registrar-a'],
      ['token-member', 'member-a'],
    ]),
    profiles: [
      { user_id: 'admin-a', app_role: 'admin', is_active: true, version: 1, capabilities: ['staff.role.transition'] },
      { user_id: 'admin-b', app_role: 'admin', is_active: true, version: 1, capabilities: ['staff.role.transition'] },
      { user_id: 'registrar-a', app_role: 'registrar', is_active: true, version: 1, capabilities: [] },
      { user_id: 'member-a', app_role: 'member', is_active: true, version: 1, capabilities: [] },
    ],
    operations: new Map(),
    audit: [],
    lockTail: Promise.resolve(),
    failNextAudit: false,
  };
}

// Serializes all role transitions, modeling one shared transaction-scoped roster lock.
async function withRosterLock(fixture, fn) {
  const previous = fixture.lockTail;
  let release;
  fixture.lockTail = new Promise((resolve) => { release = resolve; });
  await previous;
  try {
    return await fn();
  } finally {
    release();
  }
}

function canonicalPayload(body) {
  return JSON.stringify({
    target_user_id: body.target_user_id,
    app_role: body.app_role,
    is_active: body.is_active,
    reason: body.reason,
    expected_version: body.expected_version,
  });
}

async function transition(fixture, actorId, body) {
  return withRosterLock(fixture, async () => {
    const actors = fixture.profiles.filter((p) => p.user_id === actorId);
    if (actors.length !== 1 || actors[0].is_active !== true ||
        actors[0].app_role !== 'admin' ||
        !actors[0].capabilities.includes('staff.role.transition')) {
      return { status: 403, body: { error: 'actor_not_authorized' } };
    }
    if (!body || typeof body.target_user_id !== 'string' ||
        !ALLOWED_ROLES.has(body.app_role) ||
        typeof body.is_active !== 'boolean' ||
        typeof body.reason !== 'string' || body.reason.trim().length < 5 ||
        typeof body.idempotency_key !== 'string' || body.idempotency_key.trim().length < 8 ||
        !Number.isInteger(body.expected_version)) {
      return { status: 400, body: { error: 'invalid_transition_request' } };
    }

    const requestHash = canonicalPayload(body);
    const prior = fixture.operations.get(body.idempotency_key);
    if (prior) {
      if (prior.actor_id !== actorId || prior.request_hash !== requestHash) {
        return { status: 409, body: { error: 'idempotency_conflict' } };
      }
      return { status: 200, body: { ...prior.result, replayed: true } };
    }

    const targets = fixture.profiles.filter((p) => p.user_id === body.target_user_id);
    if (targets.length !== 1) return { status: 404, body: { error: 'target_missing_or_ambiguous' } };
    const target = targets[0];
    if (target.version !== body.expected_version) {
      return { status: 409, body: { error: 'stale_target_version' } };
    }

    const remainsAdmin = body.app_role === 'admin' && body.is_active === true;
    const activeAdminCount = fixture.profiles.filter((p) =>
      p.app_role === 'admin' && p.is_active === true).length;
    if (!remainsAdmin && target.app_role === 'admin' && target.is_active === true &&
        activeAdminCount <= 1) {
      return { status: 409, body: { error: 'last_active_admin' } };
    }

    // Stage all writes in copies. Commit all three collections only after audit succeeds.
    const nextProfiles = fixture.profiles.map((p) => ({ ...p, capabilities: [...p.capabilities] }));
    const nextOperations = new Map(fixture.operations);
    const nextAudit = [...fixture.audit];
    const nextTarget = nextProfiles.find((p) => p.user_id === body.target_user_id);
    nextTarget.app_role = body.app_role;
    nextTarget.is_active = body.is_active;
    nextTarget.version += 1;

    const result = {
      operation_id: `op-${body.idempotency_key}`,
      target_user_id: nextTarget.user_id,
      app_role: nextTarget.app_role,
      is_active: nextTarget.is_active,
      target_version: nextTarget.version,
      active_admin_count: nextProfiles.filter((p) => p.app_role === 'admin' && p.is_active).length,
    };
    nextOperations.set(body.idempotency_key, {
      actor_id: actorId,
      request_hash: requestHash,
      result,
    });
    nextAudit.push({
      actor_id: actorId,
      target_user_id: nextTarget.user_id,
      operation_id: result.operation_id,
      reason: body.reason,
    });

    if (fixture.failNextAudit) {
      fixture.failNextAudit = false;
      return { status: 500, body: { error: 'audit_write_failed' } };
    }

    fixture.profiles = nextProfiles;
    fixture.operations = nextOperations;
    fixture.audit = nextAudit;
    return { status: 200, body: { ...result, replayed: false } };
  });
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

function buildServer(fixture) {
  return createServer(async (req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname !== ROUTE) return sendJson(res, 404, { error: 'not_found' });
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return sendJson(res, 405, { error: 'method_not_allowed' });
    }
    const header = req.headers.authorization ?? '';
    if (!header.startsWith('Bearer ')) return sendJson(res, 401, { error: 'token_required' });
    const actorId = fixture.tokenSubjects.get(header.slice(7));
    if (!actorId) return sendJson(res, 401, { error: 'invalid_token' });

    let raw = '';
    for await (const chunk of req) {
      raw += chunk;
      if (raw.length > 16_384) return sendJson(res, 413, { error: 'payload_too_large' });
    }
    let body;
    try { body = JSON.parse(raw || '{}'); }
    catch { return sendJson(res, 400, { error: 'invalid_json' }); }

    const result = await transition(fixture, actorId, body);
    return sendJson(res, result.status, result.body);
  });
}

async function withServer(t, fixture, run) {
  const server = buildServer(fixture);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  await run(`http://127.0.0.1:${address.port}`);
}

async function post(baseUrl, token, body) {
  return fetch(baseUrl + ROUTE, {
    method: 'POST',
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

function request(target, overrides = {}) {
  return {
    target_user_id: target,
    app_role: 'registrar',
    is_active: true,
    reason: 'approved role change',
    idempotency_key: 'idem-key-0001',
    expected_version: 1,
    ...overrides,
  };
}

test('active Admin can transition a target and writes operation plus audit', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const response = await post(base, 'token-admin-a', request('member-a'));
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.app_role, 'registrar');
    assert.equal(result.target_version, 2);
    assert.equal(fixture.operations.size, 1);
    assert.equal(fixture.audit.length, 1);
    assert.equal(fixture.audit[0].actor_id, 'admin-a');
  });
});

test('Registrar, Member, and missing token cannot transition roles', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    assert.equal((await post(base, 'token-registrar', request('member-a'))).status, 403);
    assert.equal((await post(base, 'token-member', request('member-a'))).status, 403);
    assert.equal((await post(base, null, request('member-a'))).status, 401);
    assert.equal(fixture.operations.size, 0);
    assert.equal(fixture.audit.length, 0);
  });
});

test('caller-supplied actor and authority fields cannot impersonate Admin', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const response = await post(base, 'token-registrar', request('member-a', {
      actor_id: 'admin-a',
      actor_role: 'admin',
      capability: 'staff.role.transition',
      active_admin_count: 100,
      audit_actor_id: 'admin-a',
    }));
    assert.equal(response.status, 403);
  });
});

test('sole active Admin cannot demote or deactivate itself', async (t) => {
  const fixture = createFixture();
  fixture.profiles = fixture.profiles.filter((p) => p.user_id !== 'admin-b');
  await withServer(t, fixture, async (base) => {
    const response = await post(base, 'token-admin-a', request('admin-a', {
      app_role: 'registrar',
      expected_version: 1,
      idempotency_key: 'sole-admin-key-001',
    }));
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'last_active_admin');
    assert.equal(fixture.profiles.find((p) => p.user_id === 'admin-a').app_role, 'admin');
    assert.equal(fixture.operations.size, 0);
    assert.equal(fixture.audit.length, 0);
  });
});

test('concurrent Admin self-demotions serialize and leave exactly one active Admin', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const [a, b] = await Promise.all([
      post(base, 'token-admin-a', request('admin-a', { idempotency_key: 'race-admin-a-001' })),
      post(base, 'token-admin-b', request('admin-b', { idempotency_key: 'race-admin-b-001' })),
    ]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 409]);
    assert.equal(fixture.profiles.filter((p) => p.app_role === 'admin' && p.is_active).length, 1);
    assert.equal(fixture.operations.size, 1);
    assert.equal(fixture.audit.length, 1);
  });
});

test('same actor and same idempotency payload replays without a second audit', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const body = request('member-a');
    const first = await post(base, 'token-admin-a', body);
    const second = await post(base, 'token-admin-a', body);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal((await second.json()).replayed, true);
    assert.equal(fixture.operations.size, 1);
    assert.equal(fixture.audit.length, 1);
  });
});

test('same idempotency key with changed payload or different actor is rejected', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const body = request('member-a');
    assert.equal((await post(base, 'token-admin-a', body)).status, 200);
    assert.equal((await post(base, 'token-admin-a', request('member-a', {
      app_role: 'auditor',
    }))).status, 409);
    assert.equal((await post(base, 'token-admin-b', body)).status, 409);
    assert.equal(fixture.audit.length, 1);
  });
});

test('stale target version is rejected without writes', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    const response = await post(base, 'token-admin-a', request('member-a', {
      expected_version: 99,
    }));
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error, 'stale_target_version');
    assert.equal(fixture.operations.size, 0);
    assert.equal(fixture.audit.length, 0);
  });
});

test('injected audit failure rolls back profile, operation, and audit together', async (t) => {
  const fixture = createFixture();
  fixture.failNextAudit = true;
  await withServer(t, fixture, async (base) => {
    const response = await post(base, 'token-admin-a', request('member-a'));
    assert.equal(response.status, 500);
    assert.equal(fixture.profiles.find((p) => p.user_id === 'member-a').app_role, 'member');
    assert.equal(fixture.profiles.find((p) => p.user_id === 'member-a').version, 1);
    assert.equal(fixture.operations.size, 0);
    assert.equal(fixture.audit.length, 0);
  });
});

test('invalid role, blank reason, and missing idempotency key are rejected', async (t) => {
  const fixture = createFixture();
  await withServer(t, fixture, async (base) => {
    assert.equal((await post(base, 'token-admin-a', request('member-a', {
      app_role: 'root',
    }))).status, 400);
    assert.equal((await post(base, 'token-admin-a', request('member-a', {
      reason: ' ',
      idempotency_key: 'idem-key-0002',
    }))).status, 400);
    assert.equal((await post(base, 'token-admin-a', request('member-a', {
      idempotency_key: '',
    }))).status, 400);
    assert.equal(fixture.operations.size, 0);
    assert.equal(fixture.audit.length, 0);
  });
});
