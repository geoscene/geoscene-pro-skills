#!/usr/bin/env node
/**
 * 把样式卡片缩略图压成 WebP data URI，写成纯文本的 assets/vendor/thumbs.js。
 *
 * 为什么要有这一步：技能平台只接受文本文件，png/jpg 一律拒收（「禁止上传二进制文件」），
 * 但工作台的样式面板需要 41 张示意图。于是原图不进包，只在构建期压成 data URI 存进 JS。
 *
 * 用法（仅改缩略图时才需要）：
 *   1. 把 500×150 的原图放回 assets/vendor/_thumbs-src/（根目录放点要素，polygon/、polyline/ 放面、线）
 *   2. node scripts/thumbs-build.mjs
 *   3. 生成的 assets/vendor/thumbs.js 提交进包，_thumbs-src/ 不必保留
 *
 * 依赖：本机 Chrome（用 canvas 做重采样与 WebP 编码，Node 侧不需要额外依赖）。
 */
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2] ? path.resolve(process.argv[2]) : path.join(HERE, "..", "assets", "vendor", "_thumbs-src");
const OUT = path.join(HERE, "..", "assets", "vendor", "thumbs.js");
const W = 360, H = 108, Q = 0.82; // 卡片展示宽 160~200px，2 倍图足够；64% 缩放
const PORT = 9381;

const CANDIDATES = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
];
const BROWSER = CANDIDATES.find((p) => fs.existsSync(p));
if (!BROWSER) {
  console.error("找不到 Chrome / Edge，无法编码缩略图");
  process.exit(1);
}
if (!fs.existsSync(SRC)) {
  console.error("找不到原图目录：" + SRC);
  process.exit(1);
}

function listFiles(dir, prefix = "", acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) listFiles(p, prefix + e.name + "/", acc);
    else if (/\.(png|jpe?g)$/i.test(e.name)) acc.push({ key: prefix + e.name, file: p });
  }
  return acc;
}

const items = listFiles(SRC);
const payload = items.map((it) => {
  const ext = path.extname(it.file).toLowerCase();
  const mime = ext === ".png" ? "image/png" : "image/jpeg";
  return { key: it.key, src: "data:" + mime + ";base64," + fs.readFileSync(it.file).toString("base64") };
});
console.log("待转换：" + payload.length + " 张");

const userDir = path.join(os.tmpdir(), "sm-thumbs-chrome-" + Date.now());
const chrome = spawn(BROWSER, [
  "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
  "--user-data-dir=" + userDir, "--remote-debugging-port=" + PORT, "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function grabWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(300);
  }
  throw new Error("浏览器调试端口未就绪");
}

const ws = new WebSocket(await grabWsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
  }
};
function send(method, params = {}) {
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

await send("Page.enable");
await send("Runtime.enable");

const expr = `(async () => {
  const items = ${JSON.stringify(payload)};
  const W = ${W}, H = ${H}, Q = ${Q};
  const out = [];
  for (const it of items) {
    const img = new Image();
    img.src = it.src;
    await new Promise((ok, no) => { img.onload = ok; img.onerror = no; });
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, W, H);
    let uri = c.toDataURL("image/webp", Q);
    if (!/^data:image\\/webp/.test(uri)) uri = c.toDataURL("image/png");
    out.push({ key: it.key, uri });
  }
  return JSON.stringify(out);
})()`;

const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, timeout: 120000 });
if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));

const map = {};
let total = 0;
for (const { key, uri } of JSON.parse(r.result.value)) { map[key] = uri; total += uri.length; }

const js = "/* 样式卡片缩略图（WebP data URI，由 scripts/thumbs-build.mjs 生成）。\n"
  + "   原图 500×150 → " + W + "×" + H + "；技能平台只收文本文件，所以以 data URI 形式内联，包内不放图片。 */\n"
  + "window.__SM_THUMBS__ = " + JSON.stringify(map) + ";\n";
fs.writeFileSync(OUT, js);
console.log("写出：" + OUT);
console.log("条目 " + Object.keys(map).length + "，data URI " + (total / 1024).toFixed(0) + " KB，文件 " + (fs.statSync(OUT).size / 1024).toFixed(0) + " KB");

ws.close();
chrome.kill();
try { fs.rmSync(userDir, { recursive: true, force: true }); } catch {}
process.exit(0);
