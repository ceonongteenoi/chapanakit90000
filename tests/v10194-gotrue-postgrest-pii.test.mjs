import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const authUrl = process.env.GOTRUE_URL || 'http://127.0.0.1:9999';
const postgrestUrl = process.env.POSTGREST_URL || 'http://127.0.0.1:3000';
const pgContainer = process.env.PG_CONTAINER_ID;
const applicationId = '99999999-9999-4999-8999-999999999999';
const password = 'V10194-Synthetic-Only-Password-2026!';
assert.ok(pgContainer, 'PG_CONTAINER_ID must be set');

function sql(query) {
  return execFileSync('docker', [
    'exec', '-i', pgContainer, 'psql', '-U', 'postgres', '-d', 'app_test',
    '-v', 'ON_ERROR_STOP=1', '-Atc', query,
  ], { encoding: 'utf8' }).trim();
}

function decodePayload(jwt) {
  const parts = jwt.split('.');
  assert.equal(parts.length, 3, 'GoTrue must return a JWT');
  return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
}

async function signUp(label) {
  const response = await fetch(authUrl + '/signup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      email: 'v10194-' + label + '@example.test',
      password,
      data: { test_fixture: 'v10194' },
    }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, 'GoTrue signup failed for ' + label + ': ' + JSON.stringify(body));
  assert.ok(body.access_token, 'GoTrue did not issue an access token for ' + label);
  assert.ok(body.user && body.user.id, 'GoTrue did not return a user id for ' + label);
  const claims = decodePayload(body.access_token);
  assert.equal(claims.sub, body.user.id, 'JWT sub must match the GoTrue user id');
  assert.equal(claims.role, 'authenticated', 'JWT role must be authenticated');
  assert.equal(claims.aud, 'authenticated', 'JWT audience must be authenticated');
  return { id: body.user.id, token: body.access_token, claims };
}

const actors = await Promise.all([
  signUp('admin'),
  signUp('admin-override-false'),
  signUp('registrar-tambon-a'), signUp('registrar-tambon-b'),
  signUp('registrar-tambon-c'), signUp('registrar-tambon-d'),
  signUp('registrar-default'), signUp('registrar-denied'), signUp('registrar-malformed'),
  signUp('registrar-inactive'),
  signUp('executive'), signUp('treasurer'), signUp('collector'),
  signUp('auditor'), signUp('member'),
]);
const [admin, adminOverrideFalse, registrarA, registrarB, registrarC, registrarD,
  registrarDefault, registrarDenied, registrarMalformed, inactive,
  executive, treasurer, collector, auditor, member] = actors;

function uuid(value) {
  assert.match(value, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
  return value;
}
const seedSql = [
  "insert into v10194_fixture.profiles(user_id,app_role,is_active,tambon_id,permission_overrides) values",
  "('" + uuid(admin.id) + "','admin',true,null,'{}'),",
  "('" + uuid(adminOverrideFalse.id) + "','admin',true,null,jsonb_build_object('applications.read',false)),",
  "('" + uuid(registrarA.id) + "','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(registrarB.id) + "','registrar',true,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',jsonb_build_object('applications.read',true)),",
  "('" + uuid(registrarC.id) + "','registrar',true,'cccccccc-cccc-4ccc-8ccc-cccccccccccc',jsonb_build_object('applications.read',true)),",
  "('" + uuid(registrarD.id) + "','registrar',true,'dddddddd-dddd-4ddd-8ddd-dddddddddddd',jsonb_build_object('applications.read',true)),",
  "('" + uuid(registrarDefault.id) + "','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','{}'),",
  "('" + uuid(registrarDenied.id) + "','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',false)),",
  "('" + uuid(registrarMalformed.id) + "','registrar',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read','not-a-boolean')),",
  "('" + uuid(inactive.id) + "','registrar',false,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(executive.id) + "','executive',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(treasurer.id) + "','treasurer',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(collector.id) + "','collector',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(auditor.id) + "','auditor',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true)),",
  "('" + uuid(member.id) + "','member',true,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jsonb_build_object('applications.read',true));"
].join('\n');
execFileSync('docker', [
  'exec', '-i', pgContainer, 'psql', '-U', 'postgres', '-d', 'app_test', '-v', 'ON_ERROR_STOP=1'
], { input: seedSql, stdio: ['pipe', 'inherit', 'inherit'] });

