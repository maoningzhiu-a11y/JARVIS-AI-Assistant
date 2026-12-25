import test from "node:test";
import assert from "node:assert/strict";
import { handleProjects } from "../src/projects.mjs";
class FakeDB {
  projects = [];
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; return this; },
      async all() { return { results: db.projects.filter(p => p.user_id === this.args[0] && !p.archived_at) }; },
      async first() {
        if (sql.includes("WHERE id = ? AND user_id = ?")) return db.projects.find(p => p.id === this.args[0] && p.user_id === this.args[1] && !p.archived_at) || null;
        return null;
      },
      async run() {
        const a = this.args;
        if (sql.startsWith("INSERT")) {
          if (db.projects.some(p => p.user_id === a[1] && p.name === a[2] && !p.archived_at)) throw new Error("unique");
          db.projects.push({ id:a[0], user_id:a[1], name:a[2], description:a[3], created_at:a[4], updated_at:a[5], archived_at:null });
        } else if (sql.startsWith("UPDATE")) {
          const p = db.projects.find(x => x.id === a[a.length-2] && x.user_id === a[a.length-1] && !x.archived_at);
          if (p) {
            if (sql.includes("archived_at = ?")) { p.archived_at=a[0]; p.updated_at=a[1]; }
            else {
              const set = sql.slice(sql.indexOf(" SET ")+5, sql.indexOf(" WHERE "));
              set.split(",").forEach((part,i) => { p[part.trim().split(" = ")[0]]=a[i]; });
            }
          }
        }
        return { success:true };
      }
    };
  }
}
const headers = {};
const user = { id:"user-one" }, other = { id:"user-two" };
const env = { DB:new FakeDB() };
const req = (path, method, body) => new Request("https://api.example"+path, { method, ...(body === undefined ? {} : { headers:{"Content-Type":"application/json"}, body:JSON.stringify(body) }) });
const call = (path, method, body, who=user) => handleProjects(req(path,method,body),env,new URL("https://api.example"+path),who,headers);
test("create and list projects are scoped to the authenticated account", async () => {
  const created = await call("/projects","POST",{name:"Personal study",description:"Learning plan"});
  assert.equal(created.status,201);
  assert.equal((await call("/projects","GET")).json instanceof Function,true);
  const own = await (await call("/projects","GET")).json();
  const theirs = await (await call("/projects","GET",undefined,other)).json();
  assert.equal(own.items.length,1);
  assert.equal(theirs.items.length,0);
});
test("project can be renamed and archived", async () => {
  const created = await call("/projects","POST",{name:"Trip plan"});
  const id = (await created.json()).item.id;
  const updated = await call("/projects/"+id,"PATCH",{name:"Updated trip"});
  assert.equal((await updated.json()).item.name,"Updated trip");
  assert.equal((await call("/projects/"+id,"DELETE")).status,200);
  assert.equal((await (await call("/projects","GET")).json()).items.length,1);
});
test("reject invalid fields and prevent cross-account changes", async () => {
  assert.equal((await call("/projects","POST",{name:"",admin:true})).status,400);
  const created = await call("/projects","POST",{name:"Private"});
  const id = (await created.json()).item.id;
  assert.equal((await call("/projects/"+id,"PATCH",{name:"Hijack"},other)).status,404);
});
