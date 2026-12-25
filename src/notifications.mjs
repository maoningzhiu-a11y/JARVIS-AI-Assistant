const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LEAD_OPTIONS = [5, 15, 30, 60];
const DEFAULT_PREFERENCES = { reminders_enabled: true, reminder_lead_minutes: 15, timezone: "UTC" };
function respond(data, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers: output });
}
function validTimezone(value) {
  if (typeof value !== "string" || value.length > 80 || !value.trim()) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: value }).format(); return true; }
  catch { return false; }
}
function preferenceShape(row) {
  return {
    reminders_enabled: row ? Number(row.reminders_enabled) === 1 : DEFAULT_PREFERENCES.reminders_enabled,
    reminder_lead_minutes: row ? Number(row.reminder_lead_minutes) : DEFAULT_PREFERENCES.reminder_lead_minutes,
    timezone: row ? row.timezone : DEFAULT_PREFERENCES.timezone,
    exists: !!row
  };
}
export async function handleNotificationPreferences(request, env, user, headers) {
  if (!env.DB || typeof env.DB.prepare !== "function") return respond({success:false,error:"账户数据库尚未配置。"},503,headers);
  try {
    if (request.method === "GET") {
      const row = await env.DB.prepare("SELECT reminders_enabled, reminder_lead_minutes, timezone FROM jarvis_notification_preferences WHERE user_id = ?").bind(user.id).first();
      return respond({success:true,preferences:preferenceShape(row)},200,headers);
    }
    if (request.method !== "PATCH") return respond({success:false,error:"接口不存在或请求方法不受支持。"},404,headers);
    let payload;
    try {
      const raw=await request.text();
      if(new TextEncoder().encode(raw).byteLength>1000)return respond({success:false,error:"请求内容过大。"},413,headers);
      payload=JSON.parse(raw);
    } catch { return respond({success:false,error:"请求必须是有效的 JSON。"},400,headers); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return respond({success:false,error:"设置内容无效。"},400,headers);
    const keys=Object.keys(payload);
    if (keys.length!==3 || !keys.every(key=>["reminders_enabled","reminder_lead_minutes","timezone"].includes(key)) ||
        typeof payload.reminders_enabled!=="boolean" || !LEAD_OPTIONS.includes(payload.reminder_lead_minutes) ||
        !validTimezone(payload.timezone)) {
      return respond({success:false,error:"提醒开关、提前时间或时区格式无效。"},400,headers);
    }
    await env.DB.prepare(
      "INSERT INTO jarvis_notification_preferences (user_id, reminders_enabled, reminder_lead_minutes, timezone, updated_at) VALUES (?, ?, ?, ?, ?) " +
      "ON CONFLICT(user_id) DO UPDATE SET reminders_enabled=excluded.reminders_enabled, reminder_lead_minutes=excluded.reminder_lead_minutes, timezone=excluded.timezone, updated_at=excluded.updated_at"
    ).bind(user.id,payload.reminders_enabled?1:0,payload.reminder_lead_minutes,payload.timezone,new Date().toISOString()).run();
    return respond({success:true,preferences:{...payload,exists:true}},200,headers);
  } catch (error) {
    console.error("JARVIS notification preferences failed:",error && error.message ? error.message : "unknown");
    return respond({success:false,error:"提醒设置暂时无法保存，请稍后重试。"},500,headers);
  }
}
export async function createDueTaskNotifications(env, now = new Date().toISOString()) {
  if (!env.DB || typeof env.DB.prepare !== "function") return { skipped: true, created: 0 };
  const result = await env.DB.prepare(
    "SELECT t.id AS task_id, t.user_id, t.title, t.due_at FROM jarvis_tasks t " +
    "LEFT JOIN jarvis_notification_preferences p ON p.user_id=t.user_id " +
    "WHERE COALESCE(p.reminders_enabled,1)=1 AND t.deleted_at IS NULL AND t.status IN ('todo','in_progress') AND t.due_at IS NOT NULL AND datetime(t.due_at) <= datetime(?) " +
    "AND NOT EXISTS (SELECT 1 FROM jarvis_notifications n WHERE n.task_id = t.id AND n.kind = 'task_due' AND n.scheduled_for = t.due_at) " +
    "ORDER BY t.due_at ASC LIMIT 100"
  ).bind(now).all();
  let created = 0;
  for (const task of result.results || []) {
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO jarvis_notifications (id, user_id, task_id, kind, title, message, scheduled_for) VALUES (?, ?, ?, 'task_due', ?, ?, ?)"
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
      const result = await env.DB.prepare("SELECT * FROM jarvis_notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?").bind(user.id,limit).all();
      return respond({success:true,items:result.results || []},200,headers);
    }
    if (parts.length === 1 && request.method === "PATCH") {
      let payload;
      try {
        const raw=await request.text();
        if(new TextEncoder().encode(raw).byteLength>1000)return respond({success:false,error:"请求内容过大。"},413,headers);
        payload=JSON.parse(raw);
      } catch { return respond({success:false,error:"请求必须是有效的 JSON。"},400,headers); }
      if (!payload || Object.keys(payload).length!==1 || payload.read!==true) return respond({success:false,error:"只允许将通知标记为已读。"},400,headers);
      const now=new Date().toISOString();
      const result=await env.DB.prepare("UPDATE jarvis_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL").bind(now,user.id).run();
      return respond({success:true,updated:Number(result.meta && result.meta.changes || 0),read_at:now},200,headers);
    }
    if (parts.length === 2 && request.method === "PATCH") {
      if (!ID_PATTERN.test(parts[1])) return respond({success:false,error:"通知编号无效。"},400,headers);
      let payload;
      try {
        const raw=await request.text();
        if(new TextEncoder().encode(raw).byteLength>1000)return respond({success:false,error:"请求内容过大。"},413,headers);
        payload=JSON.parse(raw);
      } catch { return respond({success:false,error:"请求必须是有效的 JSON。"},400,headers); }
      if (!payload || Object.keys(payload).length!==1 || payload.read!==true) return respond({success:false,error:"只允许将通知标记为已读。"},400,headers);
      const now=new Date().toISOString();
      const result=await env.DB.prepare("UPDATE jarvis_notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL").bind(now,parts[1],user.id).run();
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
    "SELECT t.id AS task_id, t.user_id, t.title, t.due_at, COALESCE(p.reminder_lead_minutes,15) AS reminder_lead_minutes " +
    "FROM jarvis_tasks t LEFT JOIN jarvis_notification_preferences p ON p.user_id=t.user_id " +
    "WHERE COALESCE(p.reminders_enabled,1)=1 AND t.deleted_at IS NULL AND t.status IN ('todo','in_progress') AND t.due_at IS NOT NULL " +
    "AND datetime(t.due_at) > datetime(?) AND datetime(t.due_at) <= datetime(?, '+' || COALESCE(p.reminder_lead_minutes,15) || ' minutes') " +
    "AND NOT EXISTS (SELECT 1 FROM jarvis_notifications n WHERE n.task_id = t.id AND n.kind = 'task_due' AND datetime(n.scheduled_for) < datetime(t.due_at)) " +
    "ORDER BY t.due_at ASC LIMIT 100"
  ).bind(now,now).all();
  let created = 0;
  for (const task of result.results || []) {
    const lead = LEAD_OPTIONS.includes(Number(task.reminder_lead_minutes)) ? Number(task.reminder_lead_minutes) : 15;
    const reminderAt = new Date(Date.parse(task.due_at) - lead * 60000).toISOString();
    const inserted = await env.DB.prepare("INSERT OR IGNORE INTO jarvis_notifications (id, user_id, task_id, kind, title, message, scheduled_for) VALUES (?, ?, ?, 'task_due', ?, ?, ?)")
      .bind(crypto.randomUUID(), task.user_id, task.task_id, "任务即将到期："+String(task.title).slice(0,200),
        "这项任务将在 "+lead+" 分钟内到期，请提前检查进度。", reminderAt).run();
    created += Number(inserted.meta && inserted.meta.changes || 0);
  }
  return { skipped: false, created };
}
