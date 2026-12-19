import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const wrangler = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));
const assetIgnore = await readFile(new URL('../.assetsignore', import.meta.url), 'utf8');
const start = html.indexOf('function financialControlSnapshot(state){');
const end = html.indexOf('\nconst FIN_CONTROL=', start);
const sourceStart = html.indexOf('function financialControlSourceStatus(state){');
const sourceEnd = html.indexOf('\nV.finControl=function()', sourceStart);
assert.notEqual(start, -1, 'financial snapshot helper must exist');
assert.notEqual(end, -1, 'financial snapshot helper must end before adapter declarations');
assert.notEqual(sourceEnd, -1, 'financial source status helper must end before its view');
const snapshot = vm.runInNewContext('(' + html.slice(start, end).replace(/^function financialControlSnapshot/, 'function') + ')', {});
const sourceStatus = vm.runInNewContext('(' + html.slice(sourceStart, sourceEnd).replace(/^function financialControlSourceStatus/, 'function') + ')', {});

const openingStart = html.indexOf('function financialControlOpeningBalancesValid(rows){');
const openingEnd = html.indexOf('\nasync function financialControlRefresh()', openingStart);
assert.notEqual(openingStart, -1, 'opening-balance validator must exist');
assert.notEqual(openingEnd, -1, 'opening-balance validator must be isolated');
const openingBalancesValid = vm.runInNewContext('(' + html.slice(openingStart, openingEnd).replace(/^function financialControlOpeningBalancesValid/, 'function') + ')', {});

test('financial report fails closed for missing or non-numeric fund opening balances', () => {
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:0}]), true, 'zero is a valid opening balance');
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:'125.50'}]), true, 'numeric database strings are valid');
  assert.equal(openingBalancesValid([]), true, 'an empty visible fund set has no invalid opening values');
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:null}]), false);
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:undefined}]), false);
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:''}]), false);
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:'not-a-number'}]), false);
  assert.equal(openingBalancesValid([{id:'F1',opening_balance:10},{id:'F2',opening_balance:null}]), false);
  const refreshStart = html.indexOf('async function financialControlRefresh(){');
  const refreshEnd = html.indexOf('\nfunction financialControlSourceStatus', refreshStart);
  const refresh = html.slice(refreshStart, refreshEnd);
  assert.ok(refresh.indexOf('financialControlOpeningBalancesValid(fundRows)') < refresh.indexOf('FIN_CONTROL.data=data'),
    'invalid opening balances must block the report before publishing its snapshot');
  assert.ok(refresh.includes('opening:Number(f.opening_balance)}'),
    'validated opening balances must not silently fall back to zero');
  assert.ok(refresh.includes('if(!fundRows.length)throw new Error('), 'an empty RLS-visible fund set must not be presented as zero financial totals');
  assert.ok(html.includes('เฉพาะข้อมูลที่บัญชีนี้อ่านได้ตาม RLS'), 'financial KPI labels must disclose that totals are RLS-scoped');
  assert.ok(html.includes('ยอดรับ–จ่ายจากข้อมูลที่บัญชีนี้อ่านได้ตาม RLS'), 'report heading must not imply organization-wide coverage');
});

test('financial totals are isolated by fund and include opening balances', () => {
  const result = snapshot({
    funds: [{id:'F1',name:'กองทุนหนึ่ง',opening:1000},{id:'F2',name:'กองทุนสอง',opening:200}],
    pays: [{id:'P1',fundId:'F1',amount:100,paymentStatus:'paid'}],
    exps: [{id:'E1',fundId:'F1',amount:40,status:'paid'}]
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result.rows)), [
    {fundId:'F1',fundName:'กองทุนหนึ่ง',opening:1000,received:100,spent:40,balance:1060,paymentCount:1,expenseCount:1},
    {fundId:'F2',fundName:'กองทุนสอง',opening:200,received:0,spent:0,balance:200,paymentCount:0,expenseCount:0}
  ]);
  assert.equal(result.totals.balance,1260);
});

