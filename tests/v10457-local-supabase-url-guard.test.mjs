import test from "node:test";
import assert from "node:assert/strict";
import { assertLocalSupabaseUrl } from "../supabase/functions/_shared/local-supabase-url-guard.mjs";

test("V104.57 accepts only explicit loopback HTTP Supabase origins", () => {
  assert.equal(assertLocalSupabaseUrl("http://127.0.0.1:54321"), "http://127.0.0.1:54321");
  assert.equal(assertLocalSupabaseUrl("http://localhost:54321/"), "http://localhost:54321");
  assert.equal(assertLocalSupabaseUrl("http://[::1]:54321"), "http://[::1]:54321");
});

test("V104.57 rejects hosted, lookalike, and non-loopback endpoints", () => {
  for (const value of ["https://example.supabase.co", "http://example.supabase.co:54321", "http://localhost.evil.test:54321", "http://127.0.0.2:54321", "https://localhost:54321"]) {
    assert.throws(() => assertLocalSupabaseUrl(value), value);
  }
});

test("V104.57 rejects URL credentials, paths, query strings, fragments, and missing ports", () => {
  for (const value of ["http://user:secret@localhost:54321", "http://localhost:54321/rest/v1", "http://localhost:54321?apikey=secret", "http://localhost:54321#token", "http://localhost"]) {
    assert.throws(() => assertLocalSupabaseUrl(value), value);
  }
});

test("V104.57 rejects missing and malformed configuration without network access", () => {
  for (const value of [undefined, null, "", "not a URL"]) assert.throws(() => assertLocalSupabaseUrl(value));
});
