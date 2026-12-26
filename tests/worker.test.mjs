import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";
import { hashSessionToken } from "../src/auth.mjs";

const env = {
  ALLOWED_ORIGINS: "https://maoningzhiu-a11y.github.io",
  AI: { run: async () => ({ response: "你好，我是贾维斯。" }) }
};
const origin = "https://maoningzhiu-a11y.github.io";
const post = (body, headers = {}) => new Request("https://example.workers.dev/chat", {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin, ...headers },
  body: JSON.stringify(body)
});

test("health endpoint returns healthy status and CORS", async () => {
  const response = await worker.fetch(new Request("https://example.workers.dev/health", {
    headers: { Origin: origin }
  }), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  assert.equal((await response.json()).status, "ok");
});

test("OPTIONS preflight is supported", async () => {
  const response = await worker.fetch(new Request("https://example.workers.dev/chat", {
    method: "OPTIONS", headers: { Origin: origin }
  }), env);
  assert.equal(response.status, 204);
});

test("chat returns a validated AI reply", async () => {
  const response = await worker.fetch(post({
    messages: [{ role: "user", content: "你好" }]
  }), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true, reply: "你好，我是贾维斯。" });
});

test("unknown browser origins are rejected", async () => {
  const response = await worker.fetch(post(
    { messages: [{ role: "user", content: "你好" }] },
    { Origin: "https://evil.example" }
  ), env);
  assert.equal(response.status, 403);
});

test("invalid message arrays are rejected before model invocation", async () => {
  const response = await worker.fetch(post({ messages: [] }), env);
  assert.equal(response.status, 400);
});

test("missing AI binding reports service unavailable", async () => {
  const response = await worker.fetch(post({
    messages: [{ role: "user", content: "你好" }]
  }), {});
  assert.equal(response.status, 503);
});

test("malformed JSON is rejected with a client error", async () => {
  const request = new Request("https://example.workers.dev/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: "{not-json"
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 400);
});

test("oversized UTF-8 request bodies are rejected even without Content-Length", async () => {
  const request = new Request("https://example.workers.dev/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ messages: [{ role: "user", content: "字".repeat(7000) }] })
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 413);
});

test("unsupported methods are rejected", async () => {
  const request = new Request("https://example.workers.dev/chat", {
    method: "GET", headers: { Origin: origin }
  });
  const response = await worker.fetch(request, env);
  assert.equal(response.status, 405);
});

test("unknown routes return not found", async () => {
  const response = await worker.fetch(new Request("https://example.workers.dev/private", {
    headers: { Origin: origin }
  }), env);
  assert.equal(response.status, 404);
});

test("empty model output is rejected rather than reported as success", async () => {
  const response = await worker.fetch(post({
    messages: [{ role: "user", content: "你好" }]
  }), { ...env, AI: { run: async () => ({ response: "  " }) } });
  assert.equal(response.status, 502);
});

test("model exceptions return a safe error response", async () => {
  const response = await worker.fetch(post({
    messages: [{ role: "user", content: "你好" }]
  }), { ...env, AI: { run: async () => { throw new Error("private upstream detail"); } } });
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.doesNotMatch(JSON.stringify(body), /private upstream detail/);
});

test("authenticated chat receives only the current user's stored context", async () => {
  const token = "a".repeat(48);
  const tokenHash = await hashSessionToken(token);
  const db = {
    prepare(sql) {
      return {
        args: [],
        bind(...args) { this.args=args; return this; },
        async first() {
          if (sql.includes("JOIN jarvis_users")) return this.args[0] === tokenHash
            ? { id:"user-1", username:"tester", created_at:"2026-01-01", session_id:"session-1" } : null;
          return null;
        },
        async all() {
          if (sql.includes("jarvis_memories")) return { results:[{category:"preference",content:"Prefer concise Chinese replies",importance:5}] };
          if (sql.includes("jarvis_tasks")) return { results:[{title:"Review weekly plan",status:"todo",priority:"high",due_at:null}] };
          return { results:[] };
        },
        async run() { return { success:true }; }
      };
    }
  };
  let modelMessages;
  const response = await worker.fetch(post(
    { messages:[{role:"user",content:"帮我安排今天"}] },
    { Authorization:"Bearer "+token }
  ), { ...env, DB:db, AI:{ run:async (_model,args)=>{modelMessages=args.messages;return {response:"好的。"};} } });
  assert.equal(response.status,200);
  assert.equal(modelMessages[0].role,"system");
  assert.match(modelMessages[0].content,/Prefer concise Chinese replies/);
  assert.match(modelMessages[0].content,/Review weekly plan/);
});

test("authenticated chat rejects expired or invalid sessions", async () => {
  const response = await worker.fetch(post(
    { messages:[{role:"user",content:"你好"}] },
    { Authorization:"Bearer "+"b".repeat(48) }
  ), { ...env, DB:{ prepare:()=>({bind(){return this;},async first(){return null;},async run(){return {success:true};}})} });
  assert.equal(response.status,401);
});
