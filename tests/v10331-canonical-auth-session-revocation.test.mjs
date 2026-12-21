import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const doc = readFileSync(new URL('../docs/V10331-canonical-auth-session-revocation.md', import.meta.url), 'utf8');

function authorize({ jwtRole, profile }) {
  // jwtRole is intentionally ignored: authorization comes from the live profile.
  if (!profile || profile.is_active !== true) return false;
  return profile.app_role === 'admin' && profile.capabilities?.includes('staff.manage') === true;
}

function desiredMetadataFromCurrentProfile(profile) {
  return { app_role: profile.app_role, app_active: profile.is_active === true };
}

function reconcileDecision({ eventRevision, currentRevision, targetJwtAvailable, metadataRevision }) {
  if (eventRevision !== currentRevision || metadataRevision !== currentRevision) {
    return { status: 'reconcile_latest_revision', revision: currentRevision };
  }
  if (!targetJwtAvailable) return { status: 'revocation_unavailable', metadataSynced: true };
  return { status: 'metadata_synced_session_revocation_attempt_required' };
}

function sensitiveSessionAllowed({ sessionId, sessionRowExists, lookupSucceeded }) {
  if (!lookupSucceeded) return false;
  return typeof sessionId === 'string' && sessionId.length > 0 && sessionRowExists === true;
}

test('stale Admin JWT cannot override canonical Registrar profile', () => {
  assert.equal(authorize({ jwtRole: 'admin', profile: { app_role: 'registrar', is_active: true, capabilities: [] } }), false);
});

test('stale Admin JWT cannot override inactive canonical profile', () => {
  assert.equal(authorize({ jwtRole: 'admin', profile: { app_role: 'admin', is_active: false, capabilities: ['staff.manage'] } }), false);
});

test('current canonical Admin profile with explicit capability is authorized', () => {
  assert.equal(authorize({ jwtRole: 'member', profile: { app_role: 'admin', is_active: true, capabilities: ['staff.manage'] } }), true);
});

test('outbox event payload is not the desired metadata source', () => {
  const staleEvent = { app_role: 'admin', is_active: true, revision: 4 };
  const latestProfile = { app_role: 'registrar', is_active: true };
  assert.deepEqual(desiredMetadataFromCurrentProfile(latestProfile), { app_role: 'registrar', app_active: true });
  assert.notDeepEqual(desiredMetadataFromCurrentProfile(latestProfile), { app_role: staleEvent.app_role, app_active: staleEvent.is_active });
});

test('stale outbox revision requires reconciliation to latest profile revision', () => {
  assert.deepEqual(reconcileDecision({ eventRevision: 4, currentRevision: 5, targetJwtAvailable: false, metadataRevision: 4 }), {
    status: 'reconcile_latest_revision', revision: 5
  });
});

test('missing target JWT never reports global session revocation as successful', () => {
  assert.deepEqual(reconcileDecision({ eventRevision: 5, currentRevision: 5, targetJwtAvailable: false, metadataRevision: 5 }), {
    status: 'revocation_unavailable', metadataSynced: true
  });
});

test('metadata sync completion alone does not mean session revocation completed', () => {
  const result = reconcileDecision({ eventRevision: 7, currentRevision: 7, targetJwtAvailable: true, metadataRevision: 7 });
  assert.equal(result.status, 'metadata_synced_session_revocation_attempt_required');
});

test('sensitive action rejects revoked/missing session row', () => {
  assert.equal(sensitiveSessionAllowed({ sessionId: 'session-1', sessionRowExists: false, lookupSucceeded: true }), false);
});

test('sensitive action fails closed when session lookup is unavailable', () => {
  assert.equal(sensitiveSessionAllowed({ sessionId: 'session-1', sessionRowExists: true, lookupSucceeded: false }), false);
});

test('sensitive action accepts a present session row', () => {
  assert.equal(sensitiveSessionAllowed({ sessionId: 'session-1', sessionRowExists: true, lookupSucceeded: true }), true);
});

test('design explicitly prevents unsupported user-id-only sign-out assumptions', () => {
  assert.match(doc, /requires a target user's JWT/i);
  assert.match(doc, /A user ID alone is not a substitute/i);
  assert.match(doc, /do not call `signOut\(userId, 'global'\)` and assume it is valid/i);
});

test('design documents access JWT validity after refresh-token revocation', () => {
  assert.match(doc, /already-issued access JWT can remain cryptographically valid until expiry/i);
});

test('design keeps auth.sessions private and avoids direct mutation', () => {
  assert.match(doc, /Never expose `auth\.sessions` to clients/i);
  assert.match(doc, /Do not mutate Supabase-managed Auth tables directly/i);
});

test('design requires atomic profile, audit, idempotency and outbox commit', () => {
  assert.match(doc, /update the canonical profile and increment its revision/i);
  assert.match(doc, /write the idempotency operation result and audit event/i);
  assert.match(doc, /insert an Auth-reconciliation outbox event/i);
  assert.match(doc, /roll back all of the above if any audit\/outbox write fails/i);
});

test('design requires latest-revision reconciliation after external Auth update', () => {
  assert.match(doc, /Re-read canonical revision after the Auth call/i);
  assert.match(doc, /stale metadata writes and converge by re-reading the latest canonical revision/i);
});

test('design forbids claiming Production parity from this model test', () => {
  assert.match(doc, /does not prove live endpoint, RLS, PostgREST, or Auth API behavior/i);
});
