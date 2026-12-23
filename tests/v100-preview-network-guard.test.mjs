import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

function scriptById(id) {
  const match = html.match(new RegExp('<script\\s+id="' + id + '"[^>]*>([\\s\\S]*?)<\\/script>'));
  assert.ok(match, "missing inline script: " + id);
  return match[1];
}

function networkHarness() {
  const calls = [];
  const nativeFetch = async (input, init = {}) => {
    calls.push({ input, init });
    return { ok: true, status: 200 };
  };
  const window = {
    fetch: nativeFetch,
    location: { href: "https://preview.example.test/" }
  };
  vm.runInNewContext(scriptById("v100-preview-network-guard"), {
    window, URL, Promise, Error, String
  }, { timeout: 1000 });
  return { window, calls };
}

test("Preview network guard blocks all PostgREST mutations and preserves read-only queries", async () => {
  const { window, calls } = networkHarness();
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    await assert.rejects(
      () => window.fetch("https://project.supabase.co/rest/v1/v67_members", { method }),
      /ปิด PostgREST/
    );
  }
  await window.fetch("https://project.supabase.co/rest/v1/v67_members?select=id", { method: "GET" });
  assert.equal(calls.length, 1, "only the read-only GET reaches native fetch");
});

test("Preview network guard blocks Storage object writes but permits signed-URL creation", async () => {
  const { window, calls } = networkHarness();
  await assert.rejects(
    () => window.fetch("https://project.supabase.co/storage/v1/object/docs/b/synthetic", { method: "POST" }),
    /ปิดการอัปโหลด/
  );
  await assert.rejects(
    () => window.fetch("https://project.supabase.co/storage/v1/object/docs/b/synthetic", { method: "DELETE" }),
    /ปิดการอัปโหลด/
  );
  await window.fetch("https://project.supabase.co/storage/v1/object/sign/docs/b/synthetic", { method: "POST" });
  assert.equal(calls.length, 1, "signed-URL creation remains available for read-only preview");
});

test("Preview network guard blocks Auth user mutation but permits token refresh", async () => {
  const { window, calls } = networkHarness();
  await assert.rejects(
    () => window.fetch("https://project.supabase.co/auth/v1/user", { method: "PUT" }),
    /ปิดการแก้ไข Auth User/
  );
  await window.fetch("https://project.supabase.co/auth/v1/token?grant_type=refresh_token", { method: "POST" });
  assert.equal(calls.length, 1);
});

test("Preview network guard blocks financial/account Edge Function writes and duplicate-review API", async () => {
  const { window, calls } = networkHarness();
  for (const path of ["/functions/v1/v70-sync", "/functions/v1/v67-user-admin/update"]) {
    await assert.rejects(
      () => window.fetch("https://project.supabase.co" + path, { method: "POST" }),
      /ปิด Edge Function/
    );
  }
  await assert.rejects(
    () => window.fetch("https://preview.example.test/api/v71-duplicate-review", { method: "GET" }),
    /ศูนย์ตรวจข้อมูลซ้ำ/
  );
  assert.equal(calls.length, 0);
});

test("V100 control layer forcibly disables legacy KV sync even if this device previously enabled it", () => {
  const persisted = { count: 0 };
  const messages = [];
  const roles = {
    admin: true, executive: false, treasurer: true, registrar: true,
    collector: false, auditor: true, member: false
  };
  const sandbox = {
    window: { __V100_NETWORK_GUARD__: true },
    document: { getElementById: () => null },
    SB: { cfg: { legacyKvDisabled: false, ready: true }, msg: "" },
    sbSave: () => { persisted.count += 1; },
    A: { sbAdminEnable: () => true, sbConn: () => true, uaEdit: () => true },
    F: { uaCreate: () => true, uaUpdate: () => true },
    V: { cloud: () => '<button data-act="sbAdminEnable">เปิดซิงค์สำหรับผู้ดูแล</button>' },
    V67_OLD_PERMS: { "documents.read": ["documents.read"] },
    sess: { mode: "staff", role: "admin" },
    can: permission => permission === "documents.read" ? roles[sandbox.sess.role] : false,
    toast: (...args) => messages.push(args),
    head: () => "heading",
    v100BeneficiaryDisplayName: () => "synthetic",
    String
  };
  vm.runInNewContext(scriptById("v100-preview-control-layer"), sandbox, { timeout: 1000 });

  assert.equal(sandbox.SB.cfg.legacyKvDisabled, true);
  assert.equal(sandbox.SB.cfg.ready, false);
  assert.equal(persisted.count, 1, "forced-off state is persisted");
  assert.equal(sandbox.window.__V100_QA__.legacyKvForcedOff, true);
  assert.equal(sandbox.window.__V100_QA__.roleMatrix, true);
  assert.equal(sandbox.window.__V100_QA__.pass, true);
  assert.equal(sandbox.window.__V100_RELEASE__.productionApproved, false);
  assert.equal(sandbox.window.__V100_RELEASE__.remoteWritesEnabled, false);

  assert.equal(sandbox.A.sbAdminEnable(), false);
  assert.equal(sandbox.A.sbConn(), false);
  assert.equal(sandbox.A.uaEdit(), false);
  assert.equal(sandbox.F.uaCreate(), false);
  assert.ok(messages.length >= 4, "blocked actions report that Preview is locked");
  assert.match(sandbox.V.cloud(), /data-act="sbAdminEnable" disabled/);
  assert.match(sandbox.V.cloud(), /ปิดการซิงก์ใน Preview/);
});


test("the actual legacy sbUpload helper is stopped by the Preview network guard", async () => {
  const uploadStart = html.indexOf("async function sbUpload(t){");
  const uploadEnd = html.indexOf("async function sbDownload(t){", uploadStart);
  assert.ok(uploadStart >= 0 && uploadEnd > uploadStart, "legacy upload helper source must exist");
  const uploadSource = html.slice(uploadStart, uploadEnd);

  const nativeCalls = [];
  const nativeFetch = async (url, options = {}) => {
    nativeCalls.push({ url, options });
    return { ok: true, status: 200 };
  };
  const window = {
    fetch: nativeFetch,
    location: { href: "https://preview.example.test/" }
  };
  const sandbox = {
    window,
    URL,
    Promise,
    Error,
    String,
    Uint8Array,
    TextEncoder,
    atob,
    BLK: new Map([["b:synthetic-hash", "data:application/pdf;base64,cGRm"]]),
    SB: { cfg: {
      url: "https://synthetic-project.supabase.co",
      key: "synthetic-anon-key",
      sess: { at: "synthetic-user-jwt" }
    } },
    sbAuth: async () => {},
    fetch: window.fetch
  };

  vm.runInNewContext(scriptById("v100-preview-network-guard"), sandbox, { timeout: 1000 });
  await vm.runInNewContext(uploadSource + "\nsbUpload('b:synthetic-hash');", sandbox, { timeout: 1000 })
    .catch(error => { throw error; })
    .then(
      () => assert.fail("legacy upload unexpectedly passed the Preview network guard"),
      error => assert.match(error.message, /ปิดการอัปโหลดหรือเปลี่ยนแปลงไฟล์ Storage/)
    );

  assert.equal(nativeCalls.length, 0, "blocked upload must never reach native fetch");
});
