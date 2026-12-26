import test from "node:test";
import assert from "node:assert/strict";
import { handleDailySummary } from "../src/assistant.mjs";

const user={id:"user-a"};
const headers={};
function request(body={}) {
  return new Request("https://api.example/assistant/daily-summary",{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)
  });
}

test("daily summary is scoped to the authenticated user and uses a bounded task query",async()=>{
  let bound;
  let prompt;
  const DB={prepare(sql){
    assert.match(sql,/user_id = \?/);
    assert.match(sql,/completed_at >= \?/);
    return {bind(...args){bound=args;return this;},async all(){
      return {results:[
        {title:"Finish report",description:"Draft",status:"completed",priority:"high",completed_at:"2026-12-25T09:00:00.000Z"},
        {title:"Call supplier",description:"",status:"todo",priority:"urgent",due_at:"2026-12-25T15:00:00Z"}
      ]};
    }};
  }};
  const env={DB,AI:{run:async(_model,args)=>{prompt=args.messages[1].content;return {response:"已完成：Finish report。待办：Call supplier。"};}}};
  const response=await handleDailySummary(request({date:"2026-12-25",timezoneOffsetMinutes:-120}),env,user,headers);
  const data=await response.json();
  assert.equal(response.status,200);
  assert.equal(data.taskCount,2);
  assert.equal(bound[0],user.id);
  assert.equal(bound[1],"2026-12-24T22:00:00.000Z");
  assert.equal(bound[2],"2026-12-25T22:00:00.000Z");
  assert.equal(data.timezoneOffsetMinutes,-120);
  assert.match(prompt,/completed_at 落在指定日期内/);
  assert.match(prompt,/不得修改任务/);
});

test("daily summary rejects invalid dates and wrong methods",async()=>{
  const env={DB:{prepare(){}},AI:{run:async()=>({response:"ok"})}};
  assert.equal((await handleDailySummary(request({date:"tomorrow"}),env,user,headers)).status,400);
  assert.equal((await handleDailySummary(request({date:"2026-02-31"}),env,user,headers)).status,400);
  assert.equal((await handleDailySummary(request({date:"2026-12-25",timezoneOffsetMinutes:900}),env,user,headers)).status,400);
  assert.equal((await handleDailySummary(new Request("https://api.example/assistant/daily-summary"),env,user,headers)).status,405);
});

test("daily summary enforces request size and sanitizes model failures",async()=>{
  const tooLarge=new Request("https://api.example/assistant/daily-summary",{
    method:"POST",body:JSON.stringify({note:"x".repeat(5000)})
  });
  const env={DB:{prepare(){return {bind(){return this;},async all(){return {results:[]};}};}},AI:{run:async()=>{throw new Error("private internal secret");}}};
  assert.equal((await handleDailySummary(tooLarge,env,user,headers)).status,413);
  const response=await handleDailySummary(request(),env,user,headers);
  assert.equal(response.status,502);
  assert.doesNotMatch(JSON.stringify(await response.json()),/private internal secret/);
});
