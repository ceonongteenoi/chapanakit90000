import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');

// Member Portal login is located by its action literal because the surrounding
// event handler is embedded in the app's delegated event dispatcher.
const loginAt = html.indexOf("action:'member_login'");
assert.ok(loginAt > 0, 'missing Member Portal login action');
const login = html.slice(loginAt - 1400, loginAt + 1200);
assert.match(login, /functions\/v1\/member-portal/);
assert.match(login, /id_card:idCard,pin/);
assert.match(login, /j\.session_token/);
assert.match(login, /sessionStorage\.setItem\('mp_session',MP\.token\)/);

// Follow-up requests must carry the short-lived member session as a Bearer token.
const portalStart = html.indexOf('async function mpRequest');
const portalEnd = html.indexOf('function mpTabs', portalStart);
assert.ok(portalStart >= 0 && portalEnd > portalStart, 'missing Member Portal request transport');
const portal = html.slice(portalStart, portalEnd);
assert.match(portal, /Authorization:'Bearer '\+token/);
assert.match(portal, /JSON\.stringify\(\{action,\.\.\.payload\}\)/);
assert.match(portal, /member_change_pin/);

// The sync client forwards caller payload; this is a server validation boundary, not proof of authorization.
const syncStart = html.indexOf('async function v70SyncRequest');
const syncEnd = html.indexOf('async function v70SyncProbe', syncStart);
assert.ok(syncStart >= 0 && syncEnd > syncStart, 'missing V70 Sync transport');
const sync = html.slice(syncStart, syncEnd);
assert.match(sync, /payload:command\.payload\|\|\{\}/);
assert.match(sync, /functions\/v1\/v70-sync/);
assert.match(html.slice(Math.max(0, syncStart - 350), syncStart), /Prepared but deliberately not wired to business forms/);

// User-admin endpoint receives a client-built body and therefore must enforce authorization server-side.
const adminCall = html.indexOf('functions/v1/v67-user-admin');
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
