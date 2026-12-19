import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../index.html", import.meta.url), "utf8");

function block(start, end) {
  const from = source.indexOf(start);
  assert.notEqual(from, -1, `missing source anchor: ${start}`);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(to, -1, `missing end anchor: ${end}`);
  return source.slice(from, to);
}

const nav = block("const NAV=[", "function renderNav(){");
const renderNav = block("function renderNav(){", "function renderTop(){");
const renderTop = block("function renderTop(){", "function render(){");
const render = block("function render(){", "function post(){");
const post = block("function post(){", "function loginStats(){");
const adminRefresh = block("async function adminIntelRefresh(){", "V.adminIntel=function(){");
const adminPage = block("V.adminIntel=function(){", "A.adminIntelRefresh=adminIntelRefresh;");

test("V101.64 keeps shared shell dependencies explicit", () => {
  assert.match(renderTop, /S\.notes\.filter/);
  assert.match(renderTop, /S\.settings\.theme/);
  assert.match(renderNav, /S\.settings\.org/);
  assert.match(renderNav, /S\.settings\.sub/);
  assert.match(renderNav, /S\.lastBackup/);
  assert.match(nav, /S\.apps\.filter/);
  assert.match(nav, /S\.members\.filter/);
  assert.match(nav, /S\.claims\.filter/);
});

test("V101.64 renders shared shell before page and preserves overlays", () => {
  const top = render.indexOf("renderTop()");
  const navigation = render.indexOf("renderNav()");
  const page = render.indexOf("(V[ui.page]||V.dashboard)()");
  const insert = render.indexOf("$('#view').innerHTML=");
  const after = render.indexOf("post()");
  const drawer = render.indexOf("if(ui.dw)");
  assert.ok(top >= 0 && top < navigation);
  assert.ok(navigation < page && page < insert && insert < after && after < drawer);
  assert.match(render, /memberDrawer\(ui\.dw\.id,ui\.dw\.tab\)/);
  assert.match(render, /claimDrawer\(ui\.dw\.id\)/);
  assert.match(render, /appDrawer\(ui\.dw\.id,ui\.dw\.tab\)/);
});

test("V101.64 protects shared post-render dependencies", () => {
  assert.match(post, /ui\.page==='members'\)mTable\(\)/);
  assert.match(post, /ui\.page==='applications'&&ui\.ap\.tab==='archive'\)apBulk\(\)/);
  assert.match(post, /ui\.page==='audit'\)verifyChain\(true\)/);
  assert.match(post, /counts\(\$\('#view'\)\)/);
});

test("V101.64 keeps Admin Intelligence on its separate exact-count path", () => {
  assert.match(adminRefresh, /ADMIN_INTEL_TABLES\.map/);
  assert.match(adminRefresh, /adminIntelReadCount/);
  assert.match(adminRefresh, /ADMIN_INTEL\.data=null/);
  assert.match(adminPage, /ADMIN_INTEL\.data/);
  assert.match(adminPage, /ข้อมูลจริงเท่านั้น/);
});

test("V101.64 exact-count reads remain HEAD-only and fail closed", () => {
  const reader = block("async function adminIntelReadCount(table){", "async function adminIntelRefresh(){");
  assert.match(reader, /method:'HEAD'/);
  assert.match(reader, /Prefer:'count=exact'/);
  assert.match(reader, /if\(!response\.ok\)throw new Error/);
  assert.match(reader, /if\(exactCount===null\)throw new Error/);
});
