'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('age-60 paired-beneficiary rule keeps 45 inclusive and rejects over 45', () => {
  const match = source.match(/const pairAgePass=\(ageA,ageB\)=>([^;]+);/);
  assert.ok(match, 'pair age validator must exist in the application');
  const pairAgePass = vm.runInNewContext('(ageA,ageB)=>(' + match[1] + ')');
  assert.equal(pairAgePass(60, 45), true);
  assert.equal(pairAgePass(60, 46), false);
  assert.equal(pairAgePass(59, 60), false);
  assert.equal(pairAgePass(60, 60), false);
  assert.equal(pairAgePass(59, 45), true);
});

test('paired intake creates the linked beneficiary application and sets paired status', () => {
  assert.match(source, /funds:S\.funds\.filter\(f=>f\.active\)\.slice\(0,1\)\.map\(f=>f\.id\),couple:true/);
  assert.match(source, /beneficiaries:\[\{name:full\(benef\).*idc:benef\.idc/);
  assert.match(source, /W\.pairGroupId=pairFlow\.groupId;W\.pairRole=pairFlow\.step;W\.pairPartner=benef/);
  assert.match(source, /data-wf="couple".*W\.pairGroupId\?' disabled'/);
});

test('submission requires paired applicant to match beneficiary ID', () => {
  assert.match(source, /const isNamedBeneficiary=\(d\.beneficiaries\|\|\[\]\)\.some\(b=>String\(b\.idc\|\|''\)\.replace\(\/\\D\/g,''\)===partnerId\)/);
  assert.match(source, /ผู้สมัครคู่ต้องเป็นบุคคลเดียวกับผู้รับผลประโยชน์/);
});

test('age-60 standalone application cannot be submitted or approved', () => {
  assert.match(source, /applicantAge===60&&!W\.pairGroupId/);
  assert.match(source, /ageAtDate\(a\.data\.dob,a\.createdAt\)===60&&!a\.pairGroupId/);
});

test('approval validates the paired member age rule', () => {
  assert.match(source, /if\(!pairAgePass\(ageA,ageB\)\)/);
});

test('printable application displays the paired applicant name and age', () => {
  assert.match(source, /const pairMate=a&&a\.pairGroupId\?S\.apps\.find/);
  assert.match(source, /d\.couple\[0\]=\{name:\[pairMate\.data\.prefix/);
  assert.match(source, /AF\.ageAt\(pairMate\.data\.dob,jd\)/);
});

test('printed association name matches the uploaded form while benefit payout stays unchanged', () => {
  assert.ok(source.includes('กลุ่มฌาปนกิจ 90,000 บาท 4 ตำบล'));
  assert.match(source, /payout:110000/);
  assert.ok(source.includes('จ่ายเงินฌาปนกิจจำนวน'));
});

test('front and back application text states the age-60 paired-beneficiary condition', () => {
  assert.ok(source.includes('ผู้สมัครอายุ 60 ปีต้องให้ทายาทผู้รับผลประโยชน์สมัครเป็นสมาชิกคู่ด้วย'));
  assert.ok(source.includes('ผู้สมัครคู่ต้องอายุไม่เกิน 45 ปี'));
});