test('voided and invalid amounts never inflate fund totals and are reported separately', () => {
  const result = snapshot({
    funds: [{id:'F1',name:'กองทุนหนึ่ง',opening:1000}],
    pays: [
      {id:'P1',fundId:'F1',amount:100,paymentStatus:'paid'},
      {id:'P2',fundId:'F1',amount:500,paymentStatus:'voided'},
      {id:'P3',fundId:'F1',amount:-50,paymentStatus:'paid'},
      {id:'P4',fundId:'F1',amount:0,paymentStatus:'paid'}
    ],
    exps: [
      {id:'E1',fundId:'F1',amount:40,status:'paid'},
      {id:'E2',fundId:'F1',amount:80,status:'voided'},
      {id:'E3',fundId:'F1',amount:-10,status:'paid'}
    ]
  });
  assert.equal(result.rows[0].received,100);
  assert.equal(result.rows[0].spent,40);
  assert.equal(result.rows[0].balance,1060);
  assert.equal(result.exceptions.invalidPaymentCount,2);
  assert.equal(result.exceptions.invalidPaymentAmount,-50);
  assert.equal(result.exceptions.invalidExpenseCount,1);
  assert.equal(result.exceptions.invalidExpenseAmount,-10);
});


test('financial totals include only settled receipts, donations, and paid expenses', () => {
  const result = snapshot({
    funds: [{id:'F1',name:'กองทุนหนึ่ง',opening:1000}],
    pays: [
      {id:'P1',fundId:'F1',amount:100,paymentStatus:'paid'},
      {id:'P2',fundId:'F1',amount:200,paymentStatus:'pending'},
      {id:'P3',fundId:'F1',amount:50,paymentStatus:'refunded'},
      {id:'P4',fundId:'F1',amount:20,paymentStatus:'voided'}
    ],
    donations: [
      {id:'D1',fundId:'F1',amount:30,paymentStatus:'paid'},
      {id:'D2',fundId:'F1',amount:40,paymentStatus:'pending'}
    ],
    exps: [
      {id:'E1',fundId:'F1',amount:40,status:'paid'},
      {id:'E2',fundId:'F1',amount:90,status:'pending'},
      {id:'E3',fundId:'F1',amount:70,status:'approved'},
      {id:'E4',fundId:'F1',amount:60,status:'rejected'},
      {id:'E5',fundId:'F1',amount:5,status:'voided'}
    ]
  });
  assert.equal(result.rows[0].received,130);
  assert.equal(result.rows[0].spent,40);
  assert.equal(result.rows[0].balance,1090);
  assert.equal(result.rows[0].paymentCount,2);
  assert.equal(result.rows[0].expenseCount,1);
  assert.equal(result.exceptions.nonPaidPaymentCount,4);
  assert.equal(result.exceptions.nonPaidPaymentAmount,310);
  assert.equal(result.exceptions.refundedPaymentCount,1);
  assert.equal(result.exceptions.refundedPaymentAmount,50);
  assert.equal(result.exceptions.nonPaidExpenseCount,4);
  assert.equal(result.exceptions.nonPaidExpenseAmount,225);
});

const settlementStart = html.indexOf('function isSettledPayment(p){');
const settlementEnd = html.indexOf('\nfunction finForFund', settlementStart);
assert.notEqual(settlementStart, -1, 'settlement predicates must exist');
assert.notEqual(settlementEnd, -1, 'settlement predicates must precede per-fund finance calculation');
const settlement = vm.runInNewContext('(function(){'+html.slice(settlementStart, settlementEnd)+';return {isSettledPayment,isSettledExpense}})()', {});

