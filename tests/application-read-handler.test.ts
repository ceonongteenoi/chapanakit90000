import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationReadHandler } from "../supabase/functions/application-read/handler.ts";

const profile = { user_id: "staff-1", app_role: "registrar", is_active: true };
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
  const calls = { key: null, options: null, selected: null };
  const client = {
    auth: { getUser: async () => ({ data: { user }, error: authError }) },
    from(table) {
      if (table === "v67_profiles") {
        return {
          select(columns) {
            calls.profileSelect = columns;
            return {
              eq(_column, _value) {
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

function request(body = {}, authorization = "Bearer valid-jwt") {
  return new Request("https://edge.example/application-read", {
    method: "POST",
    headers: { Authorization: authorization, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

test("rejects requests without a bearer token before creating a client", async () => {
  const handler = createApplicationReadHandler({ createClient: () => { throw new Error("must not create"); }, env: () => "configured" });
  const response = await handler(request({}, ""));
  assert.equal(response.status, 401);
});

test("rejects invalid JWT and does not query profile or applications", async () => {
  const fake = fakeClient({ user: null, authError: new Error("invalid") });
  const handler = createApplicationReadHandler({ createClient: fake.factory, env: (name) => name === "SUPABASE_URL" ? "https://db.example" : "public-key" });
  const response = await handler(request());
  assert.equal(response.status, 401);
  assert.equal(fake.calls.selected, null);
});

test("rejects missing or inactive profiles", async () => {
  for (const currentProfile of [null, { ...profile, is_active: false }]) {
    const fake = fakeClient({ currentProfile });
    const handler = createApplicationReadHandler({ createClient: fake.factory, env: (name) => name === "SUPABASE_URL" ? "https://db.example" : "public-key" });
    const response = await handler(request());
    assert.equal(response.status, 403);
  }
});

test("uses caller JWT and public key, selects summary columns only, and caps the result", async () => {
  const fake = fakeClient();
  const handler = createApplicationReadHandler({ createClient: fake.factory, env: (name) => name === "SUPABASE_URL" ? "https://db.example" : "public-key" });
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
  const handler = createApplicationReadHandler({ createClient: fake.factory, env: (name) => name === "SUPABASE_URL" ? "https://db.example" : "public-key" });
  const response = await handler(request());
  const body = await response.json();
  assert.equal(response.status, 500);
  assert.equal(JSON.stringify(body).includes("sensitive database detail"), false);
});
