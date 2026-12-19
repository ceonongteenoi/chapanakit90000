import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const core = read('../supabase/migrations/20261129150434_v67_core_schema_and_rls.sql');
const security = read('../supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql');
const fixture = read('./postgres/v10194-gotrue-postgrest-pii.sql');

const auditTable = core.match(/create table if not exists public\\.v67_audit_events \\(([\\s\\S]*?)\\n\\);/i)?.[1];
assert.ok(auditTable, 'V67 production audit_events table definition must exist');
for (const column of [
  /id bigint generated always as identity primary key/i,
  /event_at timestamptz not null/i,
  /actor_id uuid references auth\\.users\\(id\\)/i,
  /actor_role text/i,
  /action text not null/i,
  /entity_type text not null/i,
  /entity_id text/i,
  /tambon_id uuid references public\\.v67_tambons\\(id\\)/i,
  /changed_fields text\\[\\] not null default '\\{\\}'/i,
  /prev_hash text/i,
  /event_hash text not null/i,
  /metadata jsonb not null default '\\{\\}'::jsonb/i,
]) assert.match(auditTable, column, 'Production audit schema is missing: ' + column);

const auditStart = security.indexOf('create or replace function private.v67_audit_row()');
assert.notEqual(auditStart, -1, 'Production V67 audit trigger function must exist');
const auditEnd = security.indexOf('$$;', auditStart);
assert.notEqual(auditEnd, -1, 'Production V67 audit trigger function must terminate');
const auditFunction = security.slice(auditStart, auditEnd);
assert.match(auditFunction, /pg_advisory_xact_lock\\(hashtext\\('v67_audit_chain'\\)\\)/);
assert.match(auditFunction, /array_agg\\(k order by k\\)/i);
assert.match(auditFunction, /v_prev \\| '\\|' \\| v_at::text \\| '\\|' \\| coalesce\\(v_actor::text,'SYSTEM'\\)/);
assert.match(auditFunction, /coalesce\\(v_role,''\\) \\| '\\|' \\| v_action \\| '\\|' \\| tg_table_name/);
assert.match(auditFunction, /coalesce\\(v_entity_id,''\\) \\| '\\|' \\| array_to_string\\(coalesce\\(v_fields,'\\{\\}'\\),'\\|'\\)/);
assert.match(auditFunction, /'{}'::jsonb/);
assert.match(security, /'v67_applications'|v67_applications/i, 'V67 application table must be included in the production audit trigger set');

const readStart = fixture.indexOf('create function v10194_fixture.read_application(');
assert.notEqual(readStart, -1, 'Disposable PII RPC fixture must exist');
const readEnd = fixture.indexOf('$fn$;', readStart);
assert.notEqual(readEnd, -1, 'Disposable PII RPC fixture must terminate');
const readFunction = fixture.slice(readStart, readEnd);
assert.match(readFunction, /pg_advisory_xact_lock\\(hashtext\\('v67_audit_chain'\\)\\)/);
assert.match(readFunction, /v_prev \\| '\\|' \\| v_event_at::text \\| '\\|' \\| coalesce\\(v_actor::text,'SYSTEM'\\)/);
assert.match(readFunction, /coalesce\\(v_actor_role,''\\) \\| '\\|' \\|PII_READ\\|v67_applications\\|/);
assert.match(readFunction, /array_to_string\\(coalesce\\(v_changed_fields,'\\{\\}'\\),'\\|'\\)/);
assert.match(readFunction, /array\\['address','beneficiary','contact','identity'\\]/);
assert.match(readFunction, /'v67_applications'/);
assert.match(readFunction, /'\\{\\}'::jsonb/);

process.stdout.write('V101.97 production V67 audit schema/hash contract matches the disposable PII audit fixture.\\n');
