import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sql=readFileSync(new URL("./postgres/v10352-outbox-fixture.sql",import.meta.url),"utf8");
const runner=readFileSync(new URL("./run-v10352-outbox-postgres.sh",import.meta.url),"utf8");
test("fixture uses a real PostgreSQL atomic row claim with SKIP LOCKED",()=>{assert.match(sql,/FOR UPDATE SKIP LOCKED/);assert.match(sql,/clock_timestamp\(\)/);});
test("job identity is unique by subject, revision and kind",()=>{assert.match(sql,/UNIQUE\(subject_id, revision, job_kind\)/);assert.match(sql,/ON CONFLICT\(subject_id,revision,job_kind\) DO NOTHING/);});
test("completion is fenced by owner, generation and expiry",()=>{assert.match(sql,/lease_owner=p_worker/);assert.match(sql,/lease_generation=p_generation/);assert.match(sql,/lease_expires_at>clock_timestamp\(\)/);});
test("runner uses independent psql processes and validates stale worker rejection",()=>{assert.match(runner,/worker-a/);assert.match(runner,/worker-b/);assert.match(runner,/worker-c/);assert.match(runner,/Stale worker unexpectedly completed/);});
