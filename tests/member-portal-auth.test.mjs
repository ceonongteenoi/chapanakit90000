import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeMemberUsername, validateMemberPassword, memberCredentialIsActivated } from "../supabase/functions/member-portal/member-credentials.mjs";
import { getTrustedClientIp, normalizeClientIp, MEMBER_PORTAL_RATE_LIMITS } from "../supabase/functions/member-portal/member-portal-rate-limit.mjs";

test("normalizes member usernames and enforces allowed characters and length",()=>{
  assert.equal(normalizeMemberUsername("  Member_01 "), "member_01");
  for (const value of ["abc","this_username_is_way_too_long","member.name","สมาชิก","bad name",""]) assert.equal(normalizeMemberUsername(value),null);
});
test("accepts passwords from 6 to 128 characters without control characters",()=>{
  assert.equal(validateMemberPassword("123456"),true);
  assert.equal(validateMemberPassword("a".repeat(128)),true);
  assert.equal(validateMemberPassword("12345"),false);
  assert.equal(validateMemberPassword("a".repeat(129)),false);
  assert.equal(validateMemberPassword("abc\n123"),false);
});
test("requires a complete PBKDF2 credential set before member login",()=>{
  assert.equal(memberCredentialIsActivated({username:"member01",password_hash:"h",password_salt:"s",password_iterations:310000}),true);
  assert.equal(memberCredentialIsActivated({username:null,password_hash:null,password_salt:null,password_iterations:null}),false);
  assert.equal(memberCredentialIsActivated({username:"member01",password_hash:"h",password_salt:"s",password_iterations:10}),false);
});
test("portal source supports activation, username/password login and secure account maintenance",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  for(const token of ['action==="member_activate"','action==="member_login"','action==="member_change_password"','action==="member_change_username"','PBKDF2','member_activate','username:null,password_salt:null,password_hash:null']) assert.ok(source.includes(token),token);
  assert.ok(!source.includes('action==="member_change_pin"'));
});
test("login UI uses username/password and provides first-time activation",async()=>{
  const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
  for(const token of ['name="username"','name="password"','data-form="memberActivate"',"action:'member_activate'",'F.memberLogin=f=>memberLogin(f.username.value.trim(),f.password.value)']) assert.ok(html.includes(token),token);
  assert.ok(!html.includes('name="idCard" type="text" inputmode="numeric" pattern="[0-9]{13}" maxlength="13" autocomplete="off" placeholder="กรอกเลขบัตรประชาชน 13 หลัก"'));
});

test("migration adds case-insensitive unique usernames and PBKDF2 credential constraints without changing RLS",async()=>{
  const sql=await readFile(new URL("../supabase/source-only-migrations/20261217084500_member_portal_username_password.sql",import.meta.url),"utf8");
  assert.match(sql,/create unique index if not exists v67_member_portal_credentials_username_uq[\s\S]*lower\(username\)/i);
  assert.match(sql,/password_iterations is not null and password_iterations between 100000 and 500000/i);
  assert.match(sql,/username ~ '\^\[a-z0-9_\]\{4,20\}\$'/i);
  assert.doesNotMatch(sql,/enable row level security|grant .* to (anon|authenticated)/i);
});

