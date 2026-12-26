const MAX_BODY_BYTES = 20000;
const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function respond(data, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: output });
}
async function bodyOf(request) {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return { error: "请求内容过大。", status: 413 };
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "请求内容格式不正确。", status: 400 };
    return { value };
  } catch { return { error: "请求必须是有效的 JSON。", status: 400 }; }
}
async function validProject(db, projectId, userId) {
  if (projectId === null || projectId === undefined || projectId === "") return true;
  if (typeof projectId !== "string" || !ID_PATTERN.test(projectId)) return false;
  const row = await db.prepare("SELECT id FROM jarvis_projects WHERE id = ? AND user_id = ? AND archived_at IS NULL")
    .bind(projectId, userId).first();
  return Boolean(row);
}
const MEMORY_FIELDS = ["category", "content", "importance", "project_id"];
const TASK_FIELDS = ["title", "description", "status", "priority", "due_at", "project_id"];
function validField(kind, key, value) {
  if (kind === "memory") {
    if (key === "category") return typeof value === "string" && value.trim().length > 0 && value.length <= 40;
    if (key === "content") return typeof value === "string" && value.trim().length > 0 && value.length <= 8000;
    if (key === "importance") return Number.isInteger(value) && value >= 1 && value <= 5;
    if (key === "project_id") return value === null || typeof value === "string";
  } else {
    if (key === "title") return typeof value === "string" && value.trim().length > 0 && value.length <= 200;
    if (key === "description") return typeof value === "string" && value.length <= 4000;
    if (key === "status") return ["todo", "in_progress", "completed", "cancelled"].includes(value);
    if (key === "priority") return ["low", "normal", "high", "urgent"].includes(value);
    if (key === "due_at") return value === null || (typeof value === "string" && !Number.isNaN(Date.parse(value)));
    if (key === "project_id") return value === null || typeof value === "string";
  }
  return false;
}
async function collection(request, db, user, kind, headers, url) {
  const table = kind === "memory" ? "jarvis_memories" : "jarvis_tasks";
  const fields = kind === "memory" ? MEMORY_FIELDS : TASK_FIELDS;
  if (request.method === "GET") {
    const rawLimit = Number(url.searchParams.get("limit") || 50);
    const limit = Number.isInteger(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
    const result = await db.prepare("SELECT * FROM " + table + " WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?")
      .bind(user.id, limit).all();
    return respond({ success: true, items: result.results || [] }, 200, headers);
  }
  if (request.method !== "POST") return respond({ success: false, error: "仅支持 GET 或 POST。" }, 405, headers);
  const parsed = await bodyOf(request);
  if (parsed.error) return respond({ success: false, error: parsed.error }, parsed.status, headers);
  const payload = parsed.value;
  for (const key of Object.keys(payload)) {
    if (!fields.includes(key) || !validField(kind, key, payload[key])) return respond({ success: false, error: "字段不支持或格式不正确：" + key }, 400, headers);
  }
  if (kind === "memory" && !("content" in payload)) return respond({ success: false, error: "记忆内容不能为空。" }, 400, headers);
  if (kind === "task" && !("title" in payload)) return respond({ success: false, error: "任务标题不能为空。" }, 400, headers);
  if (!await validProject(db, payload.project_id, user.id)) return respond({ success: false, error: "项目不存在或不属于当前账户。" }, 404, headers);
  const id = crypto.randomUUID();
  const data = kind === "memory"
    ? { category: "general", importance: 3, source: "user", ...payload }
    : { description: "", status: "todo", priority: "normal", ...payload };
  const columns = ["id", "user_id", ...Object.keys(data)];
  await db.prepare("INSERT INTO " + table + " (" + columns.join(", ") + ") VALUES (" + columns.map(() => "?").join(", ") + ")")
    .bind(id, user.id, ...Object.values(data)).run();
  const item = await db.prepare("SELECT * FROM " + table + " WHERE id = ? AND user_id = ?").bind(id, user.id).first();
  return respond({ success: true, item }, 201, headers);
}
async function itemRoute(request, db, user, kind, id, headers) {
  if (!ID_PATTERN.test(id)) return respond({ success: false, error: "记录编号无效。" }, 400, headers);
  const table = kind === "memory" ? "jarvis_memories" : "jarvis_tasks";
  const fields = kind === "memory" ? MEMORY_FIELDS : TASK_FIELDS;
  const current = await db.prepare("SELECT * FROM " + table + " WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
    .bind(id, user.id).first();
  if (!current) return respond({ success: false, error: "记录不存在。" }, 404, headers);
  if (request.method === "DELETE") {
    const now = new Date().toISOString();
    await db.prepare("UPDATE " + table + " SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
      .bind(now, now, id, user.id).run();
    return respond({ success: true }, 200, headers);
  }
  if (request.method !== "PATCH") return respond({ success: false, error: "仅支持 PATCH 或 DELETE。" }, 405, headers);
  const parsed = await bodyOf(request);
  if (parsed.error) return respond({ success: false, error: parsed.error }, parsed.status, headers);
  const payload = parsed.value;
  const keys = Object.keys(payload);
  if (!keys.length) return respond({ success: false, error: "没有提供要修改的字段。" }, 400, headers);
  for (const key of keys) {
    if (!fields.includes(key) || !validField(kind, key, payload[key])) return respond({ success: false, error: "字段不支持或格式不正确：" + key }, 400, headers);
  }
  if (!await validProject(db, payload.project_id, user.id)) return respond({ success: false, error: "项目不存在或不属于当前账户。" }, 404, headers);
  const assignments = keys.map((key) => key + " = ?");
  assignments.push("updated_at = ?");
  await db.prepare("UPDATE " + table + " SET " + assignments.join(", ") + " WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
    .bind(...keys.map((key) => payload[key]), new Date().toISOString(), id, user.id).run();
  const item = await db.prepare("SELECT * FROM " + table + " WHERE id = ? AND user_id = ? AND deleted_at IS NULL")
    .bind(id, user.id).first();
  return respond({ success: true, item }, 200, headers);
}
export async function handlePersonalData(request, env, url, user, headers) {
  if (!env.DB || typeof env.DB.prepare !== "function") return respond({ success: false, error: "账户数据库尚未配置。" }, 503, headers);
  const parts = url.pathname.split("/").filter(Boolean);
  const kind = parts[0] === "memory" ? "memory" : parts[0] === "tasks" ? "task" : null;
  if (!kind || parts.length > 2) return respond({ success: false, error: "接口不存在。" }, 404, headers);
  try {
    if (parts.length === 1) return await collection(request, env.DB, user, kind, headers, url);
    return await itemRoute(request, env.DB, user, kind, parts[1], headers);
  } catch (error) {
    console.error("JARVIS personal data request failed:", error && error.message ? error.message : "unknown");
    return respond({ success: false, error: "数据服务暂时不可用，请稍后重试。" }, 500, headers);
  }
}
