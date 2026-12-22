import test from 'node:test';
import assert from 'node:assert/strict';

function makeState() {
  return {
    profiles: new Map([
      ['admin-a', { role: 'admin', active: true, revision: 1 }],
      ['admin-b', { role: 'admin', active: true, revision: 1 }],
      ['staff-c', { role: 'registrar', active: true, revision: 1 }],
    ]),
    metadata: new Map([['admin-a', 'admin'], ['admin-b', 'admin'], ['staff-c', 'registrar']]),
    operations: new Map(), audit: [], outbox: [], sessions: new Map([['staff-c', 'active']]),
  };
}

function transition(state, { actor, target, role, key, reason, expectedRevision, failAudit = false }) {
  const actorProfile = state.profiles.get(actor);
  if (!actorProfile?.active || actorProfile.role !== 'admin') throw Error('forbidden');
  if (!['admin', 'executive', 'treasurer', 'registrar', 'collector', 'auditor', 'member'].includes(role)) throw Error('invalid_role');
  if (!reason?.trim() || !key) throw Error('invalid_request');
  const prior = state.operations.get(key);
  const payload = JSON.stringify({ actor, target, role, reason, expectedRevision });
  if (prior) {
    if (prior.payload !== payload) throw Error('idempotency_conflict');
    return { ...prior.result, replayed: true };
  }
  const current = state.profiles.get(target);
  if (!current || current.revision !== expectedRevision) throw Error('stale_revision');
  const next = { ...current, role, revision: current.revision + 1 };
  if (current.role === 'admin' && current.active && (role !== 'admin' || !next.active)) {
    const admins = [...state.profiles.values()].filter(p => p.active && p.role === 'admin').length;
    if (admins <= 1) throw Error('last_active_admin');
  }
  if (failAudit) throw Error('audit_write_failed');
  // Commit profile, operation, audit and outbox as one staged in-memory unit.
  const result = { status: 'reconciliation_pending', revision: next.revision };
  state.profiles.set(target, next);
  state.operations.set(key, { payload, result });
  state.audit.push({ actor, target, revision: next.revision, role });
  state.outbox.push({ target, requestedRevision: next.revision, status: 'pending', attempts: 0 });
  return result;
}

function authorizePrivileged(state, subject) {
  const p = state.profiles.get(subject);
  return Boolean(p?.active && p.role === 'admin');
}

function reconcile(state, index, { metadataFails = false, targetJwt = false, signoutFails = false } = {}) {
  const event = state.outbox[index];
  if (!event || event.status === 'done') return;
  event.attempts++;
  const latest = state.profiles.get(event.target);
  if (!latest) { event.status = 'blocked'; event.error = 'profile_missing'; return; }
  if (metadataFails) { event.status = 'retry'; event.error = 'auth_metadata_unavailable'; return; }
  state.metadata.set(event.target, latest.role);
  event.syncedRevision = latest.revision;
  event.status = 'done';
  event.error = null;
  if (!targetJwt) event.sessionRevocation = 'unavailable_no_target_jwt';
  else if (signoutFails) event.sessionRevocation = 'retry';
  else {
    event.sessionRevocation = 'requested';
    state.sessions.set(event.target, 'revocation_requested');
  }
}

test('transition commits canonical profile, operation, audit and outbox together', () => {
  const s = makeState();
  const r = transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'role change', expectedRevision:1 });
  assert.equal(r.status, 'reconciliation_pending');
  assert.equal(s.profiles.get('staff-c').role, 'member');
  assert.equal(s.operations.size, 1); assert.equal(s.audit.length, 1); assert.equal(s.outbox.length, 1);
});
test('metadata failure leaves retryable outbox and canonical downgrade effective', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 });
  reconcile(s, 0, { metadataFails:true });
  assert.equal(s.outbox[0].status, 'retry');
  assert.equal(s.metadata.get('staff-c'), 'registrar');
  assert.equal(authorizePrivileged(s, 'staff-c'), false);
});
test('retry reconciles metadata to latest canonical profile', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'first', expectedRevision:1 });
  reconcile(s, 0, { metadataFails:true });
  s.profiles.set('staff-c', { role:'auditor', active:true, revision:3 });
  reconcile(s, 0);
  assert.equal(s.metadata.get('staff-c'), 'auditor');
  assert.equal(s.outbox[0].syncedRevision, 3);
});
test('out-of-order old event reads latest profile, never stale payload', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'first', expectedRevision:1 });
  s.profiles.set('staff-c', { role:'registrar', active:false, revision:3 });
  reconcile(s, 0);
  assert.equal(s.metadata.get('staff-c'), 'registrar');
  assert.equal(authorizePrivileged(s, 'staff-c'), false);
});
test('no target JWT is never reported as successful global sign-out', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 });
  reconcile(s, 0);
  assert.equal(s.outbox[0].sessionRevocation, 'unavailable_no_target_jwt');
  assert.equal(s.sessions.get('staff-c'), 'active');
});
test('sign-out failure is separately retryable from metadata sync', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 });
  reconcile(s, 0, { targetJwt:true, signoutFails:true });
  assert.equal(s.outbox[0].status, 'done');
  assert.equal(s.outbox[0].sessionRevocation, 'retry');
  assert.equal(s.metadata.get('staff-c'), 'member');
});
test('successful metadata sync does not imply session revocation', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 });
  reconcile(s, 0);
  assert.equal(s.outbox[0].status, 'done');
  assert.equal(s.outbox[0].sessionRevocation, 'unavailable_no_target_jwt');
});
test('stale Admin metadata cannot authorize downgraded canonical profile', () => {
  const s = makeState();
  transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 });
  s.metadata.set('staff-c', 'admin');
  assert.equal(authorizePrivileged(s, 'staff-c'), false);
});
test('audit failure leaves profile, operation and outbox unchanged', () => {
  const s = makeState();
  assert.throws(() => transition(s, { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1, failAudit:true }), /audit_write_failed/);
  assert.equal(s.profiles.get('staff-c').role, 'registrar');
  assert.equal(s.operations.size, 0); assert.equal(s.audit.length, 0); assert.equal(s.outbox.length, 0);
});
test('same idempotency key replays without duplicate outbox or audit', () => {
  const s = makeState();
  const args = { actor:'admin-a', target:'staff-c', role:'member', key:'k1', reason:'downgrade', expectedRevision:1 };
  transition(s, args); const replay = transition(s, args);
  assert.equal(replay.replayed, true); assert.equal(s.outbox.length, 1); assert.equal(s.audit.length, 1);
});
