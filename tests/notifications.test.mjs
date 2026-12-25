import test from "node:test";
import assert from "node:assert/strict";
import { createDueTaskNotifications, handleNotifications } from "../src/notifications.mjs";

const headers={};
const user={id:"user-1"};
function makeDB(tasks=[]) {
  const notifications=[];
  return {
    notifications,
    prepare(sql) {
      let args=[];
      return {
        bind(...values){args=values;return this;},
        async all(){
          if(sql.includes("SELECT t.id AS task_id")) {
            return {results:tasks.filter(t=>t.due_at<=args[0]&&!notifications.some(n=>n.task_id===t.id&&n.scheduled_for===t.due_at&&n.kind==="task_due"))};
          }
          if(sql.includes("SELECT * FROM jarvis_notifications")) return {results:notifications.filter(n=>n.user_id===args[0]).slice(0,args[1])};
          return {results:[]};
        },
        async run(){
          if(sql.includes("INSERT OR IGNORE INTO jarvis_notifications")) {
            const [id,user_id,task_id,title,message,scheduled_for]=args;
            if(notifications.some(n=>n.task_id===task_id&&n.scheduled_for===scheduled_for&&n.kind==="task_due")) return {meta:{changes:0}};
            notifications.push({id,user_id,task_id,kind:"task_due",title,message,scheduled_for,created_at:"2026-12-25T00:00:00.000Z",read_at:null});
            return {meta:{changes:1}};
          }
          if(sql.includes("UPDATE jarvis_notifications SET read_at")) {
            if(args.length===2) {
              const unread=notifications.filter(x=>x.user_id===args[1]&&!x.read_at);
              for(const n of unread)n.read_at=args[0];
              return {meta:{changes:unread.length}};
            }
            const n=notifications.find(x=>x.id===args[1]&&x.user_id===args[2]&&!x.read_at);
            if(n)n.read_at=args[0];
            return {meta:{changes:n?1:0}};
          }
          return {meta:{changes:0}};
        }
      };
    }
  };
}
test("scheduler creates one reminder for each overdue unfinished task",async()=>{
  const db=makeDB([
    {id:"task-a",user_id:user.id,title:"Prepare plan",due_at:"2026-12-25T08:00:00.000Z"},
    {id:"task-b",user_id:"user-2",title:"Other user task",due_at:"2026-12-25T09:00:00.000Z"}
  ]);
  const first=await createDueTaskNotifications({DB:db},"2026-12-25T10:00:00.000Z");
  const second=await createDueTaskNotifications({DB:db},"2026-12-25T10:15:00.000Z");
  assert.equal(first.created,2);
  assert.equal(second.created,0);
  assert.equal(db.notifications.length,2);
  assert.ok(db.notifications.every(n=>n.kind==="task_due"));
});
test("scheduler safely skips when D1 is not configured",async()=>{
  assert.deepEqual(await createDueTaskNotifications({}),{skipped:true,created:0});
});
test("notification inbox is scoped to the authenticated user",async()=>{
  const db=makeDB();
  db.notifications.push(
    {id:"n1",user_id:user.id,title:"My reminder",created_at:"2026-12-25",read_at:null},
    {id:"n2",user_id:"user-2",title:"Private reminder",created_at:"2026-12-25",read_at:null}
  );
  const req=new Request("https://api.example/notifications");
  const response=await handleNotifications(req,{DB:db},new URL(req.url),user,headers);
  const data=await response.json();
  assert.equal(response.status,200);
  assert.equal(data.items.length,1);
  assert.equal(data.items[0].title,"My reminder");
});
test("user can mark only their own notification as read",async()=>{
  const db=makeDB();
  db.notifications.push({id:"123e4567-e89b-42d3-a456-426614174000",user_id:user.id,title:"Due",read_at:null});
  const req=new Request("https://api.example/notifications/123e4567-e89b-42d3-a456-426614174000",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read:true})});
  const response=await handleNotifications(req,{DB:db},new URL(req.url),user,headers);
  assert.equal(response.status,200);
  assert.ok(db.notifications[0].read_at);
  const bad=new Request("https://api.example/notifications/123e4567-e89b-42d3-a456-426614174001",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read:true})});
  assert.equal((await handleNotifications(bad,{DB:db},new URL(bad.url),user,headers)).status,404);
});
test("invalid read payloads are rejected",async()=>{
  const db=makeDB();
  const req=new Request("https://api.example/notifications/123e4567-e89b-42d3-a456-426614174000",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read:false,admin:true})});
  assert.equal((await handleNotifications(req,{DB:db},new URL(req.url),user,headers)).status,400);
});


test("scheduler creates a single reminder 15 minutes before a task is due",async()=>{
  const notifications=[];
  const db={
    prepare(sql){
      let args=[];
      return {
        bind(...values){args=values;return this;},
        async all(){
          assert.match(sql,/COALESCE\(p\.reminder_lead_minutes,15\)/);
          assert.match(sql,/datetime\(t\.due_at\) <= datetime\(\?,/);
          return {results:[{id:"task-upcoming",task_id:"task-upcoming",user_id:user.id,title:"Review document",due_at:"2026-12-25T10:15:00.000Z"}]};
        },
        async run(){
          const [id,userId,taskId,title,message,scheduledFor]=args;
          if(notifications.some(n=>n.task_id===taskId&&n.scheduled_for===scheduledFor)) return {meta:{changes:0}};
          notifications.push({id,user_id:userId,task_id:taskId,kind:"task_due",title,message,scheduled_for:scheduledFor});
          return {meta:{changes:1}};
        }
      };
    },
    notifications
  };
  const {createUpcomingTaskNotifications}=await import("../src/notifications.mjs");
  const result=await createUpcomingTaskNotifications({DB:db},"2026-12-25T10:00:00.000Z");
  assert.equal(result.created,1);
  assert.equal(notifications[0].title,"任务即将到期：Review document");
  assert.equal(notifications[0].scheduled_for,"2026-12-25T10:00:00.000Z");
});

test("user can mark all their own unread notifications as read",async()=>{
  const db=makeDB();
  db.notifications.push(
    {id:"n-own",user_id:user.id,title:"My reminder",read_at:null},
    {id:"n-other",user_id:"user-2",title:"Other reminder",read_at:null}
  );
  const req=new Request("https://api.example/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({read:true})});
  const response=await handleNotifications(req,{DB:db},new URL(req.url),user,headers);
  const data=await response.json();
  assert.equal(response.status,200);
  assert.equal(data.updated,1);
  assert.ok(db.notifications[0].read_at);
  assert.equal(db.notifications[1].read_at,null);
});
