import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("PWA manifest is valid and supports standalone installation",async()=>{
  const manifest=JSON.parse(await readFile(new URL("../manifest.webmanifest",import.meta.url),"utf8"));
  assert.equal(manifest.display,"standalone");
  assert.equal(manifest.start_url,"./");
  assert.ok(manifest.icons.some(icon=>icon.src==="./assets/jarvis-icon.svg"));
});

test("frontend registers the service worker and references the manifest",async()=>{
  const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(html,/navigator\.serviceWorker\.register\("\.\/service-worker\.js"\)/);
});

test("service worker caches only the app shell and skips cross-origin API requests",async()=>{
  const worker=await readFile(new URL("../service-worker.js",import.meta.url),"utf8");
  assert.match(worker,/caches\.open\(CACHE_NAME\)/);
  assert.match(worker,/request\.method !== "GET"/);
  assert.match(worker,/url\.origin !== self\.location\.origin/);
  assert.match(worker,/caches\.match\("\.\/index\.html"\)/);
});

test("PWA exposes an install button for supported browsers",async()=>{
  const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
  assert.match(html,/id="installAppButton"/);
  assert.match(html,/beforeinstallprompt/);
  assert.match(html,/function jarvisInstallApp\(\)/);
});
