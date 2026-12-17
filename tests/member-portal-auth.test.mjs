import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizeMemberUsername, validateMemberPassword, memberCredentialIsActivated } from "../supabase/functions/member-portal/member-credentials.mjs";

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
  const sql=await readFile(new URL("../supabase/migrations/20261217084500_member_portal_username_password.sql",import.meta.url),"utf8");
  assert.match(sql,/create unique index if not exists v67_member_portal_credentials_username_uq[\s\S]*lower\(username\)/i);
  assert.match(sql,/password_iterations is not null and password_iterations between 100000 and 500000/i);
  assert.match(sql,/username ~ '\^\[a-z0-9_\]\{4,20\}\$'/i);
  assert.doesNotMatch(sql,/enable row level security|grant .* to (anon|authenticated)/i);
});
