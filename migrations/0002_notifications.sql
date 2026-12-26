-- JARVIS D1 migration v2: in-app task notifications
CREATE TABLE IF NOT EXISTS jarvis_notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES jarvis_users(id) ON DELETE CASCADE,
  task_id TEXT REFERENCES jarvis_tasks(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK (kind IN ('task_due')),
  title TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  scheduled_for TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  read_at TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_task_due_once
  ON jarvis_notifications(task_id, kind, scheduled_for) WHERE task_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_user_created
  ON jarvis_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread
  ON jarvis_notifications(user_id, read_at, created_at DESC);
