import test from "node:test";
import assert from "node:assert/strict";
import { handleNotificationPreferences, createUpcomingTaskNotifications, createDueTaskNotifications } from "../src/notifications.mjs";

function mockDb({ preferenceRow = null, taskRows = [] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return {
            first: async () => preferenceRow,
            all: async () => ({ results: taskRows }),
            run: async () => ({ meta: { changes: 1 } })
          };
        }
      };
    }
  };
}
const headers = new Headers();
const user = { id: "user-a" };

test("notification preferences GET returns safe defaults without creating a row", async () => {
  const DB = mockDb();
  const response = await handleNotificationPreferences(new Request("https://jarvis.test/notification-preferences"), { DB }, user, headers);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.preferences, { reminders_enabled: true, reminder_lead_minutes: 15, timezone: "UTC", exists: false });
  assert.equal(DB.calls.length, 1);
});

test("notification preferences PATCH stores only the authenticated user's validated settings", async () => {
  const DB = mockDb();
  const payload = { reminders_enabled: false, reminder_lead_minutes: 30, timezone: "Africa/Harare" };
  const response = await handleNotificationPreferences(new Request("https://jarvis.test/notification-preferences", {
    method: "PATCH", body: JSON.stringify(payload), headers: { "Content-Type": "application/json" }
  }), { DB }, user, headers);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.success, true);
  assert.deepEqual(body.preferences, { ...payload, exists: true });
  assert.equal(DB.calls.length, 1);
  assert.equal(DB.calls[0].args[0], "user-a");
  assert.equal(DB.calls[0].args[1], 0);
  assert.equal(DB.calls[0].args[2], 30);
  assert.equal(DB.calls[0].args[3], "Africa/Harare");
});

test("notification preferences PATCH rejects invalid lead times and timezones without writing", async () => {
  const DB = mockDb();
  const payload = { reminders_enabled: true, reminder_lead_minutes: 7, timezone: "Not/A_Timezone" };
  const response = await handleNotificationPreferences(new Request("https://jarvis.test/notification-preferences", {
    method: "PATCH", body: JSON.stringify(payload)
  }), { DB }, user, headers);
  assert.equal(response.status, 400);
  assert.equal(DB.calls.length, 0);
});

test("upcoming task reminders use the per-user lead time and avoid disabled accounts", async () => {
  const DB = mockDb({ taskRows: [{
    task_id: "task-a", user_id: "user-a", title: "Review", due_at: "2026-12-25T12:30:00.000Z", reminder_lead_minutes: 30
  }] });
  const result = await createUpcomingTaskNotifications({ DB }, "2026-12-25T12:05:00.000Z");
  assert.deepEqual(result, { skipped: false, created: 1 });
  assert.match(DB.calls[0].sql, /COALESCE\(p\.reminders_enabled,1\)=1/);
  assert.match(DB.calls[0].sql, /reminder_lead_minutes/);
  assert.equal(DB.calls[1].args[1], "user-a");
  assert.equal(DB.calls[1].args[5], "2026-12-25T12:00:00.000Z");
  assert.match(DB.calls[0].sql, /datetime\(n\.scheduled_for\) < datetime\(t\.due_at\)/);
});

test("overdue task reminder query excludes accounts that disabled reminders", async () => {
  const DB = mockDb();
  const result = await createDueTaskNotifications({ DB }, "2026-12-25T12:05:00.000Z");
  assert.deepEqual(result, { skipped: false, created: 0 });
  assert.match(DB.calls[0].sql, /COALESCE\(p\.reminders_enabled,1\)=1/);
});
