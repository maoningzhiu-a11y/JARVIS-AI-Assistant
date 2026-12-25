import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const sql = await readFile(new URL("../migrations/0001_init.sql", import.meta.url), "utf8");
const notificationsSql = await readFile(new URL("../migrations/0002_notifications.sql", import.meta.url), "utf8");

test("D1 migration defines isolated user-owned records", () => {
  for (const table of [
    "jarvis_users", "jarvis_sessions", "jarvis_projects",
    "jarvis_memories", "jarvis_tasks"
  ]) assert.match(sql, new RegExp("CREATE TABLE IF NOT EXISTS " + table));
  assert.equal((sql.match(/user_id TEXT NOT NULL REFERENCES jarvis_users\(id\) ON DELETE CASCADE/g) || []).length, 4);
});

test("sessions store token hashes rather than bearer tokens", () => {
  assert.match(sql, /token_hash TEXT NOT NULL UNIQUE/);
  assert.doesNotMatch(sql, /access_token TEXT|bearer_token TEXT/i);
});

test("memories and tasks support soft deletion and useful indexes", () => {
  assert.match(sql, /deleted_at TEXT/);
  assert.match(sql, /idx_memories_user_updated/);
  assert.match(sql, /idx_tasks_user_status_due/);
});

test("task status and priority values are constrained", () => {
  assert.match(sql, /CHECK \(status IN \('todo','in_progress','completed','cancelled'\)\)/);
  assert.match(sql, /CHECK \(priority IN \('low','normal','high','urgent'\)\)/);
});

test("project records are user-created with no seeded business data", () => {
  assert.match(sql, /UNIQUE\(user_id, name\)/);
  assert.doesNotMatch(sql, /INSERT INTO/i);
});

test("notification migration creates private inbox and idempotency indexes", () => {\n  assert.match(notificationsSql, /CREATE TABLE IF NOT EXISTS jarvis_notifications/);\n  assert.match(notificationsSql, /user_id TEXT NOT NULL REFERENCES jarvis_users\\(id\\) ON DELETE CASCADE/);\n  assert.match(notificationsSql, /idx_notifications_task_due_once/);\n  assert.match(notificationsSql, /idx_notifications_user_unread/);\n});\n