test("edge lockout accounting uses atomic database RPCs rather than read-modify-write counters",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  assert.equal((source.match(/v67_member_portal_record_failed_attempt/g)||[]).length,2);
  assert.equal((source.match(/v67_member_portal_record_success/g)||[]).length,2);
  assert.doesNotMatch(source,/const fails=\(cred\.failed_attempts\|\|0\)\+1/);
  assert.doesNotMatch(source,/reply\(429,\{error:/);
});
test("password verifier rejects iteration counts outside the approved range",()=>{
  assert.equal(memberCredentialIsActivated({username:"valid_01",password_hash:"h",password_salt:"s",password_iterations:500001}),false);
});
test("atomic lockout migration serializes concurrent attempts and restricts RPC execution",async()=>{
  const sql=await readFile(new URL("../supabase/source-only-migrations/20261217100000_member_portal_atomic_lockout.sql",import.meta.url),"utf8");
  assert.match(sql,/for update/i);
  assert.match(sql,/v_attempts\s*:=\s*least/i);
  assert.match(sql,/interval '15 minutes'/i);
  assert.match(sql,/revoke all on function public\.v67_member_portal_record_failed_attempt\(uuid\) from public, anon, authenticated/i);
  assert.match(sql,/grant execute on function public\.v67_member_portal_record_failed_attempt\(uuid\) to service_role/i);
  assert.match(sql,/grant execute on function public\.v67_member_portal_record_success\(uuid\) to service_role/i);
});

test("unknown and locked credentials use a dummy PBKDF2 workload and generic responses",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  assert.match(source,/const DUMMY_SALT = new Uint8Array\(16\)/);
  assert.match(source,/if\(!member\) \{ await derive\(pin,DUMMY_SALT,ITERATIONS\); return reply\(401,\{error:GENERIC\}\); \}/);
  assert.match(source,/if\(!cred\|\|!memberCredentialIsActivated\(cred\)\) \{\s*await derive\(password,DUMMY_SALT,ITERATIONS\)/);
  assert.doesNotMatch(source,/reply\(429,\{error:/);
});
test("expired lockouts are reset only by serialized database RPCs",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  assert.doesNotMatch(source,/update\(\{failed_attempts:0,locked_until:null\}\)/);
  assert.match(source,/v67_member_portal_record_success/);
  assert.match(source,/locked_until\.is\.null,locked_until\.lte\./);
});

test("credential lifecycle actions require audit event insertion and revoke other sessions",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  assert.match(source,/async function recordPortalEvent\(db:any,event:Record<string,unknown>\)/);
  assert.match(source,/if\(error\) throw error;\s*\}/);
  assert.equal((source.match(/await recordPortalEvent\(db,/g)||[]).length,6);
  const usernameSection=source.slice(source.indexOf('if(action==="member_change_username")'),source.indexOf('if(action==="member_logout")'));
  assert.match(usernameSection,/action:"username_change"/);
  assert.match(usernameSection,/\.neq\("id",session\.id\)/);
  assert.match(source,/password_updated_at:new Date\(\)\.toISOString\(\)\s*\}\)\.eq\("member_id",member\.id\)/);
});


test("member portal rate limits accept only the gateway client-IP header and reject spoofable forwarding lists",()=>{
  assert.equal(getTrustedClientIp(new Headers({"cf-connecting-ip":"203.0.113.7","x-forwarded-for":"198.51.100.99"})),"203.0.113.7");
  assert.equal(getTrustedClientIp(new Headers({"x-forwarded-for":"198.51.100.99"})),null);
  assert.equal(getTrustedClientIp(new Headers({"cf-connecting-ip":"203.0.113.7, 198.51.100.99"})),null);
  assert.equal(normalizeClientIp("999.1.1.1"),null);
  assert.equal(normalizeClientIp("2001:db8::1"),"2001:db8::1");
});

test("public member login and activation have separate conservative fixed-window policies",()=>{
  assert.deepEqual(MEMBER_PORTAL_RATE_LIMITS.member_login,{limit:60,windowSeconds:600});
  assert.deepEqual(MEMBER_PORTAL_RATE_LIMITS.member_activate,{limit:20,windowSeconds:600});
});

test("member portal applies IP rate limits before password hashing and fails closed without trusted IP",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  assert.match(source,/getTrustedClientIp\(req\.headers\)/);
  assert.match(source,/v67_member_portal_check_ip_rate_limit/);
  assert.match(source,/HMAC/);
  assert.match(source,/if\s*\(!clientIp\)\s*return\s*\{blocked:true,status:503/);
  assert.match(source,/status:429,retryAfter/);
  assert.ok(source.indexOf("enforcePublicRateLimit(req,db,action,serviceKey)") < source.indexOf('if(action==="member_activate")'));
  assert.doesNotMatch(source,/headers\.get\(["']x-forwarded-for["']\)/i);
});

test("IP rate-limit migration uses atomic upsert, RLS and service-role-only RPC access",async()=>{
  const sql=await readFile(new URL("../supabase/source-only-migrations/20261217120000_member_portal_ip_rate_limit.sql",import.meta.url),"utf8");
  assert.match(sql,/on conflict \(key_hash\) do update/i);
  assert.match(sql,/enable row level security/i);
  assert.match(sql,/revoke all on table public\.v67_member_portal_ip_rate_limits from public, anon, authenticated, service_role/i);
  assert.match(sql,/revoke all on function public\.v67_member_portal_check_ip_rate_limit\(text, integer, integer\)\s+from public, anon, authenticated/i);
  assert.match(sql,/grant execute on function public\.v67_member_portal_check_ip_rate_limit\(text, integer, integer\)\s+to service_role/i);
  assert.doesNotMatch(sql,/inet\s+not null|client_ip\s+inet/i);
});

test("successful member login relies on the atomic success RPC and has no second counter reset write",async()=>{
  const source=await readFile(new URL("../supabase/functions/member-portal/index.ts",import.meta.url),"utf8");
  const section=source.slice(source.indexOf('if(action==="member_login")'),source.indexOf('if(["member_me"'));
  assert.match(section,/verifyPassword\(db,username,password\)/);
  assert.doesNotMatch(section,/failed_attempts:0|locked_until:null/);
});
