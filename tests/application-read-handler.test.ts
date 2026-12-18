import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationReadHandler } from "../supabase/functions/application-read/handler.ts";

const profile = { user_id: "staff-1", app_role: "registrar", is_active: true, permission_overrides: {} };
const application = {
  id: "app-1",
  application_no: "APP-0001",
  status: "submitted",
  submitted_at: "2026-12-17T00:00:00Z",
  decided_at: null,
  created_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z",
  applicant_data: { idc: "3700501101568", phone: "0800000000" },
};

function fakeClient({ user = { id: "staff-1" }, authError = null, currentProfile = profile, profileError = null, rows = [application], applicationsError = null } = {}) {
  const calls = { key: null, options: null, selected: null, authToken: null, profileUserId: null };
  const client = {
    auth: { getUser: async (token) => { calls.authToken = token; return { data: { user }, error: authError }; } },
    from(table) {
      if (table === "v67_profiles") {
        return {
          select(columns) {
            calls.profileSelect = columns;
            return {
              eq(column, value) {
                calls.profileColumn = column;
                calls.profileUserId = value;
                return { maybeSingle: async () => ({ data: currentProfile, error: profileError }) };
              },
            };
          },
        };
      }
      if (table === "v67_applications") {
        return {
          select(columns) {
            calls.selected = columns;
            return {
              order() {
                return {
                  limit: async () => ({ data: rows, error: applicationsError }),
                };
              },
            };
          },
        };
      }
      throw new Error("Unexpected table " + table);
    },
  };
  return { client, calls, factory: (url, key, options) => { calls.key = key; calls.options = options; return client; } };
}

function request(body = {}, authorization = "Bearer valid-jwt", origin = null) {
  const headers = { Authorization: authorization, "Content-Type": "application/json" };
  if (origin) headers.Origin = origin;
  return new Request("https://edge.example/application-read", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

const env = (name) => ({
  SUPABASE_URL: "https://db.example",
  SUPABASE_ANON_KEY: "public-key",
  APPLICATION_READ_ALLOWED_ORIGINS: "https://chapanakit90000.vercel.app, http://localhost:5173",
}[name]);

test("rejects requests without a bearer token before creating a client", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(request({}, ""));
  assert.equal(response.status, 401);
});

test("rejects browser origins not in the explicit allowlist before creating a client", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(request({}, "Bearer valid-jwt", "https://attacker.example"));
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("reflects only an explicitly allowlisted browser origin", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(request({}, "", "https://chapanakit90000.vercel.app"));
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://chapanakit90000.vercel.app");
  assert.equal(response.headers.get("Vary"), "Origin");
});

test("fails closed when the browser origin allowlist is missing or malformed", async () => {
  for (const value of [undefined, "", "https://example.com/path", "http://example.com", "not-a-url"]) {
    const invalidEnv = (name) => ({
      SUPABASE_URL: "https://db.example",
      SUPABASE_ANON_KEY: "public-key",
      APPLICATION_READ_ALLOWED_ORIGINS: value,
    }[name]);
    const handler = createApplicationReadHandler({
      createClient: () => { throw new Error("must not create"); },
      env: invalidEnv,
    });
    const response = await handler(request({}, "Bearer valid-jwt", "https://chapanakit90000.vercel.app"));
    assert.equal(response.status, 503);
  }
});

test("rejects an Origin value that is not an exact serialized origin", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(request({}, "Bearer valid-jwt", "https://chapanakit90000.vercel.app/path"));
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("uses the publishable key when the anon key is not configured", async () => {
  const fake = fakeClient();
  const publishableEnv = (name) => ({
    SUPABASE_URL: "https://db.example",
    SUPABASE_PUBLISHABLE_KEY: "publishable-key",
    APPLICATION_READ_ALLOWED_ORIGINS: "https://chapanakit90000.vercel.app",
  }[name]);
  const handler = createApplicationReadHandler({ createClient: fake.factory, env: publishableEnv });
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(fake.calls.key, "publishable-key");
});

test("rejects unsupported methods after validating server origin configuration", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(new Request("https://edge.example/application-read", { method: "GET" }));
  assert.equal(response.status, 405);
});

test("requires a valid origin allowlist even for requests without an Origin header", async () => {
  const missingAllowlist = (name) => name === "SUPABASE_URL" ? "https://db.example" : undefined;
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env: missingAllowlist });
  const response = await handler(request());
  assert.equal(response.status, 503);
});

test("rejects invalid JWT and does not query profile or applications", async () => {
  const fake = fakeClient({ user: null, authError: new Error("invalid") });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 401);
  assert.equal(fake.calls.selected, null);
});

test("rejects missing or inactive profiles", async () => {
  for (const currentProfile of [null, { ...profile, is_active: false }]) {
    const fake = fakeClient({ currentProfile });
    const handler = createApplicationReadHandler({ createClient: fake.factory, env });
    const response = await handler(request());
    assert.equal(response.status, 403);
  }
});

