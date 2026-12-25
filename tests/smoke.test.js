import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script(?:\\s[^>]*)?>([\\s\\S]*?)<\\/script>/gi)].map((m) => m[1]);

test("index.html contains an inline script", () => {
  assert.ok(scripts.length > 0, "No inline script found");
});

test("all inline JavaScript parses", () => {
  for (const script of scripts) new vm.Script(script);
});

test("chat interface has a send handler and API endpoint", () => {
  assert.match(html, /async function send\\s*\\(/);
  assert.match(html, /https:\\/\\/jarvis-ai-backend\\.maoningzhiu\\.workers\\.dev\\/chat/);
  assert.match(html, /messages:\\s*jarvisMessages\\.slice\\(-12\\)/);
});

test("keyboard and voice input handlers are present", () => {
  assert.match(html, /e\\.key===['"]Enter['"]/);
  assert.match(html, /SpeechRecognition/);
  assert.match(html, /r\\.onerror/);
});
