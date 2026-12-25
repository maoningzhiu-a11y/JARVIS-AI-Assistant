const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 12000;
function respond(data, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: output });
}
async function parseBody(request) {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return { error: "请求内容过大。", status: 413 };
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "请求内容格式不正确。", status: 400 };
    return { value };
  } catch { return { error: "请求必须是有效的 JSON。", status: 400 }; }
}
function validPayload(payload, partial = false) {
  const allowed = ["name", "description"];
  for (const [key, value] of Object.entries(payload)) {
    if (!allowed.includes(key)) return "不支持的字段：" + key;
    if (key === "name" && (typeof value !== "string" || !value.trim() || value.trim().length > 80)) return "项目名称须为 1 至 80 个字符。";
    if (key === "description" && (typeof value !== "string" || value.length > 2000)) return "项目说明不能超过 2000 个字符。";
  }
  if (!partial && (typeof payload.name !== "string" || !payload.name.trim())) return "项目名称不能为空。";
  if (partial && !Object.keys(payload).length) return "没有提供要修改的字段。";
  return null;
}
export async function handleProjects(request, env, url, user, headers) {
  const db = env.DB;
  if (!db || typeof db.prepare !== "function") return respond({ success: false, error: "账户数据库尚未配置。" }, 503, headers);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts.length > 2) return respond({ success: false, error: "接口不存在。" }, 404, headers);
  try {
    if (parts.length === 1) {
      if (request.method === "GET") {
        const rows = await db.prepare("SELECT * FROM jarvis_projects WHERE user_id = ? AND archived_at IS NULL ORDER BY updated_at DESC LIMIT ?")
          .bind(user.id, 100).all();
        return respond({ success: true, items: rows.results || [] }, 200, headers);
      }
      if (request.method !== "POST") return respond({ success: false, error: "仅支持 GET 或 POST。" }, 405, headers);
      const parsed = await parseBody(request);
      if (parsed.error) return respond({ success: false, error: parsed.error }, parsed.status, headers);
      const error = validPayload(parsed.value);
      if (error) return respond({ success: false, error }, 400, headers);
      const id = crypto.randomUUID(), now = new Date().toISOString();
      const name = parsed.value.name.trim();
      const description = parsed.value.description || "";
      try {
        await db.prepare("INSERT INTO jarvis_projects (id, user_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)")
          .bind(id, user.id, name, description, now, now).run();
      } catch {
        return respond({ success: false, error: "项目创建失败，名称可能已存在。" }, 409, headers);
      }
      const item = await db.prepare("SELECT * FROM jarvis_projects WHERE id = ? AND user_id = ?")
        .bind(id, user.id).first();
      return respond({ success: true, item }, 201, headers);
    }
    const id = parts[1];
    if (!ID_PATTERN.test(id)) return respond({ success: false, error: "项目编号无效。" }, 400, headers);
    const current = await db.prepare("SELECT * FROM jarvis_projects WHERE id = ? AND user_id = ? AND archived_at IS NULL")
      .bind(id, user.id).first();
    if (!current) return respond({ success: false, error: "项目不存在。" }, 404, headers);
    if (request.method === "DELETE") {
      const now = new Date().toISOString();
      await db.prepare("UPDATE jarvis_projects SET archived_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND archived_at IS NULL")
        .bind(now, now, id, user.id).run();
      return respond({ success: true }, 200, headers);
    }
    if (request.method !== "PATCH") return respond({ success: false, error: "仅支持 PATCH 或 DELETE。" }, 405, headers);
    const parsed = await parseBody(request);
    if (parsed.error) return respond({ success: false, error: parsed.error }, parsed.status, headers);
    const error = validPayload(parsed.value, true);
    if (error) return respond({ success: false, error }, 400, headers);
    const keys = Object.keys(parsed.value);
    const assignments = keys.map((key) => key + " = ?");
    assignments.push("updated_at = ?");
    const values = keys.map((key) => key === "name" ? parsed.value[key].trim() : parsed.value[key]);
    const now = new Date().toISOString();
    try {
      await db.prepare("UPDATE jarvis_projects SET " + assignments.join(", ") + " WHERE id = ? AND user_id = ? AND archived_at IS NULL")
        .bind(...values, now, id, user.id).run();
    } catch {
      return respond({ success: false, error: "项目更新失败，名称可能已存在。" }, 409, headers);
    }
    const item = await db.prepare("SELECT * FROM jarvis_projects WHERE id = ? AND user_id = ? AND archived_at IS NULL")
      .bind(id, user.id).first();
    return respond({ success: true, item }, 200, headers);
  } catch (error) {
    console.error("JARVIS project request failed:", error && error.message ? error.message : "unknown");
    return respond({ success: false, error: "项目服务暂时不可用，请稍后重试。" }, 500, headers);
  }
}
