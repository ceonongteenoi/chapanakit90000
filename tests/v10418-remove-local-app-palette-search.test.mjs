import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const start = html.indexOf("function palResults(q){");
const end = html.indexOf("A.palRun=", start);
assert.ok(start >= 0 && end > start, "command palette search function exists");
const palette = html.slice(start, end);

test("command palette no longer searches local applicant records or ID values", () => {
  for (const forbidden of ["S.apps", "a.data.idc", "who(a)", "appDrawer(a.id"]) {
    assert.ok(!palette.includes(forbidden), "local applicant search removed: " + forbidden);
  }
});

test("command palette retains a safe route to the audited Applications page", () => {
  assert.ok(palette.includes("ดูใบสมัครเดิม / คลังใบสมัคร"));
  assert.ok(palette.includes("A.nav({page:'applications'})"));
  assert.ok(palette.includes("can('app.view')"));
});

test("member and claim search behavior remains present", () => {
  assert.ok(palette.includes("S.members.filter"));
  assert.ok(palette.includes("S.claims.filter"));
  assert.ok(palette.includes("memberDrawer"));
  assert.ok(palette.includes("claimDrawer"));
});

test("inline scripts remain syntactically valid", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map(match => match[1])
    .filter(source => source.trim() && !source.trim().startsWith("{"));
  assert.ok(scripts.length > 0);
  for (const source of scripts) assert.doesNotThrow(() => new Function(source));
});
