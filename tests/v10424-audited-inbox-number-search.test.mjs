import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { mountAuditedApplicationsPage } from "../supabase/functions/_shared/audited-applications-page.mjs";

class FakeElement {
  constructor(tag) {
    this.tagName = tag; this.children = []; this.listeners = {}; this.attributes = {};
    this.value = ""; this.hidden = false; this.disabled = false; this.isConnected = true;
    this.textContent = ""; this.className = ""; this.dataset = {};
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  async fire(name, event = {}) { for (const fn of this.listeners[name] || []) await fn(event); }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) if (child && typeof child.find === "function") {
      const result = child.find(predicate); if (result) return result;
    }
    return null;
  }
  all(predicate, out = []) {
    if (predicate(this)) out.push(this);
    for (const child of this.children) if (child && typeof child.all === "function") child.all(predicate, out);
    return out;
  }
}
const makeRoot = () => new FakeElement("div");
const uuid = "a0424000-0000-4000-8000-000000000001";
const item = {
  id: uuid, applicationNo: "V10419-TEST-001", status: "submitted",
  tambonId: null, submittedAt: "2026-12-29T01:00:00Z", createdAt: "2026-12-29T01:00:00Z",
};
function setup({ searchResult = { items: [item], limit: 20 } } = {}) {
  const previous = globalThis.document;
  globalThis.document = { createElement: tag => new FakeElement(tag) };
  const calls = { list: 0, search: [], review: [] };
  const integration = {
    list: async () => { calls.list++; return { totalCount: 0, applications: [] }; },
    review: async id => { calls.review.push(id); throw new Error("review unavailable in fixture"); },
  };
  const searchIntegration = {
    search: async args => { calls.search.push(args); return searchResult; },
  };
  const root = makeRoot();
  return { root, calls, integration, searchIntegration, restore: () => { globalThis.document = previous; } };
}

test("audited inbox searches application-number prefixes and renders only minimal fields", async () => {
  const ctx = setup();
  try {
    const api = await mountAuditedApplicationsPage(ctx.root, ctx);
    const input = ctx.root.find(el => el.attributes["aria-label"] === "ค้นหาเลขที่ใบสมัคร");
    assert.ok(input);
    input.value = "V10419-";
    await api.search();
    assert.deepEqual(ctx.calls.search, [{ query: "V10419-", limit: 20 }]);
    const text = ctx.root.all(() => true).map(el => el.textContent).join("|");
    assert.ok(text.includes("V10419-TEST-001"), JSON.stringify({ calls: ctx.calls.search, nodes: ctx.root.all(() => true).map(el => ({ tag: el.tagName, text: el.textContent, children: el.children.length, attrs: el.attributes })) }));
    assert.ok(text.includes("ยื่นแล้ว"));
    assert.ok(!text.includes("เลขบัตรประชาชน"));
    assert.ok(!text.includes("ชื่อ-สกุล"));
  } finally { ctx.restore(); }
});

test("Enter key submits the application-number search", async () => {
  const ctx = setup();
  try {
    await mountAuditedApplicationsPage(ctx.root, ctx);
    const input = ctx.root.find(el => el.attributes["aria-label"] === "ค้นหาเลขที่ใบสมัคร");
    input.value = "V10419";
    await input.fire("keydown", { key: "Enter" });
    assert.equal(ctx.calls.search.length, 1);
    assert.equal(ctx.calls.search[0].query, "V10419");
  } finally { ctx.restore(); }
});

test("invalid query is rejected before calling the search API", async () => {
  const ctx = setup();
  try {
    await mountAuditedApplicationsPage(ctx.root, ctx);
    const input = ctx.root.find(el => el.attributes["aria-label"] === "ค้นหาเลขที่ใบสมัคร");
    input.value = "V1 ";
    const searchButton = ctx.root.find(el => el.textContent === "ค้นหาเลขที่ใบสมัคร");
    await searchButton.fire("click");
    assert.equal(ctx.calls.search.length, 0);
    assert.ok(ctx.root.all(() => true).some(el => String(el.textContent).includes("อย่างน้อย 3 ตัวอักษร")));
  } finally { ctx.restore(); }
});

test("search failure is fail-closed and never calls the local list fallback", async () => {
  const ctx = setup();
  ctx.searchIntegration.search = async () => { ctx.calls.search.push("attempt"); throw Object.assign(new Error("denied"), { code: "ACCESS_DENIED" }); };
  try {
    await mountAuditedApplicationsPage(ctx.root, ctx);
    const before = ctx.calls.list;
    const input = ctx.root.find(el => el.attributes["aria-label"] === "ค้นหาเลขที่ใบสมัคร");
    input.value = "V10419";
    const searchButton = ctx.root.find(el => el.textContent === "ค้นหาเลขที่ใบสมัคร");
    await searchButton.fire("click");
    assert.equal(ctx.calls.list, before);
    assert.ok(ctx.root.all(() => true).some(el => String(el.textContent).includes("ไม่ใช้ข้อมูลในเครื่อง")));
  } finally { ctx.restore(); }
});

test("search response is shown as number/status/date only and detail opens through audited review", async () => {
  const ctx = setup();
  try {
    const api = await mountAuditedApplicationsPage(ctx.root, ctx);
    const input = ctx.root.find(el => el.attributes["aria-label"] === "ค้นหาเลขที่ใบสมัคร");
    input.value = "V10419";
    await api.search();
    const detailButton = ctx.root.find(el => el.textContent === "ดูรายละเอียด");
    assert.ok(detailButton);
    await detailButton.fire("click");
    assert.deepEqual(ctx.calls.review, [uuid]);
  } finally { ctx.restore(); }
});

test("page requires audited list and review integration", async () => {
  const ctx = setup();
  try {
    await assert.rejects(mountAuditedApplicationsPage(ctx.root, {}), /AUDITED_APPLICATIONS_NOT_CONFIGURED/);
  } finally { ctx.restore(); }
});

test("index constructs the search integration with the current caller access token", async () => {
  const source = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const start = source.indexOf("async function mountAuditedApplicationsPage()");
  const end = source.indexOf("V.applications=function()", start);
  const block = source.slice(start, end);
  assert.ok(block.includes("application-number-search-integration-v10422.mjs"));
  assert.ok(block.includes("createSupabaseApplicationNumberSearchIntegration"));
  assert.ok(block.includes("getAccessToken"));
  assert.ok(block.includes("await uiModule.mountAuditedApplicationsPage(root,{integration,searchIntegration,initialApplicationId})"));
  assert.ok(!block.includes("localStorage") && !block.includes("sessionStorage"));
});
