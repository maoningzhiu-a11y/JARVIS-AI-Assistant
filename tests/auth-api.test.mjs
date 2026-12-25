import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";

class FakeD1 {
  users = [];
  sessions = [];
  prepare(sql) {
    const db = this;
    return {
      args: [],
      bind(...args) { this.args = args; return this; },
      async first() {
        const a = this.args;
        if (sql.includes("FROM jarvis_users WHERE username_normalized")) {
          return db.users.find((u) => u.username_normalized === a[0]) || null;
        }
        if (sql.includes("FROM jarvis_sessions s JOIN jarvis_users")) {
          const session = db.sessions.find((s) => s.token_hash === a[0] &&
            !s.revoked_at && s.expires_at > a[1]);
          if (!session) return null;
          const user = db.users.find((u) => u.id === session.user_id && !u.disabled_at);
          return user ? { id: user.id, username: user.username, created_at: user.created_at, session_id: session.id } : null;
        }
        return null;
      },
      async run() {
        const a = this.args;
        if (sql.includes("INSERT INTO jarvis_users")) {
          if (db.users.some((u) => u.username_normalized === a[2])) throw new Error("UNIQUE");
          db.users.push({ id:a[0], username:a[1], username_normalized:a[2],
            password_hash:a[3], password_salt:a[4], created_at:new Date().toISOString() });
        } else if (sql.includes("INSERT INTO jarvis_sessions")) {
          db.sessions.push({ id:a[0], user_id:a[1], token_hash:a[2], expires_at:a[3], revoked_at:null });
        } else if (sql.includes("UPDATE jarvis_sessions SET last_seen_at")) {
          const row = db.sessions.find((s) => s.id === a[1]); if (row) row.last_seen_at = a[0];
        } else if (sql.includes("UPDATE jarvis_sessions SET revoked_at")) {
          const row = db.sessions.find((s) => s.id === a[1]); if (row) row.revoked_at = a[0];
        }
        return { success: true };
      }
    };
  }
}

const origin = "https://maoningzhiu-a11y.github.io";
const limiter = { limit: async () => ({ success: true }) };
const request = (path, method, body, token) => new Request("https://api.example.workers.dev" + path, {
  method,
  headers: {
    Origin: origin,
    ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    ...(token ? { Authorization: "Bearer " + token } : {})
  },
  ...(body === undefined ? {} : { body: JSON.stringify(body) })
});

test("registration remains disabled unless explicitly enabled", async () => {
  const response = await worker.fetch(request("/auth/register", "POST", {
    username: "jarvis_user", password: "long-enough-password-123"
  }), { DB: new FakeD1(), AUTH_LIMITER: limiter });
  assert.equal(response.status, 403);
});

test("auth endpoints fail closed when rate limiting is not configured", async () => {
  const response = await worker.fetch(request("/auth/login", "POST", {
    username: "jarvis_user", password: "long-enough-password-123"
  }), { DB: new FakeD1() });
  assert.equal(response.status, 429);
});

test("register, authenticate, and revoke a session", async () => {
  const DB = new FakeD1();
  const env = { DB, AUTH_LIMITER: limiter, ALLOW_REGISTRATION: "true" };
  const registered = await worker.fetch(request("/auth/register", "POST", {
    username: "Jarvis_User", password: "long-enough-password-123"
  }), env);
  assert.equal(registered.status, 201);
  const registration = await registered.json();
  assert.ok(registration.token);
  assert.equal(DB.users.length, 1);
  assert.equal(DB.sessions.length, 1);
  assert.notEqual(DB.sessions[0].token_hash, registration.token);

  const me = await worker.fetch(request("/auth/me", "GET", undefined, registration.token), env);
  assert.equal(me.status, 200);
  assert.equal((await me.json()).user.username, "Jarvis_User");

  const logout = await worker.fetch(request("/auth/logout", "POST", {}, registration.token), env);
  assert.equal(logout.status, 200);
  const afterLogout = await worker.fetch(request("/auth/me", "GET", undefined, registration.token), env);
  assert.equal(afterLogout.status, 401);
});

test("login verifies the password and returns a new session", async () => {
  const DB = new FakeD1();
  const env = { DB, AUTH_LIMITER: limiter, ALLOW_REGISTRATION: "true" };
  await worker.fetch(request("/auth/register", "POST", {
    username: "login_test", password: "long-enough-password-456"
  }), env);
  const response = await worker.fetch(request("/auth/login", "POST", {
    username: "LOGIN_TEST", password: "long-enough-password-456"
  }), env);
  assert.equal(response.status, 200);
  assert.ok((await response.json()).token);
  const denied = await worker.fetch(request("/auth/login", "POST", {
    username: "login_test", password: "incorrect-password-000"
  }), env);
  assert.equal(denied.status, 401);
});
