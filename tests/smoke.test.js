import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);

test("index.html contains an inline script", () => {
  assert.ok(scripts.length > 0, "No inline script found");
});

test("all inline JavaScript parses", () => {
  for (const script of scripts) new vm.Script(script);
});

test("chat interface has a send handler and API endpoint", () => {
  assert.match(html, /async function send\s*\(/);
  assert.match(html, /https:\/\/jarvis-ai-backend\.maoningzhiu\.workers\.dev\/chat/);
  assert.match(html, /messages:\s*jarvisMessages\.slice\(-12\)/);
});

test("keyboard and voice input handlers are present", () => {
  assert.match(html, /e\.key===['"]Enter['"]/);
  assert.match(html, /SpeechRecognition/);
  assert.match(html, /r\.onerror/);
});

test("chat requests have timeout and strict response validation", () => {
  assert.match(html, /new AbortController\(\)/);
  assert.match(html, /setTimeout\(\(\) => controller\.abort\(\), 30000\)/);
  assert.match(html, /contentType\.toLowerCase\(\)\.includes\(['"]application\/json['"]\)/);
  assert.match(html, /data\.success !== true/);
  assert.match(html, /typeof data\.reply !== "string"/);
  assert.match(html, /clearTimeout\(timeoutId\)/);
});

test("chat history is bounded and scoped to the current tab",async()=>{
  const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/sessionStorage\.setItem\("jarvis_chat_history"/);
  assert.match(html,/jarvisMessages\.slice\(-12\)/);
  assert.match(html,/function jarvisRestoreChat\(\)/);
  assert.match(html,/function jarvisClearChat\(\)/);
});

test("speech output is opt-in, uses Chinese voice, and can be stopped",()=>{
  assert.match(html,/function jarvisToggleSpeech\(\)/);
  assert.match(html,/function jarvisSpeak\(text\)/);
  assert.match(html,/new SpeechSynthesisUtterance\(clean\)/);
  assert.match(html,/utterance\.lang="zh-CN"/);
  assert.match(html,/window\.speechSynthesis\.cancel\(\)/);
  assert.match(html,/jarvisSpeak\(data\.reply\)/);
  assert.match(html,/id="speechToggle"/);
});

test("text file import is local-first and bounded before explicit send",()=>{
  assert.match(html,/id="jarvisFileInput"/);
  assert.match(html,/\.txt,\.md,\.csv,\.json/);
  assert.match(html,/async function jarvisReadTextFile\(event\)/);
  assert.match(html,/JSON\.parse\(content\)/);
  assert.match(html,/file\.size>256\*1024/);
  assert.match(html,/content\.slice\(0,12000\)/);
  assert.match(html,/请检查输入框，确认后再发送给 AI/);
});

test("cloud diagnostics display measured API latency, check time and allow manual recheck",()=>{
  assert.ok(html.includes('id="cloudLatency"'));
  assert.ok(html.includes('id="cloudCheckedAt"'));
  assert.ok(html.includes('id="cloudStatusDetail" aria-live="polite"'));
  assert.ok(html.includes('const started=performance.now()'));
  assert.ok(html.includes('Math.round(performance.now()-started)'));
  assert.ok(html.includes('API 可访问'));
  assert.ok(html.includes('检测失败 · 请检查网络或服务'));
  assert.ok(html.includes('onclick="jarvisCheckHealth()"'));
  assert.ok(html.includes('等待首次对话验证'));
});

test("health check reports actual API reachability rather than static deployment claims",()=>{
  assert.match(html,/async function jarvisCheckHealth\(\)/);
  assert.match(html,/JARVIS_BASE\+"\/health"/);
  assert.match(html,/id="cloudStatus"/);
  assert.match(html,/id="aiStatus"/);
  assert.match(html,/id="computerStatus"/);
});


test("command center has a live clock and safe quick prompt actions",()=>{
  assert.match(html,/id="systemClock"/);
  assert.match(html,/function jarvisUpdateClock\(\)/);
  assert.match(html,/setInterval\(jarvisUpdateClock,1000\)/);
  assert.match(html,/id="quickCommands"/);
  assert.match(html,/function jarvisSetPrompt\(prompt\)/);
  assert.match(html,/快捷指令已准备好，请检查内容后发送/);
  assert.match(html,/event\.key\.toLowerCase\(\)==="k"/);
});

test("task center renders live totals and completion progress from workspace data",()=>{assert.match(html,/id="taskOverview"/);assert.match(html,/id="taskTotal"/);assert.match(html,/id="taskPending"/);assert.match(html,/id="taskActive"/);assert.match(html,/id="taskCompleted"/);assert.match(html,/id="taskProgressBar"/);assert.match(html,/function jarvisRenderTaskOverview\(tasks\)/);assert.match(html,/jarvisRenderTaskOverview\(tasks\.items\)/);assert.match(html,/Math\.round\(completed\/total\*100\)/);});

test("holographic reactor reflects thinking, listening, speaking and error states",()=>{
  assert.match(html,/id="neuralReactor" data-state="idle"/);
  assert.match(html,/function jarvisSetCoreState\(state,label\)/);
  for(const state of ["thinking","listening","speaking","error"]) assert.match(html,new RegExp('data-state="'+state+'"'));
  assert.match(html,/jarvisSetCoreState\("thinking","Thinking"\)/);
  assert.match(html,/jarvisSetCoreState\("speaking","Speaking"\)/);
});

test("voice input and speech output expose live status and graceful errors",()=>{
  assert.match(html,/id="voiceInputState"/);
  assert.match(html,/id="voiceOutputState"/);
  assert.match(html,/function jarvisSetVoiceState\(input,output\)/);
  assert.match(html,/r\.onerror=e=>/);
  assert.match(html,/utterance\.onstart=/);
  assert.match(html,/utterance\.onend=/);
  assert.match(html,/utterance\.onerror=/);
  assert.match(html,/jarvisSetVoiceState\("正在聆听","待命"\)/);
});

test("task center supports safe lifecycle transitions through the existing PATCH API",()=>{
  assert.match(html,/function jarvisRenderTasks\(tasks\)/);
  assert.match(html,/jarvisRenderTasks\(tasks\.items\)/);
  assert.match(html,/status:next/);
  assert.match(html,/next==="in_progress"\?"开始"/);
  assert.match(html,/next==="completed"\?"完成"/);
  assert.match(html,/:"重新打开"/);
  assert.match(html,/jarvisRequest\("\/tasks\/"\+task\.id,\{method:"PATCH",body:JSON\.stringify\(\{status:next\}\)\}\)/);
});

test("task list is ordered by status, priority and due date with localized labels",()=>{
  assert.match(html,/const priorityRank=\{urgent:0,high:1,normal:2,low:3\}/);
  assert.match(html,/const sortedTasks=\[\.\.\.filteredTasks\]\.sort/);
  assert.match(html,/return aDue-bDue/);
  assert.match(html,/urgent:"紧急"/);
  assert.match(html,/截止 /);
});


test("task center supports safe text search and status filtering",()=>{
  assert.ok(html.includes('id="taskSearch"'));
  assert.ok(html.includes('id="taskFilter"'));
  assert.ok(html.includes("function jarvisFilterTasks()"));
  assert.ok(html.includes("const filteredTasks=tasks.filter"));
  assert.ok(html.includes("task.status===filter"));
});

test("personal memory library supports search and dynamic category filtering",()=>{
  assert.ok(html.includes('id="memorySearch"'));
  assert.ok(html.includes('id="memoryCategoryFilter"'));
  assert.ok(html.includes("function jarvisFilterMemories()"));
  assert.ok(html.includes("new Set(jarvisMemoryItems.map"));
  assert.ok(html.includes("jarvisRenderMemories(memories.items)"));
  assert.ok(html.includes("label.textContent=(memory.category||\"general\")"));
});

test("personal memories can be saved with a user-defined category",()=>{
  assert.ok(html.includes('id="memoryCategoryInput"'));
  assert.ok(html.includes('const category=document.getElementById("memoryCategoryInput").value.trim()||"general"'));
  assert.ok(html.includes('JSON.stringify({content,category,importance,...(projectId?{project_id:projectId}:{})})'));
});

test("personal memories support importance levels from 1 to 5",()=>{
  assert.ok(html.includes('id="memoryImportance"'));
  assert.ok(html.includes('const importance=Number(document.getElementById("memoryImportance").value||3)'));
  assert.ok(html.includes('JSON.stringify({content,category,importance,...(projectId?{project_id:projectId}:{})})'));
  assert.ok(html.includes('["","低","较低","普通","重要","核心"]'));
});

test("personal memories can be edited inline with the authenticated PATCH endpoint",()=>{
  assert.ok(html.includes("function jarvisEditMemory(memory,row)"));
  assert.ok(html.includes('textContent="编辑"'));
  assert.ok(html.includes('method:"PATCH",body:JSON.stringify({content:nextContent,category:nextCategory,importance:Number(importance.value),project_id:project.value||null})'));
  assert.ok(html.includes('textContent="保存修改"'));
});

test("holographic reactor includes orbital HUD and reduced-motion support",()=>{
  assert.ok(html.includes('class="core-hud"'));
  assert.ok(html.includes('class="hud-orbit orbit-a"'));
  assert.ok(html.includes('@keyframes orbit-a'));
  assert.ok(html.includes('@keyframes particle-a'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
});

test("projects can be linked to personal memories and tasks",()=>{
  assert.ok(html.includes('id="memoryProject"'));
  assert.ok(html.includes('id="taskProject"'));
  assert.ok(html.includes("function jarvisRenderProjectSelectors()"));
  assert.ok(html.includes("jarvisProjectItems=Array.isArray(projects.items)?projects.items:[]"));
  assert.ok(html.includes('project_id:project.value||null'));
  assert.ok(html.includes('if(projectId)payload.project_id=projectId'));
  assert.ok(html.includes('项目：'));
});

test("existing tasks can change or clear their linked project",()=>{
  assert.ok(html.includes("function jarvisEditTaskProject(task,row)"));
  assert.ok(html.includes('textContent="关联项目"'));
  assert.ok(html.includes('method:"PATCH",body:JSON.stringify({project_id:select.value||null})'));
  assert.ok(html.includes('textContent="保存项目"'));
});

test("tasks support inline priority editing through the authenticated PATCH endpoint",()=>{
  assert.ok(html.includes("function jarvisEditTaskPriority(task,row)"));
  assert.ok(html.includes('textContent="优先级"'));
  assert.ok(html.includes('textContent="保存优先级"'));
  assert.ok(html.includes('JSON.stringify({priority:select.value})'));
  assert.ok(html.includes('["urgent","紧急"],["high","高"],["normal","普通"],["low","低"]'));
});

test("memory and task views can filter by project, including unassigned records",()=>{
  assert.ok(html.includes('id="memoryProjectFilter"'));
  assert.ok(html.includes('id="taskProjectFilter"'));
  assert.ok(html.includes('["memoryProjectFilter","筛选全部记忆"],["taskProjectFilter","筛选全部任务"]'));
  assert.ok(html.includes('unassigned.value="none"'));
  assert.ok(html.includes('projectFilter==="none"?!item.project_id:item.project_id===projectFilter'));
  assert.ok(html.includes('projectFilter==="none"?!task.project_id:task.project_id===projectFilter'));
});


test("memory duplicate review is advisory and never mutates stored records",()=>{
  assert.ok(html.includes('onclick="jarvisReviewDuplicateMemories()"'));
  assert.ok(html.includes("function jarvisReviewDuplicateMemories()"));
  assert.ok(html.includes('score>=0.72'));
  assert.ok(html.includes("不会自动合并或删除"));
  assert.ok(html.includes('id="memoryReviewList"'));
});

test("task priority suggestions explain urgency and require explicit application",()=>{
  assert.ok(html.includes('onclick="jarvisSuggestTaskPriorities()"'));
  assert.ok(html.includes("function jarvisSuggestTaskPriorities()"));
  assert.ok(html.includes("将在24小时内到期"));
  assert.ok(html.includes('textContent="应用建议"'));
  assert.ok(html.includes('JSON.stringify({priority:item.priority})'));
  assert.ok(html.includes('id="taskSuggestionList"'));
});


test("continuous voice mode is opt-in, stoppable, and waits for speech playback",()=>{
  assert.ok(html.includes('id="continuousVoiceButton"'));
  assert.ok(html.includes('onclick="jarvisToggleContinuousVoice()"'));
  assert.ok(html.includes("function jarvisStartContinuousVoice()"));
  assert.ok(html.includes("function jarvisStopContinuousVoice()"));
  assert.ok(html.includes('recognition.continuous=true'));
  assert.ok(html.includes('recognition.stop()'));
  assert.ok(html.includes("jarvisSpeechPending=true"));
  assert.ok(html.includes("if(jarvisContinuousVoice&&!jarvisSpeechPending)"));
});

test("daily plan center previews a selected date and requires explicit user action for follow-up",()=>{
  assert.ok(html.includes('id="dailyPlanDate"'));
  assert.ok(html.includes('onclick="jarvisDailyPlan()"'));
  assert.ok(html.includes('id="copyDailyPlanButton"'));
  assert.ok(html.includes('id="refineDailyPlanButton"'));
  assert.ok(html.includes("let jarvisCurrentDailyPlan=\"\""));
  assert.ok(html.includes("async function jarvisCopyDailyPlan()"));
  assert.ok(html.includes("function jarvisUseDailyPlanInChat()"));
  assert.ok(html.includes('body:JSON.stringify({date})'));
  assert.ok(html.includes("不会自动创建或修改任务"));
  assert.ok(html.includes("document.execCommand(\"copy\")"));
});

test("personal data backup exports only the authenticated user's workspace collections on explicit request",()=>{
  assert.ok(html.includes('id="exportBackupButton"'));
  assert.ok(html.includes('onclick="jarvisExportBackup()"'));
  assert.ok(html.includes("async function jarvisExportBackup()"));
  assert.ok(html.includes('jarvisRequest("/projects")'));
  assert.ok(html.includes('jarvisRequest("/memory")'));
  assert.ok(html.includes('jarvisRequest("/tasks")'));
  assert.ok(html.includes('format:"jarvis-personal-backup"'));
  assert.ok(html.includes('type:"application/json;charset=utf-8"'));
  assert.ok(html.includes('link.download="jarvis-backup-"+jarvisLocalDate()+".json"'));
  assert.ok(html.includes("请先登录，再导出个人数据"));
});

test("memory library supports client-side sorting by importance, category and content",()=>{
  assert.ok(html.includes('id="memorySort"'));
  assert.ok(html.includes('value="importance"'));
  assert.ok(html.includes('value="category"'));
  assert.ok(html.includes('value="content"'));
  assert.ok(html.includes('const filteredSorted=[...filtered].sort'));
  assert.ok(html.includes('filteredSorted.forEach(memory=>'));
  assert.ok(html.includes('Number(b.importance||3)-Number(a.importance||3)'));
});

test("memory library shows category counts and category chips only filter the current view",()=>{
  assert.ok(html.includes('id="memoryCategorySummary"'));
  assert.ok(html.includes('counts.set(key,(counts.get(key)||0)+1)'));
  assert.ok(html.includes('chip.textContent=name+" · "+count'));
  assert.ok(html.includes('chip.onclick=()=>{if(select){select.value=name;jarvisFilterMemories();}}'));
  assert.ok(html.includes('保存记忆后，这里会显示分类数量。'));
});

test("task overview reports completion, overdue rate and priority distribution from loaded account tasks",()=>{
  assert.ok(html.includes('id="taskOverdue"'));
  assert.ok(html.includes('id="taskPrioritySummary"'));
  assert.ok(html.includes('const overdue=items.filter(t=>jarvisIsTaskOverdue(t)).length'));
  assert.ok(html.includes('const open=items.filter(t=>t.status!=="completed"&&t.status!=="cancelled").length'));
  assert.ok(html.includes('未完成任务逾期率 "+overduePercent+"%"'));
  assert.ok(html.includes('const counts={urgent:0,high:0,normal:0,low:0}'));
  assert.ok(html.includes('const max=Math.max(1,...Object.values(counts))'));
  assert.ok(html.includes('当前账户本次加载的任务'));
  assert.ok(html.includes('grid-template-columns:repeat(5,minmax(0,1fr))'));
  assert.ok(html.includes('grid-template-columns:repeat(3,minmax(0,1fr))'));
});

test("task workspace can filter by priority together with existing status, project, date and text filters",()=>{
  assert.ok(html.includes('id="taskPriorityFilter"'));
  assert.ok(html.includes('aria-label="按优先级筛选任务"'));
  for(const value of ["urgent","high","normal","low"])assert.ok(html.includes('<option value="'+value+'">'));
  assert.ok(html.includes('const priorityFilter=document.getElementById("taskPriorityFilter")?.value||"all"'));
  assert.ok(html.includes('(priorityFilter==="all"||(task.priority||"normal")===priorityFilter)'));
  assert.ok(html.includes('onchange="jarvisFilterTasks()"'));
  assert.ok(html.includes('@media(max-width:760px){.task-tools{grid-template-columns:1fr 1fr}'));
});

test("task calendar groups overdue and next-seven-day due tasks and filters without mutating records",()=>{
  assert.ok(html.includes('id="taskCalendarDate"'));
  assert.ok(html.includes('id="taskCalendarDays"'));
  assert.ok(html.includes('function jarvisRenderTaskCalendar(tasks)'));
  assert.ok(html.includes('function jarvisSelectTaskCalendarDate(value)'));
  assert.ok(html.includes('function jarvisClearTaskDateFilter()'));
  assert.ok(html.includes('const overdue=active.filter(task=>jarvisIsTaskOverdue(task))'));
  assert.ok(html.includes('const nextSeven=active.filter(task=>task.due_at'));
  assert.ok(html.includes('jarvisTaskDateFilter==="overdue"'));
  assert.ok(html.includes('jarvisRenderTaskCalendar(tasks.items)'));
  assert.ok(html.includes('预计到期前 15 分钟提醒'));
  assert.ok(html.includes('不代表 Android 推送通知'));
  assert.ok(html.includes('站内提醒由后台定时任务检查'));
});

test("task overdue status compares the actual due timestamp rather than only the calendar day",()=>{assert.ok(html.includes("function jarvisIsTaskOverdue(task,now=Date.now())"));assert.ok(html.includes("return Number.isFinite(due)&&due<now&&task.status!==\"completed\"&&task.status!==\"cancelled\""));assert.ok(html.includes("const overdue=active.filter(task=>jarvisIsTaskOverdue(task))"));});

test("notification center filters read states, summarizes counts and locates linked tasks",()=>{
  assert.ok(html.includes('id="notificationSummary"'));
  assert.ok(html.includes('data-notification-filter="all"'));
  assert.ok(html.includes('data-notification-filter="unread"'));
  assert.ok(html.includes('data-notification-filter="read"'));
  assert.ok(html.includes('function jarvisSetNotificationFilter(filter)'));
  assert.ok(html.includes('function jarvisRenderNotifications()'));
  assert.ok(html.includes('jarvisNotificationItems=Array.isArray(result.items)?result.items:[]'));
  assert.ok(html.includes('const unread=items.filter(item=>!item.read_at).length,read=items.length-unread'));
  assert.ok(html.includes('jarvisRequest("/notifications/"+item.id,{method:"PATCH",body:JSON.stringify({read:true})})'));
  assert.ok(html.includes('定位关联任务'));
  assert.ok(html.includes('jarvisRenderTasks(jarvisTaskItems)'));
  assert.ok(html.includes('locate.onclick=()=>{jarvisTaskDateFilter="";jarvisRenderTaskCalendar(jarvisTaskItems)'));
  assert.ok(html.includes('jarvisNotificationItems=[];jarvisNotificationFilter="all"'));
  assert.ok(html.includes('标记已读只更新提醒状态，不会改变关联任务'));
  assert.ok(html.includes('jarvisRequest("/notifications?limit=100")'));
});


test("notification preferences UI supports enablement, lead time, IANA timezone and explicit save",()=>{
  assert.ok(html.includes('id="remindersEnabled"'));
  assert.ok(html.includes('id="reminderLeadMinutes"'));
  for(const value of ["5","15","30","60"])assert.ok(html.includes('value="'+value+'"'));
  assert.ok(html.includes('id="reminderTimezone"'));
  assert.ok(html.includes('function jarvisLoadNotificationPreferences()'));
  assert.ok(html.includes('function jarvisSaveNotificationPreferences()'));
  assert.ok(html.includes('jarvisRequest("/notification-preferences",{method:"PATCH"'));
  assert.ok(html.includes('当前为站内提醒，不是 Android 系统推送'));
  assert.ok(html.includes('timeZone:jarvisNotificationTimezone'));
});
test("worker exposes authenticated notification preference API and scheduler reads per-user settings",()=>{
  assert.ok(readFileSync(new URL("../src/worker.mjs",import.meta.url),"utf8").includes('url.pathname === "/notification-preferences"'));
  const notifications=readFileSync(new URL("../src/notifications.mjs",import.meta.url),"utf8");
  assert.ok(notifications.includes("export async function handleNotificationPreferences"));
  assert.ok(notifications.includes("reminder_lead_minutes"));
  assert.ok(notifications.includes("COALESCE(p.reminders_enabled,1)=1"));
  assert.ok(notifications.includes("validTimezone(payload.timezone)"));
  const migration=readFileSync(new URL("../migrations/0003_notification_preferences.sql",import.meta.url),"utf8");
  assert.ok(migration.includes("CREATE TABLE IF NOT EXISTS jarvis_notification_preferences"));
  assert.ok(migration.includes("CHECK (reminder_lead_minutes IN (5,15,30,60))"));
});

test("notification center supports safe keyword and timezone-aware date filtering without mutating records",()=>{
  assert.ok(html.includes('id="notificationSearch"'));
  assert.ok(html.includes('id="notificationDateFilter"'));
  assert.ok(html.includes('function jarvisNotificationLocalDate(value)'));
  assert.ok(html.includes('timeZone:jarvisNotificationTimezone,year:"numeric",month:"2-digit",day:"2-digit"'));
  assert.ok(html.includes('[item.title,item.message].some(value=>String(value||"").toLocaleLowerCase().includes(search))'));
  assert.ok(html.includes('jarvisNotificationLocalDate(item.scheduled_for||item.created_at)===selectedDate'));
  assert.ok(html.includes('return stateMatch&&textMatch&&dateMatch'));
  assert.ok(html.includes('没有符合当前筛选条件的提醒。'));
  assert.ok(html.includes('筛选只影响显示，不会删除或修改提醒'));
});

test("notification center offers a bulk mark-as-read action scoped to the signed-in user",()=>{
  assert.ok(html.includes('onclick="jarvisMarkAllNotificationsRead()"'));
  assert.ok(html.includes('function jarvisMarkAllNotificationsRead()'));
  assert.ok(html.includes('jarvisRequest("/notifications",{method:"PATCH",body:JSON.stringify({read:true})})'));
});

test("diagnostics report browser capability separately from permission and actual connectivity",()=>{
  assert.ok(html.includes('id="speechRecognitionCapability"'));
  assert.ok(html.includes('id="speechSynthesisCapability"'));
  assert.ok(html.includes('id="offlineCapability"'));
  assert.ok(html.includes('id="browserNetworkStatus"'));
  assert.ok(html.includes("function jarvisRefreshBrowserCapabilities()"));
  assert.ok(html.includes('"SpeechRecognition" in window||"webkitSpeechRecognition" in window'));
  assert.ok(html.includes('浏览器支持（权限待用户授予）'));
  assert.ok(html.includes('Service Worker 可用（缓存状态另行验证）'));
  assert.ok(html.includes('window.addEventListener("online",jarvisRefreshBrowserCapabilities)'));
  assert.ok(html.includes('window.addEventListener("offline",jarvisRefreshBrowserCapabilities)'));
  assert.ok(html.includes('jarvisRefreshBrowserCapabilities();'));
});

test("diagnostics show secure context, registered offline worker and local storage estimate",()=>{
  assert.ok(html.includes('id="secureContextStatus"'));
  assert.ok(html.includes('id="serviceWorkerStatus"'));
  assert.ok(html.includes('id="browserStorageStatus"'));
  assert.ok(html.includes('window.isSecureContext?"安全上下文可用":"非安全上下文'));
  assert.ok(html.includes('navigator.storage?.estimate'));
  assert.ok(html.includes('navigator.serviceWorker.getRegistration()'));
  assert.ok(html.includes('已注册并激活'));
  assert.ok(html.includes('尚未注册'));
  assert.ok(html.includes('浏览器未提供用量'));
});

test("system diagnostics show live page uptime, visibility and reduced-motion preference",()=>{
  assert.ok(html.includes('id="pageUptime"'));
  assert.ok(html.includes('id="pageVisibilityStatus"'));
  assert.ok(html.includes('id="reducedMotionStatus"'));
  assert.ok(html.includes('const jarvisPageStartedAt=performance.now()'));
  assert.ok(html.includes('function jarvisFormatDuration(milliseconds)'));
  assert.ok(html.includes('function jarvisUpdateRuntimeStatus()'));
  assert.ok(html.includes('document.visibilityState==="visible"'));
  assert.ok(html.includes('window.matchMedia("(prefers-reduced-motion: reduce)")'));
  assert.ok(html.includes('document.addEventListener("visibilitychange",jarvisUpdateRuntimeStatus)'));
  assert.ok(html.includes('jarvisUpdateRuntimeStatus();'));
});

test("device capability hints are local-only, optional and update with motion preference changes",()=>{
  assert.ok(html.includes('id="processorHintStatus"'));
  assert.ok(html.includes('id="deviceMemoryHintStatus"'));
  assert.ok(html.includes('const jarvisReducedMotionQuery=window.matchMedia("(prefers-reduced-motion: reduce)")'));
  assert.ok(html.includes('Number.isFinite(navigator.hardwareConcurrency)'));
  assert.ok(html.includes('Number.isFinite(navigator.deviceMemory)'));
  assert.ok(html.includes('浏览器未提供'));
  assert.ok(html.includes('约 "+navigator.deviceMemory+" GB（浏览器估算）'));
  assert.ok(html.includes('jarvisReducedMotionQuery.addEventListener("change",jarvisUpdateRuntimeStatus)'));
  assert.ok(html.includes('jarvisReducedMotionQuery.addListener(jarvisUpdateRuntimeStatus)'));
});

test("neural core diagnostics expose current state and elapsed time in that state",()=>{
  assert.ok(html.includes('id="neuralCoreStatus"'));
  assert.ok(html.includes('id="neuralCoreDuration"'));
  assert.ok(html.includes('let jarvisCoreStateStartedAt=performance.now()'));
  assert.ok(html.includes('let jarvisCoreStateName="idle"'));
  assert.ok(html.includes('if(state!==jarvisCoreStateName)'));
  assert.ok(html.includes('jarvisText("neuralCoreStatus",label)'));
  assert.ok(html.includes('jarvisFormatDuration(performance.now()-jarvisCoreStateStartedAt).slice(3)'));
});

test("single and continuous voice input expose interim transcription without auto-sending partial speech",()=>{
  assert.ok(html.includes("r.interimResults=true"));
  assert.ok(html.includes("recognition.interimResults=true"));
  assert.ok(html.includes('if(!result.isFinal){jarvisSetVoiceState("实时识别："+transcript.slice(0,90),null);return;}'));
  assert.ok(html.includes('if(!result.isFinal){jarvisSetVoiceState("实时识别："+transcript.slice(0,90),"待命");return;}'));
  assert.ok(html.includes('jarvisContinuousPending=true'));
  assert.ok(html.includes('语音识别完成，请检查文字后发送。'));
});


test("single voice recognition has a bounded timeout and clear no-match recovery",()=>{
  assert.ok(html.includes("const recognitionTimeout=setTimeout"));
  assert.ok(html.includes("},15000)"));
  assert.ok(html.includes("r.onstart="));
  assert.ok(html.includes("r.onnomatch="));
  assert.ok(html.includes("clearTimeout(recognitionTimeout)"));
  assert.ok(html.includes("15秒超时"));
});

test("continuous voice retries use capped exponential backoff and reset after a final transcript",()=>{
  assert.ok(html.includes("let jarvisVoiceRetryAttempts=0"));
  assert.ok(html.includes("Math.min(650*Math.pow(2,jarvisVoiceRetryAttempts),10000)"));
  assert.ok(html.includes("jarvisVoiceRetryAttempts=Math.min(jarvisVoiceRetryAttempts+1,4)"));
  assert.ok(html.includes("jarvisContinuousPending=true;jarvisVoiceRetryAttempts=0"));
  assert.ok(html.includes("jarvisVoiceRetryAttempts=0;clearTimeout(jarvisVoiceRestartTimer)"));
});


test("voice interaction status is announced accessibly and exposes HUD state attributes",()=>{
  assert.ok(html.includes('id="voiceInputState" aria-live="polite" aria-atomic="true"'));
  assert.ok(html.includes('id="voiceOutputState" aria-live="polite" aria-atomic="true"'));
  assert.ok(html.includes('inputNode.dataset.voiceState='));
  assert.ok(html.includes('outputNode.dataset.voiceState='));
  assert.ok(html.includes('/失败|超时|不支持|无法|未听清/'));
  assert.ok(html.includes('/聆听|识别：/'));
});

test("continuous voice announces recovery errors and resets retry backoff after the browser starts recognition",()=>{
  assert.ok(html.includes("recognition.onstart=()=>{jarvisVoiceRetryAttempts=0"));
  assert.ok(html.includes("连续语音遇到问题，将自动尝试恢复"));
  assert.ok(html.includes('语音识别异常：'));
  assert.ok(html.includes("麦克风权限未允许，连续语音已停止。"));
});


test("voice HUD states have distinct visual feedback and respect reduced motion",()=>{
  assert.ok(html.includes('#voiceInputState[data-voice-state="listening"]'));
  assert.ok(html.includes('#voiceInputState[data-voice-state="processing"]'));
  assert.ok(html.includes('#voiceInputState[data-voice-state="error"]'));
  assert.ok(html.includes('#voiceOutputState[data-voice-state="speaking"]'));
  assert.ok(html.includes('@keyframes voice-glow'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce){#voiceInputState,#voiceOutputState{animation:none!important}}'));
  assert.ok(html.includes('/失败|超时|不支持|无法|未听清/'));
});


test("voice interaction drives the neural core HUD with prioritized states",()=>{
  assert.ok(html.includes('outputNode.dataset.voiceState=/失败/.test(output)?"error":/正在播报|准备播报/.test(output)?"speaking":/等待贾维斯回复/.test(output)?"processing":"idle"'));
  assert.ok(html.includes('inputState==="error"||outputState==="error"?"error"'));
  assert.ok(html.includes('inputState==="listening"?"listening"'));
  assert.ok(html.includes('outputState==="speaking"?"speaking"'));
  assert.ok(html.includes('inputState==="processing"||outputState==="processing"?"processing":"idle"'));
  assert.ok(html.includes('jarvisSetCoreState(coreState,labels[coreState])'));
});


test("holographic command HUD exposes live input, AI core, and output nodes",()=>{
  assert.ok(html.includes('id="hudVoiceInput" data-state="idle"'));
  assert.ok(html.includes('id="hudAiCore" data-state="idle"'));
  assert.ok(html.includes('id="hudVoiceOutput" data-state="idle"'));
  assert.ok(html.includes('function jarvisUpdateHudNodes()'));
  assert.ok(html.includes('set("hudVoiceInput"'));
  assert.ok(html.includes('set("hudVoiceOutput"'));
  assert.ok(html.includes('set("hudAiCore"'));
  assert.ok(html.includes('.core-node[data-state="active"]'));
  assert.ok(html.includes('.core-node[data-state="error"]'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce){.core-node:before{animation:none!important}}'));
});


test("neural core energy ring follows live processing states and respects reduced motion",()=>{
  assert.ok(html.includes('class="reactor-energy" aria-hidden="true"'));
  assert.ok(html.includes('.reactor[data-state="processing"] .reactor-energy'));
  assert.ok(html.includes('.reactor[data-state="listening"] .reactor-energy'));
  assert.ok(html.includes('.reactor[data-state="speaking"] .reactor-energy'));
  assert.ok(html.includes('.reactor[data-state="error"] .reactor-energy'));
  assert.ok(html.includes('@keyframes energy-spin'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce){.reactor-energy{animation:none!important}}'));
});

test("core activity trace records only state transitions and safely renders a bounded recent history",()=>{
  assert.ok(html.includes('id="coreActivityTrace" aria-label="最近核心状态轨迹" aria-live="polite"'));
  assert.ok(html.includes('const jarvisCoreActivity=[]'));
  assert.ok(html.includes('function jarvisRecordCoreActivity(state,label)'));
  assert.ok(html.includes('if(state!==jarvisCoreStateName){jarvisCoreStateName=state;jarvisCoreStateStartedAt=performance.now();jarvisRecordCoreActivity(state,label);}'));
  assert.ok(html.includes('if(jarvisCoreActivity.length>8)jarvisCoreActivity.shift()'));
  assert.ok(html.includes('jarvisCoreActivity.slice(-4).forEach'));
  assert.ok(html.includes('entry.textContent=item.time+" · "+item.label'));
  assert.ok(html.includes('host.replaceChildren()'));
});


test("immersive holographic HUD can be toggled accessibly and exited with Escape",()=>{
  assert.ok(html.includes('id="corePanel"'));
  assert.ok(html.includes('id="hudImmersiveToggle" type="button" aria-pressed="false" aria-controls="corePanel"'));
  assert.ok(html.includes('onclick="jarvisToggleImmersiveHud()"'));
  assert.ok(html.includes('function jarvisToggleImmersiveHud(force)'));
  assert.ok(html.includes('panel.classList.add("hud-immersive")'));
  assert.ok(html.includes('panel.classList.remove("hud-immersive")'));
  assert.ok(html.includes('document.body.classList.add("hud-immersive-open")'));
  assert.ok(html.includes('document.body.classList.remove("hud-immersive-open")'));
  assert.ok(html.includes('button.setAttribute("aria-pressed","true")'));
  assert.ok(html.includes('button.setAttribute("aria-pressed","false")'));
  assert.ok(html.includes('if(event.key!=="Escape")return;const help=document.getElementById("hudShortcutHelp")'));
  assert.ok(html.includes('jarvisToggleImmersiveHud(false)'));
  assert.ok(html.includes('jarvisImmersivePreviousFocus.focus()'));
  assert.ok(html.includes('.core-panel.hud-immersive{position:fixed;inset:0;z-index:1000'));
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce){.core-panel.hud-immersive:after{animation:none!important}}'));
});


test("HUD activity trace visibility has an accessible live toggle",()=>{
  assert.ok(html.includes('id="hudTraceToggle" type="button" aria-pressed="true" aria-controls="coreActivityTrace"'));
  assert.ok(html.includes('onclick="jarvisToggleCoreTrace()"'));
  assert.ok(html.includes('function jarvisToggleCoreTrace(force)'));
  assert.ok(html.includes('panel.classList.toggle("core-trace-hidden",!visible)'));
  assert.ok(html.includes('button.setAttribute("aria-pressed",String(visible))'));
  assert.ok(html.includes('button.textContent=visible?"轨迹显示 · 开":"轨迹显示 · 关"'));
  assert.ok(html.includes('.core-panel.core-trace-hidden .core-trace{visibility:hidden}'));
  assert.ok(html.includes('.hud-immersive-controls{'));
  assert.ok(html.includes('aria-controls="corePanel"'));
});


test("F shortcut toggles immersive HUD only outside editable controls and ignores modified or repeated keys",()=>{
  assert.ok(html.includes('target instanceof HTMLElement&&(target.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))'));
  assert.ok(html.includes('!typing&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.repeat&&event.key.toLowerCase()==="f"'));
  assert.ok(html.includes('event.preventDefault();\n    jarvisToggleImmersiveHud();'));
  assert.ok(html.includes('event.key.toLowerCase()==="k"'));
});


test("HUD shortcut help panel is accessible, toggleable and documents supported keyboard controls",()=>{
  assert.ok(html.includes('id="hudShortcutHelpToggle" type="button" aria-expanded="false" aria-controls="hudShortcutHelp"'));
  assert.ok(html.includes('id="hudShortcutHelp" class="hud-shortcut-help" hidden role="region" aria-label="HUD 键盘快捷键"'));
  assert.ok(html.includes('function jarvisToggleShortcutHelp(force)'));
  assert.ok(html.includes('panel.hidden=!show'));
  assert.ok(html.includes('button.setAttribute("aria-expanded",String(show))'));
  assert.ok(html.includes('<kbd>F</kbd> 切换沉浸模式'));
  assert.ok(html.includes('<kbd>Esc</kbd> 退出沉浸模式'));
  assert.ok(html.includes('<kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd> 聚焦聊天输入框'));
  assert.ok(html.includes('onclick="jarvisToggleShortcutHelp(false)"'));
  assert.ok(html.includes('.hud-shortcut-help[hidden]{display:none}'));
});


test("Escape closes the shortcut help first and preserves immersive HUD exit as the next Escape action",()=>{
  assert.ok(html.includes('if(event.key!=="Escape")return;const help=document.getElementById("hudShortcutHelp")'));
  assert.ok(html.includes('if(help&&!help.hidden){event.preventDefault();jarvisToggleShortcutHelp(false);document.getElementById("hudShortcutHelpToggle")?.focus();return;}'));
  assert.ok(html.includes('if(document.getElementById("corePanel")?.classList.contains("hud-immersive")){event.preventDefault();jarvisToggleImmersiveHud(false);}'));
});


test("HUD shortcut help dismisses on outside pointer interaction while clicks inside or on its toggle are excluded",()=>{
  assert.ok(html.includes('document.addEventListener("pointerdown",event=>{'));
  assert.ok(html.includes('if(!panel||panel.hidden||!(event.target instanceof Node))return;'));
  assert.ok(html.includes('if(panel.contains(event.target)||button?.contains(event.target))return;'));
  assert.ok(html.includes('jarvisToggleShortcutHelp(false);'));
});


test("Question-mark shortcut toggles HUD help outside editable controls without modifier conflicts",()=>{
  assert.ok(html.includes('function jarvisIsTypingTarget(target)'));
  assert.ok(html.includes('!typing&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&!event.repeat&&event.key==="?"'));
  assert.ok(html.includes('event.preventDefault();\n    jarvisToggleShortcutHelp();\n    return;'));
  assert.ok(html.includes('<kbd>?</kbd> 打开/关闭快捷键说明'));
});


test("HUD shortcut help remains usable on short mobile viewports and has visible keyboard focus",()=>{
  assert.ok(html.includes('max-height:min(70vh,420px);max-height:min(70dvh,420px);overflow-y:auto;overscroll-behavior:contain'));
  assert.ok(html.includes('.hud-shortcut-help button:focus-visible,.hud-layer-toggle:focus-visible,.hud-immersive-toggle:focus-visible{outline:2px solid #8deaff'));
  assert.ok(html.includes('.hud-shortcut-help button{min-height:38px}'));
});


test("JARVIS neural core state label announces state changes to assistive technology",()=>{
  assert.ok(html.includes('id="coreStateLabel" role="status" aria-live="polite" aria-atomic="true"'));
  assert.ok(html.includes('jarvisText("coreStateLabel","JARVIS NEURAL CORE · "+label.toUpperCase())'));
  assert.ok(html.includes('core.setAttribute("aria-label","JARVIS 核心："+label)'));
});