test('legacy finance aggregates include only settled payments and paid expenses', () => {
  const {isSettledPayment,isSettledExpense} = settlement;
  assert.equal(isSettledPayment({amount:10}), true, 'legacy local records without status remain compatible');
  assert.equal(isSettledPayment({amount:10,paymentStatus:'paid'}), true);
  assert.equal(isSettledPayment({amount:10,paymentStatus:'pending'}), false);
  assert.equal(isSettledPayment({amount:10,paymentStatus:'refunded'}), false);
  assert.equal(isSettledPayment({amount:10,paymentStatus:'voided'}), false);
  assert.equal(isSettledPayment({amount:10,voided:true}), false);
  assert.equal(isSettledExpense({amount:10}), true, 'legacy local records without status remain compatible');
  assert.equal(isSettledExpense({amount:10,status:'paid'}), true);
  for (const status of ['pending','approved','rejected','voided']) {
    assert.equal(isSettledExpense({amount:10,status}), false, status+' expense must not affect cash totals');
  }
  assert.ok(html.includes("paymentStatus:p.payment_status??null"), 'normalized payments must preserve missing status without inventing paid');
  assert.ok(html.includes("paymentStatus:p.payment_status??null,voided:p.payment_status==='voided'"), 'donations must preserve missing status without inventing paid');
  assert.ok(html.includes("status:e.status||'pending',voided:e.status==='voided'"), 'normalized expenses must retain their real workflow status');
  assert.ok(html.includes("filter(isSettledPayment)"), 'fund summaries must use the settled payment predicate');
  assert.ok(html.includes("filter(isSettledExpense)"), 'fund summaries must use the paid expense predicate');
  assert.ok(html.includes("isSettledPayment(r.obj)"), 'ledger KPI totals must exclude pending and refunded receipts');
  assert.ok(html.includes("isSettledExpense(r.obj)"), 'ledger KPI totals must exclude pending and approved expenses');
  assert.ok(html.includes("function financeRowStatus(r)"), 'ledger rows must visibly identify unsettled workflow states');
  assert.ok(html.includes("r.kind==='in'&&isSettledPayment(r.obj)?'<button class=\"btn t\" data-act=\"receipt\""), 'receipt printing must be limited to settled payments');
});

test('unassigned and unknown-fund transactions are excluded from fund totals', () => {
  const result = snapshot({
    funds: [{id:'F1',name:'กองทุนหนึ่ง',opening:0}],
    pays: [
      {id:'P1',fundId:null,amount:25,paymentStatus:'paid'},
      {id:'P2',fundId:'F404',amount:30,paymentStatus:'paid'}
    ],
    exps: [
      {id:'E1',fundId:'',amount:5,status:'paid'},
      {id:'E2',fundId:'F404',amount:7,status:'paid'}
    ]
  });
  assert.equal(result.totals.received,0);
  assert.equal(result.totals.spent,0);
  assert.equal(result.exceptions.unassignedPaymentAmount,25);
  assert.equal(result.exceptions.unknownPaymentAmount,30);
  assert.equal(result.exceptions.unassignedExpenseAmount,5);
  assert.equal(result.exceptions.unknownExpenseAmount,7);
});

test('snapshot is read-only and tolerates missing collections', () => {
  const input = {funds:[{id:'F1',opening:10}],pays:[{fundId:'F1',amount:2}],exps:[]};
  const before = JSON.stringify(input);
  const result = snapshot(input);
  assert.equal(JSON.stringify(input),before);
  assert.equal(result.readOnly,true);
  assert.equal(snapshot(null).rows.length,0);
});

