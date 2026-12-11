import test from "node:test";
import assert from "node:assert/strict";
import { createFinanceApprovalCase, transitionFinanceApprovalCase } from "../src/finance/approval-workflow.mjs";

const creator={id:"collector-1",role:"collector"};
const treasurer={id:"treasurer-1",role:"treasurer"};
const executive={id:"executive-1",role:"executive"};
const admin={id:"admin-1",role:"admin"};
const make=()=>createFinanceApprovalCase({id:"case-1",reference:"RC-TEST-001",kind:"income",amount:500,fundId:"F1",createdBy:creator,createdAt:"2026-12-11T00:00:00.000Z"});

test("requires submit, treasurer review, then independent executive approval",()=>{
 let c=make();
 c=transitionFinanceApprovalCase(c,"submit",{...creator,id:"submitter-2"},{at:"2026-12-11T01:00:00.000Z"});
 c=transitionFinanceApprovalCase(c,"review",treasurer,{at:"2026-12-11T02:00:00.000Z",note:"ตรวจเอกสารครบ"});
 c=transitionFinanceApprovalCase(c,"approve",executive,{at:"2026-12-11T03:00:00.000Z"});
 assert.equal(c.status,"approved");
 assert.equal(c.reviewedBy,treasurer.id);
 assert.equal(c.approvedBy,executive.id);
 assert.equal(c.history.length,4);
});

test("blocks creator self-review and self-approval",()=>{
 let c=make();
 c=transitionFinanceApprovalCase(c,"submit",{id:"other-collector",role:"collector"});
 assert.throws(()=>transitionFinanceApprovalCase(c,"review",creator),/ผู้สร้างรายการ/);
});

test("blocks same reviewer from final approval and blocks wrong roles",()=>{
 let c=make();
 c=transitionFinanceApprovalCase(c,"submit",{id:"submitter-2",role:"collector"});
 c=transitionFinanceApprovalCase(c,"review",treasurer);
 assert.throws(()=>transitionFinanceApprovalCase(c,"approve",treasurer),/ผู้ตรวจสอบห้าม/);
 assert.throws(()=>transitionFinanceApprovalCase(c,"approve",{id:"collector-2",role:"collector"}),/กรรมการบริหาร/);
});

test("requires rejection reason and rejects terminal-state transitions",()=>{
 let c=make();
 c=transitionFinanceApprovalCase(c,"submit",{id:"submitter-2",role:"collector"});
 assert.throws(()=>transitionFinanceApprovalCase(c,"reject",treasurer,{reason:"ไม่"}),/อย่างน้อย 4/);
 c=transitionFinanceApprovalCase(c,"reject",treasurer,{reason:"เอกสารไม่ครบ"});
 assert.equal(c.status,"rejected");
 assert.equal(c.rejectionReason,"เอกสารไม่ครบ");
 assert.throws(()=>transitionFinanceApprovalCase(c,"approve",executive),/อนุมัติได้เฉพาะ/);
});

test("validates amount, fund, reference and kind",()=>{
 assert.throws(()=>createFinanceApprovalCase({id:"x",reference:"r",kind:"income",amount:0,fundId:"F1",createdBy:creator}),/มากกว่า 0/);
 assert.throws(()=>createFinanceApprovalCase({id:"x",reference:"r",kind:"other",amount:10,fundId:"F1",createdBy:creator}),/ประเภท/);
});
