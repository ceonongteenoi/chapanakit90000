import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const [frontend, edge] = await Promise.all([
  readFile(new URL("index.html", root), "utf8"),
  readFile(new URL("supabase/functions/v70-sync/index.ts", root), "utf8"),
]);

test("V100.96 historical direct application read is removed from V67Adapter in V104.31", () => {
  const projection = frontend.match(/v67_applications:'([^']+)'/);
  assert.ok(projection, "V67Adapter application projection must remain explicit");
  assert.doesNotMatch(projection[1], /applicant_data/);
  assert.doesNotMatch(frontend, /data:a\.applicant_data\|\|\{\}/);
});

test("V100.96 distinguishes the narrower v70-sync response projection", () => {
  const block = edge.match(/application:\s*\{([\s\S]*?)\n\s*\},\n\s*member:/);
  assert.ok(block, "application entity config must be present");
  const select = block[1].match(/select:\s*"([^"]+)"/);
  assert.ok(select, "application select projection must be explicit");
  assert.doesNotMatch(select[1], /applicant_data/);
  assert.match(block[1], /insert:\s*\[[^\]]*applicant_data/);
  assert.match(block[1], /update:\s*\[[^\]]*applicant_data/);
});

test("V100.96 confirms application writes are not enabled in the browser transport", () => {
  const allowlist = frontend.match(/const allowedEntities=new Set\(\[([^\]]+)\]\)/);
  assert.ok(allowlist, "v70SyncRequest entity allowlist must be explicit");
  assert.doesNotMatch(allowlist[1], /application/);
});

test("V100.96 audit documentation does not claim remediation is complete", async () => {
  const doc = await readFile(
    new URL("../docs/V100.96-APPLICATION-READ-BOUNDARY.md", import.meta.url),
    "utf8",
  );
  assert.match(doc, /source audit/);
  assert.match(doc, /ไม่ใช่การแก้ไขหรือรับรองความปลอดภัย/);
  assert.match(doc, /Supabase Staging/);
});

test("V101.60 historical broad applicant read warning is retired by V104.31", () => {
  assert.doesNotMatch(frontend, /known broad browser PII read/);
  assert.doesNotMatch(frontend, /NOT an approved PII access boundary/);
  assert.match(frontend, /Applicant payloads are deliberately excluded from browser hydration/);
  assert.match(frontend, /separately audited read boundary/);
});