test('financial reports fail closed unless a fresh, read-only Supabase source is verified', () => {
  const required = ['v67_funds','v67_payments','v70_donations','v67_expenses'];
  const counts = Object.fromEntries(required.map(key => [key, 0]));
  const localOnly = sourceStatus({funds:[{id:'F1',opening:500}],_v70Counts:counts});
  assert.equal(localOnly.verified, false);
  const freshSupabase = sourceStatus({_v70Counts:counts,_source:{provider:'supabase',connection:'connected',readOnly:true,environment:'production',lastSuccessfulReadAt:new Date().toISOString()}});
  assert.equal(freshSupabase.verified, true);
  assert.equal(freshSupabase.environment, 'production');
  const missingCoverage = {...counts}; delete missingCoverage.v67_payments;
  assert.equal(sourceStatus({_v70Counts:missingCoverage,_source:{provider:'supabase',connection:'connected',readOnly:true,environment:'production',lastSuccessfulReadAt:new Date().toISOString()}}).verified, false);
  const stale = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  assert.equal(sourceStatus({_v70Counts:counts,_source:{provider:'supabase',connection:'connected',readOnly:true,environment:'production',lastSuccessfulReadAt:stale}}).verified, false);
});
test('financial page enforces finance permission and Wrangler preview config is explicit', () => {
  assert.ok(html.includes("if(!can('fin.view'))"));
  assert.ok(html.includes('if(!status.verified||previewGuard)'));
  assert.ok(html.includes('window.__V100_NETWORK_GUARD__'));
  assert.ok(html.includes("location.hostname!=='chapanakit90000.vercel.app'"));
  assert.ok(html.includes("financialControlReadTable('v67_funds','id,name,opening_balance')"));
  assert.ok(html.includes("encodeURIComponent(projection)+'&order=id.asc'"), 'paged financial reads must use deterministic ordering');
  assert.ok(html.includes("financialControlReadTable('v67_payments','id,fund_id,amount,payment_status,paid_at,created_at')"));
  assert.ok(html.includes("financialControlReadTable('v70_donations','id,fund_id,amount,payment_status,donation_date,created_at')"));
  assert.ok(html.includes("financialControlReadTable('v67_expenses','id,fund_id,amount,status,expense_date,created_at')"));
  assert.ok(html.includes('ฐานข้อมูลปัจจุบันยังไม่มีตารางคืนเงินที่เชื่อมโยงกับรายการรับเดิม'), 'report must disclose that linked refunds are not yet reconciled');
  assert.ok(html.includes('คงเหลือตามรายการ · ยังไม่หักคืนเงิน'), 'balance label must disclose the missing refund deduction');
  assert.ok(html.includes('ยอดรับสถานะ paid'), 'income label must describe the actual included payment status');
  assert.ok(!html.includes("financialControlReadTable('v70_refunds'"), 'report must not assume an unverified refund table exists');
  assert.ok(html.includes("A.finControlRefresh=financialControlRefresh"));
  assert.ok(html.includes('แสดงเฉพาะรายการที่บัญชีนี้มีสิทธิ์อ่านตาม RLS'), 'report must disclose RLS-scoped totals');
  assert.ok(html.includes("if(!sess||sess.role!=='admin')"), 'Admin Intelligence must be admin-only');
  assert.ok(html.includes("method:'HEAD'"), 'Admin Intelligence must count rows without downloading records');
  assert.ok(html.includes("table==='v67_app_settings'?'setting_key':'id'"), 'settings count must use its actual primary key column');
  assert.ok(html.includes("Prefer:'count=exact'"), 'Admin Intelligence must use exact counts');
  assert.ok(html.includes("if(!NAV.some(n=>n.p==='adminIntel'))"), 'Admin Intelligence must be a separate navigation page');
  assert.ok(html.includes("Rule-based"), 'operational signals must be identified as rule-based, not AI output');

  assert.ok(!html.includes("financialControlReadTable('v67_members'"));
  assert.ok(html.includes("perm:'fin.view'"));
  assert.equal(wrangler.name, 'chapanakit90000');
  assert.deepEqual(JSON.parse(JSON.stringify(wrangler.previews)), {});
  assert.equal(wrangler.assets.directory, '.');
  for (const path of ['.git/','.wrangler/','.cursor/','.github/','docs/','neon/','tests/','wrangler.jsonc','.assetsignore']) {
    assert.ok(assetIgnore.split(/\r?\n/).includes(path), `asset ignore must exclude ${path}`);
  }
});

