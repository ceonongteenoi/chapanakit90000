import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);
const html = await readFile(new URL("index.html", root), "utf8");
const core = await readFile(new URL("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", root), "utf8");
const map = await readFile(new URL("docs/V10213-payment-proof-legacy-compatibility-map.md", root), "utf8");
const htmlSync = await readFile(new URL("supabase/functions/v70-sync/index.ts", root), "utf8");
const mapping = await readFile(new URL("docs/V10214-payment-identity-and-legacy-mapping-gap.md", root), "utf8");
const crosswalk = await readFile(new URL("docs/V10215-payment-legacy-crosswalk-and-shared-proof-design.md", root), "utf8");
const crosswalkSql = await readFile(new URL("tests/postgres/v10215-crosswalk-shared-proof.sql", root), "utf8");
const authorizationAudit = await readFile(new URL("docs/V10216-payment-proof-authorization-inheritance-audit.md", root), "utf8");
const authorizationAudit17 = await readFile(new URL("docs/V10217-payment-proof-role-and-fund-scope-audit.md", root), "utf8");
const storageAudit18 = await readFile(new URL("docs/V10218-payment-proof-storage-boundary-audit.md", root), "utf8");
const storageMigration = await readFile(new URL("supabase/migrations/20261128042701_shared_auth_role_based_kv.sql", root), "utf8");
const authTrigger = await readFile(new URL("supabase/migrations/20261129150551_v67_security_scope_audit_and_auth_triggers.sql", root), "utf8");
const jwtProfileAudit19 = await readFile(new URL("docs/V10219-payment-proof-jwt-profile-consistency-audit.md", root), "utf8");
const paymentProofApi20 = await readFile(new URL("docs/V10220-payment-proof-api-server-boundary.md", root), "utf8");
const proofDesign10 = await readFile(new URL("docs/V10210-payment-proof-normalized-design-contract.md", root), "utf8");
const proofReadiness11 = await readFile(new URL("docs/V10211-payment-proof-test-implementation-readiness.md", root), "utf8");
const fileCompatibility21 = await readFile(new URL("docs/V10221-payment-proof-file-format-size-compatibility-audit.md", root), "utf8");
const treasurerScope22 = await readFile(new URL("docs/V10222-treasurer-fund-assignment-decision-gate.md", root), "utf8");
const collectorProof23 = await readFile(new URL("docs/V10223-collector-proof-upload-replace-capability-audit.md", root), "utf8");
const storageInventory67 = await readFile(new URL("docs/V10167-storage-file-flow-compatibility-inventory.md", root), "utf8");
const storageInventory = await readFile(new URL("docs/V10166-storage-object-metadata-scope-audit.md", root), "utf8");
const storageContract = await readFile(new URL("docs/V10183-storage-authorization-boundary-contract.md", root), "utf8");
const coreRls = await readFile(new URL("supabase/migrations/20261129150434_v67_core_schema_and_rls.sql", root), "utf8");
const v70Sync = await readFile(new URL("supabase/functions/v70-sync/index.ts", root), "utf8");

function section(start, end) {
  const a = html.indexOf(start);
  assert.ok(a >= 0, "Missing source marker: " + start);
  const b = html.indexOf(end, a);
  assert.ok(b > a, "Missing end marker: " + end);
  return html.slice(a, b);
}

function tableBody(name) {
  const match = core.match(new RegExp("create table if not exists public\\." + name + "\\s*\\(([\\s\\S]*?)\\n\\);", "i"));
  assert.ok(match, "Missing table definition: " + name);
  return match[1];
}

test("legacy initial payment flow shares one selected proof across all newly created payment rows", () => {
  const flow = section("const fp=F.pay;", "const rc=receipt;");
  assert.match(flow, /const n=S\.pays\.length/);
  assert.match(flow, /const nw=S\.pays\.slice\(n\)/);
  assert.match(flow, /nw\.forEach\(p=>p\.proof=pr\)/);
});


