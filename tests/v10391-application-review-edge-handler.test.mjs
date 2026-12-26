import test from "node:test";
import assert from "node:assert/strict";
import { createApplicationReviewHandler } from "../supabase/functions/application-review/handler.mjs";

const ids={app:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",request:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"};
const envs={APPLICATION_REVIEW_ALLOWED_ORIGINS:"https://preview.example.test",SUPABASE_URL:"https://project.example.test",SUPABASE_ANON_KEY:"public-anon-key"};
const dto={
 id:ids.app,applicationNo:"SYNTH-APP-0001",status:"submitted",submittedAt:null,decidedAt:null,
 createdAt:"2026-12-26T00:00:00Z",updatedAt:"2026-12-26T00:00:00Z",
 applicant:{prefix:"นาย",firstName:"ตัวอย่าง",lastName:"ทดสอบ",birthDate:"2520-01-15",phone:"0800000000",tambon:"ตำบลตัวอย่าง",addressLine:"ที่อยู่ทดสอบ",nationality:"ไทย",spouse:null,idCardExpiry:null,idCardLast4:"1568"},
 funds:["fund-local"],
 beneficiaries:[{fullName:"ผู้รับทดสอบ",relationship:"บุตร",address:"ที่อยู่ทดสอบ",age:"24",idCardLast4:"3456",phone:"0811111111",pairApplicant:true}],
};
function makeClient({data,error,authError,capture}={}) {
 return (url,key,options)=>{
  capture?.({url,key,options});
  return {
   auth:{getUser:async token=>authError?{data:null,error:authError}:{data:{user:{id:"dddddddd-dddd-4ddd-8ddd-dddddddddddd"}},error:null}},
   rpc:async(name,args)=>{capture?.({name,args});return {data,error:error||null};},
  };
 };
}
function req(body,headers={}) {
 return new Request("https://edge.example.test/application-review",{method:"POST",
  headers:{Authorization:"Bearer caller.jwt","Content-Type":"application/json",Origin:"https://preview.example.test",...headers},
  body:JSON.stringify(body)});
}
const valid={application_id:ids.app,request_id:ids.request};

test("forwards caller JWT and public key to audited review RPC",async()=>{
 const calls=[];
 const handler=createApplicationReviewHandler({createClient:makeClient({data:{status:"allowed",dto},capture:x=>calls.push(x)}),env:n=>envs[n]||""});
 const response=await handler(req(valid)),body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.application.id,ids.app);
 assert.equal(body.application.applicant.idCardLast4,"1568");
 assert.equal(calls[0].key,"public-anon-key");
 assert.equal(calls[0].options.global.headers.Authorization,"Bearer caller.jwt");
 assert.equal(calls[1].name,"v10388_read_application_review_dto");
 assert.deepEqual(calls[1].args,{p_application_id:ids.app,p_request_id:ids.request});
});

test("rejects unknown fields and malformed identifiers before client creation",async()=>{
 let constructed=false;
 const handler=createApplicationReviewHandler({createClient:()=>{constructed=true;},env:n=>envs[n]||""});
 assert.equal((await handler(req({...valid,actor_id:ids.app}))).status,400);
 assert.equal((await handler(req({application_id:"bad",request_id:ids.request}))).status,400);
 assert.equal(constructed,false);
});

test("rejects missing auth, wrong content type, unapproved origin and oversized bodies",async()=>{
 let constructed=false;
 const handler=createApplicationReviewHandler({createClient:()=>{constructed=true;},env:n=>envs[n]||""});
 const noAuth=new Request("https://edge.example.test",{method:"POST",headers:{"Content-Type":"application/json",Origin:"https://preview.example.test"},body:JSON.stringify(valid)});
 assert.equal((await handler(noAuth)).status,401);
 assert.equal((await handler(req(valid,{"Content-Type":"text/plain"}))).status,415);
 assert.equal((await handler(req(valid,{Origin:"https://bad.example.test"}))).status,403);
 assert.equal((await handler(req({...valid,padding:"x".repeat(5000)}))).status,413);
 assert.equal(constructed,false);
});

test("fails closed on malformed UTF-8 and invalid caller session",async()=>{
 let constructed=false;
 const handler=createApplicationReviewHandler({createClient:makeClient({authError:{message:"expired"}}),env:n=>envs[n]||""});
 const malformed=new Request("https://edge.example.test",{method:"POST",headers:{Authorization:"Bearer caller.jwt","Content-Type":"application/json",Origin:"https://preview.example.test"},body:new Uint8Array([0xc3,0x28])});
 assert.equal((await handler(malformed)).status,400);
 assert.equal((await handler(req(valid))).status,401);
 const noConfig=createApplicationReviewHandler({createClient:()=>{constructed=true;},env:n=>n==="SUPABASE_ANON_KEY"?"":envs[n]||""});
 assert.equal((await noConfig(req(valid))).status,503);
 assert.equal(constructed,false);
});

test("rejects any extra RPC field or malformed nested DTO",async()=>{
 const handler=createApplicationReviewHandler({createClient:makeClient({data:{status:"allowed",dto:{...dto,applicant:{...dto.applicant,nationalId:"raw"}}}}),env:n=>envs[n]||""});
 assert.equal((await handler(req(valid))).status,502);
 const malformedFunds=createApplicationReviewHandler({createClient:makeClient({data:{status:"allowed",dto:{...dto,funds:Array(21).fill("fund")}}}),env:n=>envs[n]||""});
 assert.equal((await malformedFunds(req(valid))).status,502);
});

test("never exposes denied reason or RPC internal error",async()=>{
 const denied=createApplicationReviewHandler({createClient:makeClient({data:{status:"denied",reason:"outside_tambon_scope"}}),env:n=>envs[n]||""});
 const response=await denied(req(valid));
 assert.equal(response.status,403);
 assert.deepEqual(await response.json(),{error:"Application review access was denied"});
 const missing=createApplicationReviewHandler({createClient:makeClient({data:{status:"not_found",reason:"application_not_found"}}),env:n=>envs[n]||""});
 assert.equal((await missing(req(valid))).status,404);
});