test('Admin Intelligence cache freshness rejects invalid and future timestamps', () => {
  const start = html.indexOf('const intelAge=Date.now()-Date.parse(ADMIN_INTEL.lastReadAt||\'\');');
  const end = html.indexOf('  if(!ADMIN_INTEL.data||!fresh)', start);
  assert.notEqual(start, -1, 'Admin Intelligence must calculate cache age');
  assert.notEqual(end, -1, 'freshness gate must precede the cache display check');
  const gate = html.slice(start, end);
  assert.ok(gate.includes('Number.isFinite(intelAge)'), 'invalid timestamps must fail closed');
  assert.ok(gate.includes('intelAge>=-60000'), 'timestamps more than 60 seconds in the future must fail closed');
  assert.ok(gate.includes('intelAge<=300000'), 'cached data must expire after five minutes');
  const timerStart = html.indexOf('setInterval(()=>{if(ADMIN_INTEL.lastReadAt)');
  const timerEnd = html.indexOf('},30000);', timerStart);
  assert.notEqual(timerStart, -1, 'Admin Intelligence cache cleanup timer must exist');
  assert.notEqual(timerEnd, -1, 'Admin Intelligence cache cleanup timer must be bounded');
  const timer = html.slice(timerStart, timerEnd);
  assert.ok(timer.includes('!Number.isFinite(age)||age< -60000||age>300000'), 'timer must clear invalid, future-dated, and expired cache');
});

test('Admin Intelligence accepts only valid exact Content-Range totals', () => {
  const start = html.indexOf('function adminIntelParseExactCount(contentRange){');
  const end = html.indexOf('\nasync function adminIntelReadCount', start);
  assert.notEqual(start, -1, 'exact-count parser must exist');
  assert.notEqual(end, -1, 'exact-count parser must end before the request adapter');
  const parse = vm.runInNewContext('(' + html.slice(start, end).replace(/^function adminIntelParseExactCount/, 'function') + ')', {});
  assert.equal(parse('0-0/5'), 5);
  assert.equal(parse('*/0'), 0);
  assert.equal(parse('0-0/1'), 1);
  assert.equal(parse('0-0/5'), 5);
  assert.equal(parse('10-19/100'), 100);
  assert.equal(parse(' 0-0/17 '), 17);
  assert.equal(parse('0-0/0'), null);
  assert.equal(parse(''), null);
  assert.equal(parse(null), null);
  assert.equal(parse('0-0/*'), null);
  assert.equal(parse('*/5'), null);
  assert.equal(parse('100-0/100'), null);
  assert.equal(parse('0-100/100'), null);
  assert.equal(parse('101-101/100'), null);
  assert.equal(parse('not-a-range/17'), null);
  assert.equal(parse('0-0/17extra'), null);
  assert.equal(parse('0-0/-1'), null);
  assert.equal(parse('0-0/9007199254740992'), null);
});


test('Admin Intelligence requires an active Supabase admin profile before reading counts', () => {
  const start = html.indexOf('function adminIntelIsDatabaseAdmin(profile){');
  const end = html.indexOf('\nfunction adminIntelParseExactCount', start);
  assert.notEqual(start, -1, 'database-admin verifier must exist');
  assert.notEqual(end, -1, 'database-admin verifier must be isolated');
  const verify = vm.runInNewContext('(' + html.slice(start, end).replace(/^function adminIntelIsDatabaseAdmin/, 'function') + ')', {});
  assert.equal(verify({app_role:'admin',is_active:true}), true);
  assert.equal(verify({app_role:'admin',is_active:false}), false);
  assert.equal(verify({app_role:'auditor',is_active:true}), false);
  assert.equal(verify({app_role:'executive',is_active:true}), false);
  assert.equal(verify(null), false);
  assert.ok(html.includes("sbf('/auth/v1/user')"), 'refresh must verify the Supabase-authenticated identity');
  assert.ok(html.includes("sbf('/rest/v1/v67_profiles?select=app_role,is_active&user_id=eq.'+encodeURIComponent(authUser.id))"), 'refresh must load only the authenticated user profile through RLS');
  assert.ok(html.includes("!Array.isArray(profileRows)||profileRows.length!==1||!adminIntelIsDatabaseAdmin(profileRows[0])"), 'refresh must fail closed unless exactly one active admin profile is returned');
  assert.ok(html.indexOf("adminIntelIsDatabaseAdmin(profileRows[0])") < html.indexOf("ADMIN_INTEL_TABLES.map(async x=>[x[1],await adminIntelReadCount(x[1])])"), 'profile authorization must happen before any intelligence count request');
});