test("monthly multi-fund payment path attaches the selected proof to each generated fund payment", () => {
  const flow = section("const fp2=F.pay;", "ui.mo={");
  assert.match(flow, /f\.type\.value!=='month'/);
  assert.match(flow, /fs\.map\(fd=>/);
  assert.match(flow, /if\(pr\)p\.proof=pr/);
  assert.match(flow, /S\.pays\.push\(p\)/);
});

test("legacy late attachment remains single-attach and requires finance receive permission", () => {
  const flow = section("A.proofSave=async d=>", "{let t=0;const dec=");
  assert.match(flow, /p\.proof/);
  assert.match(flow, /!need\('fin\.receive'\)/);
  assert.match(flow, /p\.proof=await proofRead\(el\.files\[0\]\)/);
  assert.match(flow, /audit\('fin\.proof'/);
});

test("proof viewer frontend capability remains distinct from server authorization", () => {
  const flow = section("A.proofView=d=>", "A.proofSave=async d=>");
  assert.match(flow, /can\('payment_proof\.read'\)/);
  assert.ok(flow.indexOf("payment_proof.read") < flow.indexOf("S.pays.find"));
  assert.match(map, /client-side UX gate, not a trusted authorization boundary/i);
});

test("normalized payment and document parents remain distinct", () => {
  const payments = tableBody("v67_payments");
  const documents = tableBody("v67_documents");
  assert.match(payments, /id uuid primary key/i);
  assert.match(payments, /legacy_id text unique/i);
  assert.match(payments, /receipt_no text unique/i);
  assert.match(documents, /num_nonnulls\(member_id,application_id,claim_id\)=1/i);
  assert.doesNotMatch(documents, /payment_id/i);
});


test("V70 payment sync does not accept or return a legacy payment key", () => {
  const start = htmlSync.indexOf("payment: {");
  const end = htmlSync.indexOf("expense: {", start);
  assert.ok(start >= 0 && end > start, "Could not locate V70 payment entity allowlist");
  const payment = htmlSync.slice(start, end);
  assert.ok(payment.includes('insert: ["receipt_no"'));
  assert.ok(!payment.includes('"legacy_id"'));
  assert.ok(payment.includes('select: "id,receipt_no'));
  assert.match(html, /v67_payments:'id,legacy_id,receipt_no/);
  assert.match(html, /id:p\.legacy_id\|\|p\.id/);
  assert.match(mapping, /Read compatibility:\*\* present/i);
  assert.match(mapping, /Write compatibility through current V70 sync:\*\* absent/i);
  assert.match(htmlSync, /if \(!allowed\.includes\(key\)\) throw new Error/);
  assert.match(htmlSync, /entity_id:\s*result\?\.id \|\| entityId/);
  assert.match(mapping, /does not persist a durable legacy-payment-to-normalized-payment crosswalk/i);
});

test("crosswalk design uses stable legacy payment IDs and preserves shared proof assets", () => {
  assert.match(html, /id:uid\('p'\)/);
  assert.match(crosswalk, /source_record_id text not null/);
  assert.match(crosswalk, /S\.pays\[\]\.id/);
  assert.match(crosswalk, /Unique .*source_system, source_record_id/);
  assert.match(crosswalk, /Proof asset and payment association/);
  assert.match(crosswalk, /one asset and create one payment association per verified payment row/);
  assert.match(crosswalk, /same source key with changed payload/);
  assert.match(crosswalk, /NO-GO for Production migration/);
});

test("disposable PostgreSQL prototype enforces crosswalk uniqueness and shared-proof associations", () => {
  assert.ok(crosswalkSql.includes("PRIMARY KEY (source_system, source_record_id)"));
  assert.match(crosswalkSql, /payment_id uuid NOT NULL UNIQUE REFERENCES/);
  assert.match(crosswalkSql, /CREATE UNIQUE INDEX v10215_one_active_proof_per_payment/);
  assert.match(crosswalkSql, /v10215_authorized_fixture_proofs/);
  assert.match(crosswalkSql, /ON DELETE RESTRICT/);
  assert.match(crosswalkSql, /ROLLBACK;/);
});

test("V102.16 authorization audit matches existing payment and document boundaries", () => {
  const paymentRead = coreRls.slice(coreRls.indexOf("create policy v67_payments_read"), coreRls.indexOf("create policy v67_payments_insert"));
  const paymentInsert = coreRls.slice(coreRls.indexOf("create policy v67_payments_insert"), coreRls.indexOf("create policy v67_payments_update"));
  const paymentUpdate = coreRls.slice(coreRls.indexOf("create policy v67_payments_update"), coreRls.indexOf("create policy v67_claims_read"));
  const documentRead = coreRls.slice(coreRls.indexOf("create policy v67_documents_read"), coreRls.indexOf("create policy v67_documents_insert"));
  const documentInsert = coreRls.slice(coreRls.indexOf("create policy v67_documents_insert"), coreRls.indexOf("create policy v67_documents_delete"));
  assert.match(paymentRead, /'admin','executive','auditor'/);
  assert.match(paymentRead, /payments\.read/);
  assert.match(paymentRead, /member_id=private\.v67_profile_member\(\)/);
  assert.match(paymentInsert, /payments\.create/);
  assert.match(paymentUpdate, /'admin','treasurer'/);
  assert.match(paymentUpdate, /payments\.update/);
  assert.match(documentRead, /'admin','executive','auditor'/);
  assert.match(documentInsert, /'admin','registrar','treasurer'/);
  assert.match(v70Sync, /payment: \{/);
  assert.match(v70Sync, /insert: \["receipt_no","member_id","fund_id"/);
  assert.doesNotMatch(v70Sync.slice(v70Sync.indexOf("payment: {"), v70Sync.indexOf("expense: {")), /proof|storage_path|proof_id/);
  assert.match(authorizationAudit, /Executive and Auditor roles have a broad role-based read branch/);
  assert.match(authorizationAudit, /Storage does not inherit Postgres RLS|Do not assume Storage inherits Postgres RLS/);
  assert.match(authorizationAudit, /Production remains NO-GO/);
});

test("compatibility map forbids guessing payment mappings and preserves legacy evidence", () => {
  assert.match(map, /receipt number alone[\s\S]*insufficient/i);
  assert.match(map, /Keep legacy reads available/i);
  assert.match(map, /No Production data or proof contents were read/i);
  assert.match(map, /five business decisions/i);
});


test("V102.17 audit accounts for later payment-scope migrations and fund predicates", async () => {
  const paymentScope = await readFile(new URL("supabase/migrations/20261201011426_v70_scope_payments_claims_member_funds_and_levy_items.sql", root), "utf8");
  const fundScope = await readFile(new URL("supabase/migrations/20261201023222_v70_enforce_fund_and_levy_write_permissions.sql", root), "utf8");
  const readScope = await readFile(new URL("supabase/migrations/20261201014533_v70_scope_member_funds_reads_by_tambon.sql", root), "utf8");
  const paymentUpdate = paymentScope.slice(paymentScope.indexOf("create policy v67_payments_update"), paymentScope.indexOf("drop policy if exists v67_claims_update"));
  assert.match(paymentUpdate, /private\.v67_profile_role\(\) = 'treasurer'/);
  assert.match(paymentUpdate, /m\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.doesNotMatch(paymentUpdate, /v67_funds|is_central|fund_assignment/i);
  assert.match(fundScope, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(fundScope, /f\.is_central = false/);
  assert.match(readScope, /f\.tambon_id = private\.v67_profile_tambon\(\)/);
  assert.match(readScope, /f\.is_central = false/);
  assert.match(authorizationAudit17, /20261201011426_v70_scope_payments_claims_member_funds_and_levy_items\.sql/);
  assert.match(authorizationAudit17, /tambon-based, not fund-assignment-based/);
  assert.match(authorizationAudit17, /broad Executive\/Auditor payment SELECT branch/);
});

test("V102.18 Storage policies are bucket-role based and do not bind objects to payment or parent scope", () => {
  assert.match(storageMigration, /values \('docs','docs',false\)/);
  assert.match(storageMigration, /create policy docs_read on storage\.objects[\s\S]*?bucket_id = 'docs' and public\.app_role\(\) in \('admin','treasurer','registrar','auditor'\)/);
  assert.match(storageMigration, /create policy docs_insert on storage\.objects[\s\S]*?bucket_id = 'docs' and public\.app_role\(\) in \('admin','treasurer','registrar'\)/);
  assert.match(storageMigration, /create policy docs_update on storage\.objects[\s\S]*?bucket_id = 'docs' and public\.app_role\(\) in \('admin','treasurer','registrar'\)/);
  assert.match(storageMigration, /create policy docs_delete on storage\.objects[\s\S]*?bucket_id = 'docs' and public\.app_role\(\) = 'admin'/);
  const storagePolicies = storageMigration.slice(storageMigration.indexOf("create policy docs_read"), storageMigration.indexOf("do $$"));
  assert.doesNotMatch(storagePolicies, /v67_documents|v67_payments|member_id|application_id|claim_id|tambon_id|fund_id/);
  assert.match(storageMigration, /auth\.jwt\(\).*app_metadata/);
  assert.match(storageInventory, /do not join/);
  assert.match(storageContract, /Legacy KV blobs/);
  assert.match(storageAudit18, /Storage authorization and payment-row RLS are independent boundaries/);
  assert.match(storageAudit18, /No object path or file content was inspected/);
});


test("V102.19 distinguishes JWT app_metadata role from current database profile role", () => {
  assert.match(storageMigration, /auth\.jwt\(\) -> 'app_metadata' ->> 'app_role'/);
  assert.match(coreRls, /create or replace function private\.v67_profile_role\(\)[\s\S]*?from public\.v67_profiles p[\s\S]*?p\.user_id=\(select auth\.uid\(\)\) and p\.is_active=true/);
  assert.match(coreRls, /create policy v67_profiles_read[\s\S]*?user_id=\(select auth\.uid\(\)\).*private\.v67_profile_role\(\)='admin'/);
  assert.match(authTrigger, /new\.raw_app_meta_data->>'app_role'/);
  assert.match(authTrigger, /on conflict\(user_id\) do nothing/);
  assert.match(authTrigger, /after insert on auth\.users/);
  assert.match(htmlSync, /admin\.auth\.getUser\(token\)/);
  assert.match(htmlSync, /\.from\("v67_profiles"\)[\s\S]*?\.eq\("user_id", actor\.id\)/);
  assert.match(htmlSync, /profile\.is_active !== true/);
  assert.match(jwtProfileAudit19, /Two independent role sources/);
  assert.match(jwtProfileAudit19, /does not synchronize later role changes/);
  assert.match(jwtProfileAudit19, /Do not use public\.app_role\(\)/);
});


test("V102.20 defines a server-authorized payment proof API and fail-closed lifecycle", () => {
  assert.match(paymentProofApi20, /Candidate function name: `v67-payment-proof`/);
  assert.match(paymentProofApi20, /Validate the token with Supabase Auth `getUser\(token\)`/);
  assert.match(paymentProofApi20, /Do not authorize from JWT `app_metadata\.app_role`/);
  assert.match(paymentProofApi20, /Resolve the canonical payment row by `payment_id`/i);
  assert.match(paymentProofApi20, /server-generated opaque object key/i);
  assert.match(paymentProofApi20, /pending or quarantined proof must never receive a read URL/i);
  assert.match(paymentProofApi20, /Same actor\/key\/same payload replays the same result/);
  assert.match(paymentProofApi20, /Lock the payment row/);
  assert.match(paymentProofApi20, /Audit omission/);
  assert.match(paymentProofApi20, /four other business decisions remain open/i);
  assert.match(paymentProofApi20, /Release decision: NO-GO for Production/);
  assert.match(paymentProofApi20, /No Production SQL, RLS, Storage, Edge Function, Auth metadata, secrets, legacy migration, Preview, or deployment is authorized/);
});


test("user-confirmed option A allows one active proof per payment and retains replaced versions", () => {
  assert.ok(proofDesign10.includes("at most one current/active proof file"));
  assert.match(proofDesign10, /previous versions remain retained as superseded history/i);
  assert.match(proofDesign10, /Resolved — one current proof with retained versions/i);
  assert.match(proofReadiness11, /Tests must reject two active proofs for one payment/i);
  assert.match(proofReadiness11, /never destroys prior versions/i);
  assert.match(paymentProofApi20, /user-confirmed option A versioning rule/i);
  assert.match(paymentProofApi20, /at most one active proof per payment/i);
  assert.match(paymentProofApi20, /no simultaneous active proofs and no destructive overwrite/i);
});


test("V102.21 records legacy proof format and size behavior without treating it as server policy", () => {
  assert.ok(fileCompatibility21.toLowerCase().includes("browser-reported `application/pdf`"));
  assert.ok(fileCompatibility21.includes("`900,000` bytes"));
  assert.ok(fileCompatibility21.includes("`450,000` characters"));
  assert.match(fileCompatibility21, /not a byte-size limit/i);
  assert.ok(fileCompatibility21.includes("JPEG, PNG, WebP, and PDF only"));
  assert.ok(fileCompatibility21.includes("HEIC/HEIF, GIF, TIFF"));
  assert.ok(fileCompatibility21.includes("clear Thai-language explanation"));
  assert.ok(paymentProofApi20.includes("JPEG, PNG, WebP, and PDF only"));
  assert.ok(paymentProofApi20.includes("Do not silently convert unsupported formats"));
  assert.ok(fileCompatibility21.includes("original bytes received from the browser"));
  assert.ok(fileCompatibility21.includes("normalized/transcoded bytes"));
  assert.ok(fileCompatibility21.includes("final object bytes stored in the private bucket"));
  assert.ok(storageInventory67.includes("accepts any `image/*` plus PDF"));
  assert.ok(fileCompatibility21.includes("Production rollout remains NO-GO"));
});


test("V102.22 records approved Option B while keeping payment-proof authorization gated", () => {
  assert.ok(treasurerScope22.includes("Selected: **Option B — Explicit per-user fund assignments**"));
  assert.match(treasurerScope22, /Unassigned same-tambon funds are denied/i);
  assert.match(treasurerScope22, /Cross-tambon assignment and access are denied/i);
  assert.ok(treasurerScope22.includes("Central funds are not implicitly included. This decision does not grant central-fund access."));
  assert.match(treasurerScope22, /No payment-proof access is enabled merely by recording this decision/i);
  assert.match(treasurerScope22, /This is an approved authorization design, not an implementation or Production change/i);
  assert.ok(treasurerScope22.includes("Do not apply migrations, alter RLS/Auth/Storage"));
});


test("V102.23 does not equate legacy Collector receipt permission with normalized proof upload authority", () => {
  assert.match(collectorProof23, /fin\.receive/);
  assert.match(collectorProof23, /does not grant Collector by default/i);
  assert.match(collectorProof23, /normalized server-side proof upload/i);
  assert.match(collectorProof23, /Upload only/);
  assert.match(collectorProof23, /Upload and replace/);
  assert.match(collectorProof23, /normalized payment-proof upload and replacement by Collector remain denied/i);
});