async function rpc(token) {
  return fetch(postgrestUrl + '/rpc/read_application', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + token,
      'content-type': 'application/json',
      'content-profile': 'v10194_fixture',
      accept: 'application/json',
    },
    body: JSON.stringify({ p_application_id: applicationId }),
  });
}

const allowed = await rpc(registrarA.token);
assert.equal(allowed.status, 200, 'GoTrue-issued same-tambon Registrar JWT should be authorized');
const dto = await allowed.json();
assert.equal(dto.applicationNo, 'APP-SYN-004');
assert.equal(dto.idCardLast4, '0123', 'formatted ID-card value must normalize to its final four digits');
for (const field of ['health', 'phone', 'idc']) {
  assert.equal(field in dto, false, 'DTO must not expose ' + field);
}
for (const [label, actor] of [
  ['Registrar in tambon B', registrarB], ['Registrar in tambon C', registrarC],
  ['Registrar in tambon D', registrarD], ['Registrar with explicit deny override', registrarDenied],
  ['Registrar with malformed override', registrarMalformed], ['inactive Registrar', inactive],
  ['Executive', executive], ['Treasurer', treasurer], ['Collector', collector],
  ['Auditor', auditor], ['Member', member],
]) {
  const response = await rpc(actor.token);
  assert.notEqual(response.status, 200, label + ' must be denied application PII access');
}
const defaultRegistrarResponse = await rpc(registrarDefault.token);
assert.equal(defaultRegistrarResponse.status, 200, 'Registrar with no override must inherit the production role default');
const adminResponse = await rpc(admin.token);
assert.equal(adminResponse.status, 200, 'GoTrue-issued Admin JWT should be authorized');
const adminOverrideFalseResponse = await rpc(adminOverrideFalse.token);
assert.equal(adminOverrideFalseResponse.status, 200, 'Admin remains authorized even when a permission override is false');

const tamperedParts = registrarA.token.split('.');
tamperedParts[2] = Buffer.alloc(32, 0).toString('base64url');
const invalidResponse = await rpc(tamperedParts.join('.'));
assert.equal(invalidResponse.status, 401, 'tampered GoTrue-issued JWT must be rejected');

const directRead = await fetch(postgrestUrl + '/applications?id=eq.' + applicationId, {
  headers: {
    authorization: 'Bearer ' + admin.token,
    'accept-profile': 'v10194_fixture',
    accept: 'application/json',
  },
});
assert.notEqual(directRead.status, 200, 'authenticated role must not read application table directly');

// A failed audit insert must abort the RPC and roll back the protected read.
const auditBeforeFailure = Number(sql("select count(*) from v10194_fixture.audit_events where action='PII_READ'"));
sql("create or replace function v10194_fixture.reject_audit_insert() returns trigger language plpgsql as $$ begin raise exception 'synthetic_audit_failure'; end $$; create trigger reject_audit_insert before insert on v10194_fixture.audit_events for each row execute function v10194_fixture.reject_audit_insert();");
const auditFailure = await rpc(admin.token);
assert.notEqual(auditFailure.status, 200, 'PII read must fail when audit append fails');
const auditAfterFailure = Number(sql("select count(*) from v10194_fixture.audit_events where action='PII_READ'"));
assert.equal(auditAfterFailure, auditBeforeFailure, 'failed audit append must not leave a PII_READ audit row');
sql("drop trigger reject_audit_insert on v10194_fixture.audit_events; drop function v10194_fixture.reject_audit_insert();");

// Concurrent reads must all succeed and serialize the append-only audit hash chain.
const concurrentReads = await Promise.all(Array.from({ length: 5 }, () => rpc(registrarA.token)));
assert.ok(concurrentReads.every(response => response.status === 200), 'all concurrent authorized reads must succeed');
const finalAuditCount = Number(sql("select count(*) from v10194_fixture.audit_events where action='PII_READ'"));
assert.equal(finalAuditCount, 9, 'four initial reads plus five concurrent reads must produce nine audit rows');

process.stdout.write('V101.94 GoTrue-issued JWT integration, audit rollback, and concurrency passed.\\n');
