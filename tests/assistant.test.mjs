import test from "node:test";
import assert from "node:assert/strict";
import { handleDailyPlan } from "../src/assistant.mjs";
const user={id:"user-a"};
const headers={};
function request(body={}) { return new Request("https://api.example/assistant/daily-plan",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}); }
test("daily plan uses only the authenticated user's tasks and returns suggestions without writes",async()=>{
 let captured;
 const DB={prepare(sql){return {bind(...args){this.args=args;return this;},async all(){assert.equal(this.args[0],user.id);return {results:[{title:"Prepare proposal",description:"Draft outline",status:"todo",priority:"high",due_at:"2026-12-26T12:00:00Z"}]};}};}};
 const env={DB,AI:{run:async(_model,args)=>{captured=args.messages;return {response:"1. 优先完成提案初稿。"};}}};
 const response=await handleDailyPlan(request({date:"2026-12-26"}),env,user,headers);
 const data=await response.json();
 assert.equal(response.status,200);
 assert.equal(data.taskCount,1);
 assert.match(captured[1].content,/Prepare proposal/);
 assert.match(captured[1].content,/只能提出建议/);
});
test("daily plan rejects invalid dates and wrong methods",async()=>{
 const env={DB:{prepare(){}},AI:{run:async()=>({response:"ok"})}};
 assert.equal((await handleDailyPlan(request({date:"tomorrow"}),env,user,headers)).status,400);
 assert.equal((await handleDailyPlan(new Request("https://api.example/assistant/daily-plan"),env,user,headers)).status,405);
});
test("daily plan handles model failures safely",async()=>{
 const env={DB:{prepare(){return {bind(){return this;},async all(){return {results:[]};}};}},AI:{run:async()=>{throw new Error("secret internal detail");}}};
 const response=await handleDailyPlan(request(),env,user,headers);
 assert.equal(response.status,502);
 assert.doesNotMatch(JSON.stringify(await response.json()),/secret internal detail/);
});
