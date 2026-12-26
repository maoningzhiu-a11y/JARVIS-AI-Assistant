import test from "node:test";
import assert from "node:assert/strict";
import { handlePersonalData } from "../src/personal-data.mjs";

class FakeDB {
  memories = [];
  tasks = [];
  projects = [];
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; return this; },
      async first() {
        const a = this.args;
        if (sql.includes("SELECT id FROM jarvis_projects")) {
          return db.projects.find((p) => p.id === a[0] && p.user_id === a[1] && !p.archived_at) || null;
        }
        const table = sql.includes("jarvis_memories") ? db.memories : db.tasks;
        if (sql.includes("WHERE id = ? AND user_id = ?")) {
          const row = table.find((x) => x.id === a[0] && x.user_id === a[1] && !x.deleted_at);
          return row ? { ...row } : null;
        }
        return null;
      },
      async all() {
        const table = sql.includes("jarvis_memories") ? db.memories : db.tasks;
        return { results: table.filter((x) => x.user_id === this.args[0] && !x.deleted_at)
          .sort((a,b) => (b.updated_at || "").localeCompare(a.updated_at || "")).slice(0, this.args[1]) };
      },
      async run() {
        const a = this.args;
        if (sql.startsWith("INSERT INTO")) {
          const tableName = sql.includes("jarvis_memories") ? "jarvis_memories" : "jarvis_tasks";
          const table = tableName === "jarvis_memories" ? db.memories : db.tasks;
          const columns = sql.slice(sql.indexOf("(") + 1, sql.indexOf(")")).split(",").map((x) => x.trim());
          const row = Object.fromEntries(columns.map((key, i) => [key, a[i]]));
          row.created_at = new Date().toISOString(); row.updated_at = row.created_at; row.deleted_at = null;
          table.push(row);
        } else if (sql.startsWith("UPDATE")) {
          const table = sql.includes("jarvis_memories") ? db.memories : db.tasks;
          const id = a[a.length - 2], userId = a[a.length - 1];
          const row = table.find((x) => x.id === id && x.user_id === userId && !x.deleted_at);
          if (row) {
            if (sql.includes("deleted_at = ?")) { row.deleted_at = a[0]; row.updated_at = a[1]; }
            else {
              const setPart = sql.slice(sql.indexOf(" SET ") + 5, sql.indexOf(" WHERE "));
              const keys = setPart.split(",").map((x) => x.trim().split(" = ")[0]);
              keys.forEach((key, i) => { row[key] = a[i]; });
            }
          }
        }
        return { success: true };
      }
    };
  }
}
const headers = { "Content-Type": "application/json" };
const user = { id: "user-a", username: "alpha" };
const other = { id: "user-b", username: "beta" };
const env = (DB) => ({ DB });
const req = (path, method, body) => new Request("https://api.example.workers.dev" + path, {
  method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) })
});

test("memory creation and listing are scoped to the authenticated user", async () => {
  const DB = new FakeDB();
  const created = await handlePersonalData(req("/memory", "POST", { content: "Remember this detail" }),
    env(DB), new URL("https://api.example.workers.dev/memory"), user, headers);
  assert.equal(created.status, 201);
  const item = (await created.json()).item;
  assert.equal(item.user_id, user.id);
  const list = await handlePersonalData(req("/memory?limit=20", "GET"), env(DB),
    new URL("https://api.example.workers.dev/memory?limit=20"), user, headers);
  assert.equal((await list.json()).items.length, 1);
  const otherList = await handlePersonalData(req("/memory", "GET"), env(DB),
    new URL("https://api.example.workers.dev/memory"), other, headers);
  assert.equal((await otherList.json()).items.length, 0);
});

test("task create, update and soft delete work", async () => {
  const DB = new FakeDB();
  const create = await handlePersonalData(req("/tasks", "POST", { title: "Prepare weekly plan", priority: "high" }),
    env(DB), new URL("https://api.example.workers.dev/tasks"), user, headers);
  assert.equal(create.status, 201);
  const id = (await create.json()).item.id;
  const patch = await handlePersonalData(req("/tasks/" + id, "PATCH", { status: "completed" }),
    env(DB), new URL("https://api.example.workers.dev/tasks/" + id), user, headers);
  assert.equal((await patch.json()).item.status, "completed");
  const del = await handlePersonalData(req("/tasks/" + id, "DELETE"),
    env(DB), new URL("https://api.example.workers.dev/tasks/" + id), user, headers);
  assert.equal(del.status, 200);
  const list = await handlePersonalData(req("/tasks", "GET"), env(DB),
    new URL("https://api.example.workers.dev/tasks"), user, headers);
  assert.equal((await list.json()).items.length, 0);
});

test("users cannot read or modify another user's records", async () => {
  const DB = new FakeDB();
  DB.memories.push({ id: "11111111-1111-4111-8111-111111111111", user_id: user.id, content: "private", deleted_at: null });
  const response = await handlePersonalData(req("/memory/11111111-1111-4111-8111-111111111111", "PATCH", { content: "tampered" }),
    env(DB), new URL("https://api.example.workers.dev/memory/11111111-1111-4111-8111-111111111111"), other, headers);
  assert.equal(response.status, 404);
  assert.equal(DB.memories[0].content, "private");
});

test("invalid task status and oversized content are rejected", async () => {
  const DB = new FakeDB();
  const invalid = await handlePersonalData(req("/tasks", "POST", { title: "Bad status", status: "admin" }),
    env(DB), new URL("https://api.example.workers.dev/tasks"), user, headers);
  assert.equal(invalid.status, 400);
  const large = await handlePersonalData(req("/memory", "POST", { content: "x".repeat(9000) }),
    env(DB), new URL("https://api.example.workers.dev/memory"), user, headers);
  assert.equal(large.status, 400);
});

test("a project owned by another account cannot be attached", async () => {
  const DB = new FakeDB();
  DB.projects.push({ id: "22222222-2222-4222-8222-222222222222", user_id: other.id });
  const response = await handlePersonalData(req("/tasks", "POST", {
    title: "Cross-project", project_id: "22222222-2222-4222-8222-222222222222"
  }), env(DB), new URL("https://api.example.workers.dev/tasks"), user, headers);
  assert.equal(response.status, 404);
});