test('Admin Intelligence covers all client-readable operational tables and excludes server-only tables', () => {
  const start = html.indexOf('const ADMIN_INTEL_TABLES=[');
  const end = html.indexOf('\n];', start);
  assert.notEqual(start, -1, 'Admin Intelligence table allowlist must exist');
  assert.notEqual(end, -1, 'Admin Intelligence table allowlist must be bounded');
  const allowlist = html.slice(start, end);
  const names = Array.from(allowlist.matchAll(/\['[^']+','([^']+)','[^']+'\]/g), match => match[1]);
  assert.equal(names.length, 20, 'the dashboard must count the 20 approved operational tables');
  for (const table of [
    'v67_approval_requests',
    'v67_member_requests',
    'v67_documents'
  ]) assert.ok(names.includes(table), table + ' must be included in read-only counts');
  for (const table of [
    'v67_member_portal_credentials',
    'v67_member_portal_events',
    'v67_member_portal_sessions',
    'v70_sync_operations'
  ]) assert.ok(!names.includes(table), table + ' must remain excluded from browser-side counts');
  assert.ok(html.includes('Read-only · 20 ตาราง'));
  assert.ok(html.includes('20 ตารางที่อนุญาตตาม RLS'));
});

test('database readiness panel reflects verified sync and financial-write blockers', () => {
  assert.ok(html.includes('ผลตรวจฐานข้อมูลกลาง · สถานะล่าสุด'));
  assert.ok(html.includes('migration 20261214074022 เพิ่ม application ใน CHECK constraint'));
  assert.ok(html.includes('หน้าเว็บยังบล็อกการส่ง application โดยตั้งใจ'));
  assert.ok(html.includes('การบันทึก Sync ยังไม่เป็นธุรกรรมเดียว'));
  assert.ok(html.includes('UNIQUE(receipt_no) ทั้งระบบ'));
  assert.ok(!html.includes('ตัวควบคุมคำสั่ง Sync ยังไม่รองรับใบสมัคร'));
  assert.ok(!html.includes('ข้อจำกัด entity_type ยังขาด application'));
  const transportStart = html.indexOf('async function v70SyncRequest(command){');
  const transportEnd = html.indexOf('\nasync function v70SyncProbe', transportStart);
  assert.notEqual(transportStart, -1);
  assert.notEqual(transportEnd, -1);
  const transport = html.slice(transportStart, transportEnd);
  assert.ok(transport.includes("'member','payment','expense','claim','member_fund','beneficiary','donation'"));
  assert.ok(!transport.includes("'application'"), 'application remains blocked until sensitive applicant data has a reviewed secure path');
});

test('financial write path remains explicitly disabled until end-to-end integration is verified', () => {
  assert.ok(html.includes('หน้าระบบยังไม่เรียกเส้นทางเขียนข้อมูล'));
  assert.ok(html.includes('V67Adapter ยังคงเป็น read-only'));
  const transportStart = html.indexOf('async function v70SyncRequest(command){');
  const adapterStart = html.indexOf('const V67Adapter');
  assert.notEqual(transportStart, -1);
  assert.notEqual(adapterStart, -1);
  const transportEnd = html.indexOf('\nasync function v70SyncProbe', transportStart);
  assert.notEqual(transportEnd, -1);
  const transport = html.slice(transportStart, transportEnd);
  assert.ok(transport.includes('const allowedEntities=new Set'));
  assert.ok(!html.slice(adapterStart, adapterStart + 12000).includes('async function insert('));
  const calls = Array.from(html.matchAll(/v70SyncRequest\(/g));
  assert.equal(calls.length, 1, 'only the transport declaration exists; no business form may write before the atomic path is ready');
});


test('legacy finance adapter preserves missing payment statuses without inventing paid state', () => {
  assert.equal(
    (html.match(/paymentStatus:p\.payment_status\?\?null/g) || []).length,
    2,
    'both payment and donation mappings must preserve null status',
  );
  assert.ok(
    !html.includes("paymentStatus:p.payment_status||'paid'"),
    'adapter must not silently convert a missing status to paid',
  );
  assert.ok(
    html.includes("p.paymentStatus==null||p.paymentStatus==='paid'"),
    'legacy null status remains included only through the explicit settled-payment compatibility rule',
  );
});

test('financial report discloses independently-read table snapshots and scoped RLS coverage', () => {
  const reportStart = html.indexOf("รายงานจาก Supabase Production · อ่านอย่างเดียว");
  assert.notEqual(reportStart, -1, 'financial report disclosure must exist');
  const report = html.slice(reportStart, reportStart + 1200);
  assert.match(report, /แต่ละตารางถูกอ่านแยกคำขอ/);
  assert.match(report, /ไม่ใช่ภาพข้อมูล ณ เวลาเดียวกัน/);
  assert.match(report, /ไม่ใช่หลักฐานปิดบัญชีหรือการกระทบยอด/);
  assert.match(report, /รายงานอาจไม่ใช่ภาพรวมทุกตำบล/);
});


const readTableStart = html.indexOf('async function financialControlReadTable(table,projection){');
const readTableEnd = html.indexOf('\nfunction financialControlOpeningBalancesValid(rows){', readTableStart);
assert.notEqual(readTableStart, -1, 'financial table reader must exist');
assert.notEqual(readTableEnd, -1, 'financial table reader must end before refresh handler');
const readTableSource = html.slice(readTableStart, readTableEnd);
test('financial table reader paginates deterministically and returns a short final page', async () => {
  const calls = [];
  const reader = vm.runInNewContext('(' + readTableSource.replace(/^async function financialControlReadTable/, 'async function') + ')', {
    sbf: async (path, options) => {
      calls.push({path, range: options.h.Range});
      return options.h.Range === '0-499'
        ? Array.from({length:500}, (_,i) => ({id:i+1}))
        : [{id:501},{id:502}];
    }
  });
  const rows = await reader('v67_payments','id,fund_id,amount');
  assert.equal(rows.length, 502);
  assert.deepEqual(calls.map(x => x.range), ['0-499','500-999']);
  assert.ok(calls.every(x => x.path.includes('&order=id.asc')), 'each page must use deterministic id ordering');
});
test('financial table reader fails closed when a short final page crosses the 20,000-row safety cap', async () => {
  let calls = 0;
  const reader = vm.runInNewContext('(' + readTableSource.replace(/^async function financialControlReadTable/, 'async function') + ')', {
    sbf: async (_path, options) => {
      calls++;
      const start = Number(options.h.Range.split('-')[0]);
      return start === 20000
        ? [{id:20001}]
        : Array.from({length:500}, (_,i) => ({id:start+i+1}));
    }
  });
  await assert.rejects(() => reader('v67_payments','id,fund_id,amount'), /เกินขอบเขตที่กำหนด/);
  assert.equal(calls, 41, 'the first row beyond the cap must stop the read immediately');
});


test('V67Adapter also checks its accumulated row cap before accepting a short page', () => {
  const adapterStart = html.indexOf('const V67Adapter = (() => {');
  const adapterEnd = html.indexOf('\\nconst ', adapterStart + 20);
  assert.notEqual(adapterStart, -1, 'V67Adapter must exist');
  const adapter = html.slice(adapterStart, adapterStart + 7000);
  const appendAt = adapter.indexOf('out.push(...batch);');
  const capAt = adapter.indexOf('if(out.length>20000)');
  const shortPageAt = adapter.indexOf('if(batch.length<page) break;');
  assert.ok(appendAt >= 0 && capAt > appendAt && shortPageAt > capAt,
    'the generic adapter must fail closed before accepting a short final page beyond its cap');
});
