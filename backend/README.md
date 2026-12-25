# JARVIS Cloudflare Worker

This directory contains the source for the JARVIS chat API.

## Routes
- `GET /health` — health check
- `POST /chat` — Cloudflare Workers AI chat completion
- `OPTIONS /chat` — browser CORS preflight
- `GET /notifications` — list the signed-in user's in-app reminders
- `PATCH /notifications/:id` — mark one of the user's reminders as read
- `POST /assistant/daily-summary` — generate a read-only, date-specific task summary for the authenticated user

The Worker also runs a scheduled check every 15 minutes. It creates an in-app reminder 15 minutes before an unfinished task is due when the scheduler sees it in that window, and another reminder when the task reaches its due time. Notifications are private to the owning account and duplicate reminders are prevented by a unique database index. This is an in-app inbox only; Android push delivery is not implemented.

## Configuration
The Worker requires the Cloudflare Workers AI binding named `AI` and a Cloudflare D1 binding named `DB` for accounts, tasks, and notifications. Apply `migrations/0001_init.sql` followed by `migrations/0002_notifications.sql` to the intended D1 database before enabling account and reminder features. The default model is configured by `JARVIS_MODEL`; override it in Worker variables if that model is unavailable in your account or region.

Set `ALLOWED_ORIGINS` to a comma-separated list of exact browser origins. Do not use a wildcard for a credentialed or private assistant.

## Android / PWA
The static frontend includes a web app manifest and a service worker for installing the shell on supported Android browsers. The interface shell can load from cache after a first successful visit; AI chat, account, task, memory, and reminder APIs still require an internet connection. Serve the site over HTTPS (GitHub Pages qualifies) before installing it.

## Deploy
From this repository root, with Wrangler authenticated to the intended Cloudflare account:

```sh
npx wrangler deploy
```

Before deploying, verify the Worker name and account in Wrangler. This config targets the existing Worker name `jarvis-ai-backend`; deploying replaces its active code. Keep the existing deployment available until the new version passes health and chat tests.

## Local tests
```sh
node --test tests/smoke.test.js tests/worker.test.mjs tests/notifications.test.mjs
```

The daily summary reads only the authenticated user's active tasks and tasks completed within the requested UTC date window. It produces a summary and recommendations only; it does not modify tasks or memories. The current API validates message count and size, accepts only user/assistant messages, enforces an exact CORS allowlist, and does not expose internal model errors to browsers. The reminder scheduler needs the D1 `DB` binding and both migrations applied. Without D1 it safely skips scheduled reminder work. Android push notifications, email/SMS delivery, user-configurable reminder times, durable rate limiting, and external execution approvals are not implemented.
