const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function respond(data, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: output });
}
export async function createDueTaskNotifications(env, now = new Date().toISOString()) {
  if (!env.DB || typeof env.DB.prepare !== "function") return { skipped: true, created: 0 };
  const result = await env.DB.prepare(
    "SELECT t.id AS task_id, t.user_id, t.title, t.due_at FROM jarvis_tasks t " +
    "WHERE t.deleted_at IS NULL AND t.status IN ('todo','in_progress') AND t.due_at IS NOT NULL AND datetime(t.due_at) <= datetime(?) " +
    "AND NOT EXISTS (SELECT 1 FROM jarvis_notifications n WHERE n.task_id = t.id AND n.kind = 'task_due' AND n.scheduled_for = t.due_at) " +
    "ORDER BY t.due_at ASC LIMIT 100"
  ).bind(now).all();
  let created = 0;
  for (const task of result.results || []) {
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO jarvis_notifications (id, user_id, task_id, kind, title, message, scheduled_for) " +
      "VALUES (?, ?, ?, 'task_due', ?, ?, ?)"
    ).bind(crypto.randomUUID(), task.user_id, task.task_id, "任务已到期："+String(task.title).slice(0,200),
      "这项任务已到截止时间，请检查进度。", task.due_at).run();
    created += Number(inserted.meta && inserted.meta.changes || 0);
  }
  return { skipped: false, created };
}
export async function handleNotifications(request, env, url, user, headers) {
  if (!env.DB || typeof env.DB.prepare !== "function") return respond({success:false,error:"账户数据库尚未配置。"},503,headers);
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "notifications" || parts.length > 2) return respond({success:false,error:"接口不存在。"},404,headers);
  try {
    if (parts.length === 1 && request.method === "GET") {
      const rawLimit = Number(url.searchParams.get("limit") || 50);
      const limit = Number.isInteger(rawLimit) ? Math.min(100,Math.max(1,rawLimit)) : 50;
      const result = await env.DB.prepare(
        "SELECT * FROM jarvis_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?"
      ).bind(user.id,limit).all();
      return respond({success:true,items:result.results || []},200,headers);
    }
    if (parts.length === 2 && request.method === "PATCH") {
      if (!ID_PATTERN.test(parts[1])) return respond({success:false,error:"通知编号无效。"},400,headers);
      let payload;
      try {
        const raw=await request.text();
        if(new TextEncoder().encode(raw).byteLength>1000) return respond({success:false,error:"请求内容过大。"},413,headers);
        payload=JSON.parse(raw);
      } catch { return respond({success:false,error:"请求必须是有效的 JSON。"},400,headers); }
      if (!payload || Object.keys(payload).length!==1 || payload.read!==true) {
        return respond({success:false,error:"只允许将通知标记为已读。"},400,headers);
      }
      const now=new Date().toISOString();
      const result=await env.DB.prepare(
        "UPDATE jarvis_notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL"
      ).bind(now,parts[1],user.id).run();
      if (!(result.meta && result.meta.changes)) return respond({success:false,error:"通知不存在或已读。"},404,headers);
      return respond({success:true,read_at:now},200,headers);
    }
    return respond({success:false,error:"接口不存在或请求方法不受支持。"},404,headers);
  } catch (error) {
    console.error("JARVIS notifications failed:",error && error.message ? error.message : "unknown");
    return respond({success:false,error:"提醒服务暂时不可用，请稍后重试。"},500,headers);
  }
}


export async function createUpcomingTaskNotifications(env, now = new Date().toISOString()) {
  if (!env.DB || typeof env.DB.prepare !== "function") return { skipped: true, created: 0 };
  const result = await env.DB.prepare(
    "SELECT t.id AS task_id, t.user_id, t.title, t.due_at FROM jarvis_tasks t " +
    "WHERE t.deleted_at IS NULL AND t.status IN ('todo','in_progress') AND t.due_at IS NOT NULL " +
    "AND datetime(t.due_at) > datetime(?) AND datetime(t.due_at) <= datetime(?, '+15 minutes') " +
    "AND NOT EXISTS (SELECT 1 FROM jarvis_notifications n WHERE n.task_id = t.id AND n.kind = 'task_due' AND datetime(n.scheduled_for) = datetime(t.due_at, '-15 minutes')) " +
    "ORDER BY t.due_at ASC LIMIT 100"
  ).bind(now,now).all();
  let created = 0;
  for (const task of result.results || []) {
    const reminderAt = new Date(Date.parse(task.due_at) - 15 * 60 * 1000).toISOString();
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO jarvis_notifications (id, user_id, task_id, kind, title, message, scheduled_for) " +
      "VALUES (?, ?, ?, 'task_due', ?, ?, ?)"
    ).bind(crypto.randomUUID(), task.user_id, task.task_id,
      "任务即将到期："+String(task.title).slice(0,200),
      "这项任务将在 15 分钟内到期，请提前检查进度。", reminderAt).run();
    created += Number(inserted.meta && inserted.meta.changes || 0);
  }
  return { skipped: false, created };
}
