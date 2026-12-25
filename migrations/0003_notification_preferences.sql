-- JARVIS D1 migration v3: per-user in-app reminder preferences
CREATE TABLE IF NOT EXISTS jarvis_notification_preferences (
  user_id TEXT PRIMARY KEY REFERENCES jarvis_users(id) ON DELETE CASCADE,
  reminders_enabled INTEGER NOT NULL DEFAULT 1 CHECK (reminders_enabled IN (0,1)),
  reminder_lead_minutes INTEGER NOT NULL DEFAULT 15 CHECK (reminder_lead_minutes IN (5,15,30,60)),
  timezone TEXT NOT NULL DEFAULT 'UTC' CHECK (length(timezone) BETWEEN 1 AND 80),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
