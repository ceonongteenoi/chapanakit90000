import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

function legacyStorageSource() {
  const start = html.indexOf("async function sbUpload(");
  const end = html.indexOf("const RT=", start);
  assert.ok(start >= 0, "sbUpload source marker must exist");
  assert.ok(end > start, "sbDownload source end marker must exist");
  return html.slice(start, end);
}

function harness({ uploadStatus = 200, downloadStatus = 200, signedResult = { signedURL: "/object/sign/docs/b/synthetic-hash?token=fixture" } } = {}) {
  const requests = [];
  const signedRequests = [];
  const sandbox = {
    BLK: new Map(),
    SB: { cfg: { url: "https://synthetic-project.supabase.co", key: "synthetic-anon-key", sess: { at: "synthetic-user-jwt" } } },
    sbAuth: async () => {},
    sbf: async (path, options) => {
      signedRequests.push({ path, options });
      return signedResult;
    },
    fetch: async (url, options = {}) => {
      requests.push({ url, options });
      if (String(url).includes("/storage/v1/object/docs/")) {
        return { ok: uploadStatus >= 200 && uploadStatus < 300, status: uploadStatus };
      }
      return {
        ok: downloadStatus >= 200 && downloadStatus < 300,
        status: downloadStatus,
        blob: async () => new Blob([Buffer.from("synthetic-file-bytes")], { type: "application/pdf" })
      };
    },
    atob,
    btoa,
    Buffer,
    Uint8Array,
    TextEncoder,
    Blob,
    FileReader: class {
      async readAsDataURL(blob) {
        const bytes = Buffer.from(await blob.arrayBuffer());
        this.result = "data:application/octet-stream;base64," + bytes.toString("base64");
        this.onload();
      }
    }
  };
  vm.runInNewContext(legacyStorageSource(), sandbox, { timeout: 1000 });
  return { sandbox, requests, signedRequests };
}

test("synthetic upload executes the current source function and preserves private docs path and upsert", async () => {
  const { sandbox, requests } = harness();
  sandbox.BLK.set("b:synthetic-hash", "data:image/png;base64,aGVsbG8=");
  await sandbox.sbUpload("b:synthetic-hash");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, "https://synthetic-project.supabase.co/storage/v1/object/docs/b/synthetic-hash");
  assert.equal(requests[0].options.method, "POST");
  assert.equal(requests[0].options.headers["x-upsert"], "true");
  assert.equal(requests[0].options.headers["Content-Type"], "image/png");
  assert.equal(Buffer.from(requests[0].options.body).toString(), "hello");
});

test("synthetic upload rejects a Storage authorization failure", async () => {
  const { sandbox } = harness({ uploadStatus: 403 });
  sandbox.BLK.set("b:synthetic-hash", "data:application/pdf;base64,cGRm");
  await assert.rejects(() => sandbox.sbUpload("b:synthetic-hash"), /อัปโหลดไฟล์ไม่สำเร็จ \(403\)/);
});

test("synthetic download requests a 120-second signed URL and reads the returned bytes", async () => {
  const { sandbox, signedRequests, requests } = harness();
  const result = await sandbox.sbDownload("b:synthetic-hash");
  assert.equal(signedRequests.length, 1);
  assert.equal(signedRequests[0].path, "/storage/v1/object/sign/docs/b/synthetic-hash");
  assert.deepEqual(JSON.parse(signedRequests[0].options.b), { expiresIn: 120 });
  assert.equal(requests[0].url, "https://synthetic-project.supabase.co/storage/v1/object/sign/docs/b/synthetic-hash?token=fixture");
  assert.equal(Buffer.from(result.split(",")[1], "base64").toString(), "synthetic-file-bytes");
});

test("synthetic download fails closed when signing or downloading is denied", async () => {
  const missing = harness({ signedResult: null });
  await assert.rejects(() => missing.sandbox.sbDownload("b:synthetic-hash"), /no signed url/);
  const denied = harness({ downloadStatus: 403 });
  await assert.rejects(() => denied.sandbox.sbDownload("b:synthetic-hash"), /download 403/);
});
