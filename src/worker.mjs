const DEFAULT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
const DEFAULT_ORIGINS = [
  "https://maoningzhiu-a11y.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:5500"
];
const MAX_MESSAGES = 12;
const MAX_MESSAGE_CHARS = 4000;
const MAX_TOTAL_CHARS = 12000;
const MAX_REQUEST_BYTES = 20000;

function allowedOrigins(env) {
  if (typeof env.ALLOWED_ORIGINS === "string" && env.ALLOWED_ORIGINS.trim()) {
    return env.ALLOWED_ORIGINS.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return DEFAULT_ORIGINS;
}

function corsHeaders(origin, env) {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400"
  });
  if (origin && allowedOrigins(env).includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

function json(data, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: output });
}

function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_MESSAGES) {
    return "messages 必须是 1 至 12 条的数组。";
  }
  let total = 0;
  for (const item of messages) {
    if (!item || typeof item !== "object" || !["user", "assistant"].includes(item.role) ||
        typeof item.content !== "string" || !item.content.trim()) {
      return "每条消息必须包含有效的 user/assistant role 和非空 content。";
    }
    if (item.content.length > MAX_MESSAGE_CHARS) {
      return "单条消息不能超过 4000 个字符。";
    }
    total += item.content.length;
  }
  if (total > MAX_TOTAL_CHARS) return "本次对话内容过长，请缩短后重试。";
  if (messages[messages.length - 1].role !== "user") return "最后一条消息必须来自 user。";
  return null;
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = corsHeaders(origin, env);
    const url = new URL(request.url);

    if (origin && !allowedOrigins(env).includes(origin)) {
      return json({ success: false, error: "该来源未获授权。" }, 403, headers);
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ success: true, service: "JARVIS API", status: "ok" }, 200, headers);
    }
    if (url.pathname !== "/chat") {
      return json({ success: false, error: "接口不存在。" }, 404, headers);
    }
    if (request.method !== "POST") {
      return json({ success: false, error: "仅支持 POST 请求。" }, 405, headers);
    }
    if (!env.AI || typeof env.AI.run !== "function") {
      return json({ success: false, error: "AI 服务尚未配置，请检查 Cloudflare AI binding。" }, 503, headers);
    }

    let body;
    try {
      const rawBody = await request.text();
      if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BYTES) {
        return json({ success: false, error: "请求内容过大。" }, 413, headers);
      }
      body = JSON.parse(rawBody);
    } catch {
      return json({ success: false, error: "请求必须是有效的 JSON。" }, 400, headers);
    }

    const validationError = validateMessages(body && body.messages);
    if (validationError) return json({ success: false, error: validationError }, 400, headers);

    try {
      const result = await env.AI.run(env.JARVIS_MODEL || DEFAULT_MODEL, {
        messages: body.messages.map(({ role, content }) => ({ role, content: content.trim() }))
      });
      const reply = result && typeof result.response === "string"
        ? result.response.trim()
        : "";
      if (!reply) {
        return json({ success: false, error: "AI 暂时没有返回有效内容，请稍后重试。" }, 502, headers);
      }
      return json({ success: true, reply }, 200, headers);
    } catch (error) {
      console.error("JARVIS AI request failed:", error && error.message ? error.message : "unknown");
      return json({ success: false, error: "AI 服务暂时不可用，请稍后重试。" }, 502, headers);
    }
  }
};
