# JARVIS Cloudflare Worker

This directory contains the source for the JARVIS chat API.

## Routes
- `GET /health` — health check
- `POST /chat` — Cloudflare Workers AI chat completion
- `OPTIONS /chat` — browser CORS preflight

## Configuration
The Worker requires the Cloudflare Workers AI binding named `AI`. The default model is configured by `JARVIS_MODEL`; override it in Worker variables if that model is unavailable in your account or region.

Set `ALLOWED_ORIGINS` to a comma-separated list of exact browser origins. Do not use a wildcard for a credentialed or private assistant.

## Deploy
From this repository root, with Wrangler authenticated to the intended Cloudflare account:

```sh
npx wrangler deploy
```

Before deploying, verify the Worker name and account in Wrangler. This config targets the existing Worker name `jarvis-ai-backend`; deploying replaces its active code. Keep the existing deployment available until the new version passes health and chat tests.

## Local tests
```sh
node --test tests/smoke.test.js tests/worker.test.mjs
```

The current API validates message count and size, accepts only user/assistant messages, enforces an exact CORS allowlist, and does not expose internal model errors to browsers. It does not yet provide user login, per-user memory, durable rate limiting, or execution approvals.
