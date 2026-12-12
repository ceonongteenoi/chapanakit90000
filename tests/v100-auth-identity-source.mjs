import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function section(startMarker, endMarker, label) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker, start);
  assert.ok(start >= 0 && end > start, 'missing source section: ' + label);
  return html.slice(start, end);
}

// Member Portal login must use the dedicated endpoint and send credentials only for login.
const login = section("async function mpLogin", "async function mpMemberPortalTab", "Member Portal login");
assert.match(login, /functions\/v1\/member-portal/);
assert.match(login, /action:'member_login',id_card:idCard,pin/);
assert.match(login, /j\.session_token/);
assert.match(login, /sessionStorage\.setItem\('mp_session',MP\.token\)/);

// Follow-up requests must carry the short-lived member session as a Bearer token.
const portal = section("async function mpRequest", "function mpTabs", "Member Portal request transport");
assert.match(portal, /Authorization:'Bearer '\+token/);
assert.match(portal, /JSON\.stringify\(\{action,\.\.\.payload\}\)/);
assert.match(portal, /member_change_pin/);

// The sync client forwards caller payload; this is a server validation boundary, not proof of authorization.
const sync = section("async function v70SyncRequest", "async function v70SyncProbe", "V70 Sync transport");
assert.match(sync, /payload:command\.payload\|\|\{\}/);
assert.match(sync, /functions\/v1\/v70-sync/);
assert.match(sync, /Prepared but deliberately not wired to business forms/);

// User-admin endpoint receives a client-built body and therefore must enforce authorization server-side.
const adminCall = html.indexOf("functions/v1/v67-user-admin");
assert.ok(adminCall >= 0, 'missing v67-user-admin endpoint call');
const adminWindow = html.slice(Math.max(0, adminCall - 1200), adminCall + 500);
assert.match(adminWindow, /Authorization:'Bearer '\+SB\.cfg\.sess\.at/);

// Repository currently contains no Edge Function implementation source to inspect.
const functionSourceDir = new URL('../supabase/functions/', import.meta.url);
assert.equal(fs.existsSync(functionSourceDir), false,
  'Edge Function source availability changed; perform a fresh server-side review before relying on this audit');

console.log('V100.31 auth identity source gate: PASS');
console.log('Verified client call sites: member-portal, v70-sync, v67-user-admin.');
console.log('Security boundary: client payload fields are untrusted; server must derive identity/scope from verified auth context.');
console.log('LIMITATION: Edge Function implementation and Storage policies are absent from this repository branch; no server behavior was tested.');