test("uses caller JWT and public key, selects summary columns only, and caps the result", async () => {
  const fake = fakeClient();
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request({ limit: 1000 }));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(fake.calls.key, "public-key");
  assert.equal(fake.calls.options.global.headers.Authorization, "Bearer valid-jwt");
  assert.equal(fake.calls.selected, "id,application_no,status,submitted_at,decided_at,created_at,updated_at");
  assert.equal(body.limit, 100);
  assert.equal(body.applications.length, 1);
  assert.equal("applicant_data" in body.applications[0], false);
  assert.equal(JSON.stringify(body).includes("3700501101568"), false);
  assert.equal(JSON.stringify(body).includes("0800000000"), false);
});

test("returns a generic error when the RLS-protected application query fails", async () => {
  const fake = fakeClient({ applicationsError: new Error("sensitive database detail") });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  const body = await response.json();
  assert.equal(response.status, 500);
  assert.equal(JSON.stringify(body).includes("sensitive database detail"), false);
});

test("passes the bearer token to Supabase verification and scopes profile lookup to that user", async () => {
  const fake = fakeClient();
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(fake.calls.authToken, "valid-jwt");
  assert.equal(fake.calls.profileColumn, "user_id");
  assert.equal(fake.calls.profileUserId, "staff-1");
});

test("does not report a successful empty list for Executive or Auditor while summary-only API is unavailable", async () => {
  for (const role of ["executive", "auditor"]) {
    const fake = fakeClient({ currentProfile: { ...profile, app_role: role } });
    const handler = createApplicationReadHandler({ createClient: fake.factory, env });
    const response = await handler(request());
    const body = await response.json();
    assert.equal(response.status, 503);
    assert.equal(fake.calls.selected, null);
    assert.match(body.error, /สรุปข้อมูล/);
  }
});

test("denies Registrar when an explicit applications.read override is false", async () => {
  const fake = fakeClient({ currentProfile: { ...profile, permission_overrides: { "applications.read": false } } });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 403);
  assert.equal(fake.calls.selected, null);
});

test("Admin retains full access even when an override attempts to deny applications.read", async () => {
  const fake = fakeClient({ user: { id: "admin-1" }, currentProfile: { user_id: "admin-1", app_role: "admin", is_active: true, permission_overrides: { "applications.read": false } } });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(fake.calls.selected, "id,application_no,status,submitted_at,decided_at,created_at,updated_at");
});

test("fails closed for malformed applications.read overrides", async () => {
  for (const value of [null, "yes", 1, {}, []]) {
    const fake = fakeClient({ currentProfile: { ...profile, permission_overrides: { "applications.read": value } } });
    const handler = createApplicationReadHandler({ createClient: fake.factory, env });
    const response = await handler(request());
    assert.equal(response.status, 403);
    assert.equal(fake.calls.selected, null);
  }
});

test("allows Registrar when applications.read is explicitly true", async () => {
  const fake = fakeClient({ currentProfile: { ...profile, permission_overrides: { "applications.read": true } } });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(fake.calls.selected, "id,application_no,status,submitted_at,decided_at,created_at,updated_at");
});

test("does not expose the application list to Treasurer, Collector, or Member roles", async () => {
  for (const role of ["treasurer", "collector", "member"]) {
    const fake = fakeClient({ currentProfile: { ...profile, app_role: role } });
    const handler = createApplicationReadHandler({ createClient: fake.factory, env });
    const response = await handler(request());
    assert.equal(response.status, 403, role);
    assert.equal(fake.calls.selected, null, role);
  }
});

test("rejects a profile role outside the explicit role allowlist", async () => {
  const fake = fakeClient({ currentProfile: { ...profile, app_role: "member" } });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 403);
  assert.equal(fake.calls.selected, null);
});

test("fails closed when Supabase public configuration is missing", async () => {
  const noConfig = (name) => name === "APPLICATION_READ_ALLOWED_ORIGINS" ? "https://chapanakit90000.vercel.app" : undefined;
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env: noConfig });
  const response = await handler(request());
  assert.equal(response.status, 503);
});

test("returns 400 for malformed JSON instead of treating it as an empty request", async () => {
  const fake = fakeClient();
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(new Request("https://edge.example/application-read", {
    method: "POST",
    headers: { Authorization: "Bearer valid-jwt", "Content-Type": "application/json" },
    body: "{invalid-json",
  }));
  assert.equal(response.status, 400);
  assert.equal(fake.calls.selected, null);
});

test("does not return application rows when the active profile lookup fails", async () => {
  const fake = fakeClient({ profileError: new Error("profile query failed") });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env });
  const response = await handler(request());
  assert.equal(response.status, 500);
  assert.equal(fake.calls.selected, null);
});

test("preflight succeeds only for an allowlisted origin and does not require a JWT", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env });
  const response = await handler(new Request("https://edge.example/application-read", {
    method: "OPTIONS",
    headers: { Origin: "https://chapanakit90000.vercel.app" },
  }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://chapanakit90000.vercel.app");
});
