import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("V104.66 aligns browser title and application build metadata", () => {
  assert.match(html, /<title>ฌาปนกิจ 4 ตำบล · V104\.66 Preview \(Development Only\)<\/title>/);
  assert.match(html, /<meta name="application-version" content="104\.66">/);
  assert.match(html, /<meta name="application-build" content="v104\.66-preview-label-alignment-2026-12-31">/);
});

test("V104.66 aligns visible Preview and release-readiness labels", () => {
  assert.match(html, /V104\.66 Preview \/ Development Only — ยังไม่ใช่ระบบ Production/);
  assert.match(html, /V104\.66 Preview \/ Development Only/);
  assert.match(html, /window\.__V100_RELEASE__=\{version:'V104\.66 Preview',basedOn:'V104\.65',releaseMode:'Preview \/ Development Only',productionApproved:false,sqlExecuted:false,remoteWritesEnabled:false,createdAt:'2026-12-31'\}/);
});

test("V104.66 does not weaken the fail-closed release boundary", () => {
  assert.match(html, /productionApproved:false/);
  assert.match(html, /sqlExecuted:false/);
  assert.match(html, /remoteWritesEnabled:false/);
  assert.match(html, /A\.wizSubmit=localApplicantIntakeUnavailable/);
  assert.match(html, /A\.wizDraft=localApplicantIntakeUnavailable/);
  assert.match(html, /id="v100-preview-network-guard"/);
});
