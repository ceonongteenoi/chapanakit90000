#!/usr/bin/env node
/**
 * Production preflight for submitted single-file HTML apps.
 * Usage: node scripts/production-html-preflight.mjs path/to/app.html
 * This is a static gate, not a security certification.
 */
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node scripts/production-html-preflight.mjs <html-file>');
  process.exit(2);
}
const html = readFileSync(file, 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(([, attrs]) => !/\bsrc\s*=/.test(attrs))
  .map(([, , body]) => body);
const js = scripts.join('\n;\n');
const actions = [...new Set([...html.matchAll(/data-action\s*=\s*["']([^"']+)["']/g)].map(m => m[1]))].sort();
const inputs = [...new Set([...html.matchAll(/data-input\s*=\s*["']([^"']+)["']/g)].map(m => m[1]))].sort();
const clickBlock = js.match(/document\.addEventListener\(['"]click['"],async e=>\{([\s\S]*?)\/\* ---------- inputs ---------- \*\//);
const inputBlock = js.match(/\/\* ---------- inputs ---------- \*\/([\s\S]*?)document\.addEventListener\(['"]change['"]/);
const actionHandlers = clickBlock ? [...new Set([...clickBlock[1].matchAll(/case\s+['"]([^'"]+)['"]/g)].map(m => m[1]))].sort() : [];
const inputHandlers = inputBlock ? [...new Set([...inputBlock[1].matchAll(/case\s+['"]([^'"]+)['"]/g)].map(m => m[1]))].sort() : [];
const unhandledActions = actions.filter(name => !actionHandlers.includes(name));
const unhandledInputs = inputs.filter(name => !inputHandlers.includes(name));
const failures = [];
const warnings = [];

if (!scripts.length) failures.push('ไม่พบ inline application script');
if (/\blocalStorage\s*\./.test(js)) failures.push('พบ localStorage สำหรับ state — ห้ามใช้เป็นฐานข้อมูลธุรกิจ Production');
if (/\bfunction\s+seed\s*\(/.test(js) || /\bseed\s*\(\s*\)/.test(js)) failures.push('พบ seed/demo data path — เสี่ยงนำข้อมูลสมมติมาปะปน');
if (/data-action\s*=\s*["']reset-data["']/.test(html) || /รีเซ็ตข้อมูลตัวอย่าง/.test(html)) failures.push('พบการรีเซ็ตชุดข้อมูลตัวอย่างใน UI');
if (/service[_-]?role|SUPABASE_SERVICE_ROLE_KEY/i.test(html + js)) failures.push('พบคำหรือ secret pattern ของ service-role ในไฟล์ client');
if (/90\s*,?\s*000\s*บาท/.test(html)) failures.push('พบการอ้างสิทธิ 90,000 บาท — ต้องยืนยันข้อบังคับ/มติที่อนุมัติก่อนเปิดใช้');
if (!/fetch\s*\(|createClient\s*\(/.test(js)) warnings.push('ไม่พบ network/backend adapter ที่ตรวจจับได้จาก fetch() หรือ createClient()');
if (!/AbortController|signal\s*:/.test(js)) warnings.push('ไม่พบ request cancellation pattern (ตรวจด้วยมือหากไม่จำเป็น)');
if (!/data-action/.test(html)) warnings.push('ไม่พบ data-action; ตรวจสอบ event wiring ด้วยมือ');
if (!clickBlock) warnings.push('ไม่พบรูปแบบ delegated click handler ที่ตรวจจับได้; ตรวจสอบ action wiring ด้วยมือ');
else if (unhandledActions.length) failures.push('มี data-action ที่ไม่มี case handler: ' + unhandledActions.join(', '));
if (!inputBlock) warnings.push('ไม่พบรูปแบบ delegated input handler ที่ตรวจจับได้; ตรวจสอบ input wiring ด้วยมือ');
else if (unhandledInputs.length) failures.push('มี data-input ที่ไม่มี case handler: ' + unhandledInputs.join(', '));

let syntax = 'not checked';
if (scripts.length) {
  const dir = mkdtempSync(join(tmpdir(), 'html-preflight-'));
  const path = join(dir, 'inline.js');
  try {
    writeFileSync(path, js, 'utf8');
    execFileSync(process.execPath, ['--check', path], { stdio: 'pipe' });
    syntax = 'PASS';
  } catch (error) {
    syntax = 'FAIL';
    failures.push('JavaScript syntax check ไม่ผ่าน: ' + String(error.stderr || error.message).trim().slice(0, 500));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

console.log(JSON.stringify({
  file,
  inlineScripts: scripts.length,
  javascriptSyntax: syntax,
  uniqueActions: actions.length,
  actions,
  uniqueInputs: inputs.length,
  inputs,
  actionHandlers: actionHandlers.length,
  unhandledActions,
  inputHandlers: inputHandlers.length,
  unhandledInputs,
  failures,
  warnings,
  result: failures.length ? 'BLOCKED' : 'PASS_WITH_MANUAL_REVIEW'
}, null, 2));
if (failures.length) process.exitCode = 1;
