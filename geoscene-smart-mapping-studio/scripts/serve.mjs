#!/usr/bin/env node
/**
 * 本地静态服务：让「GeoScene JS API 版」页面能在 WorkBuddy 预览面板里正常跑。
 *
 * ── 为什么需要它（实测结论，2026-11）──────────────────────────
 * WorkBuddy 右侧面板默认把 HTML 交给 127.0.0.1:2906/static-html/<hash>/<file> 托管，
 * 并在响应头里注入严格 CSP：
 *     default-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data:;
 *     script-src  ... https: ...;
 *     connect-src 'self' http://127.0.0.1:* https://*.map.qq.com …（白名单无 geoscene/tianditu）
 * 后果：
 *   ① style-src 未声明 → 回落 default-src（不含 https:）→ js.geoscene.cn 的 main.css 被拦
 *   ② connect-src 无 geoscene.cn / geosceneonline.cn → 控件 t9n/*.json、
 *      门户底图条目与天地图瓦片全部 "Refused to connect"，SDK 起不来 → 白屏/报错
 * 同一份文件用 file:// 打开则完全正常 —— 说明是托管方式的 CSP，不是页面 bug。
 *
 * 本脚本用 127.0.0.1 上的独立服务下发页面，**不设置 Content-Security-Policy**，
 * 于是 present_files 直接打开 http://127.0.0.1:<port>/<file> 时，
 * GeoScene SDK、智能制图模板、图例、PDF 导出全部可用。
 *
 * ── 用法 ──────────────────────────────────────────────────
 *   node scripts/serve.mjs <html文件…或目录> [--port 8777] [--all]
 *   node scripts/serve.mjs ./地图.html            # 只放行该文件 + vendor/、assets/，打印文件 URL
 *   node scripts/serve.mjs 地图1.html 地图2.html  # 多入口：多份备选同时在线（须同目录），每个入口各打印一行 URL
 *   node scripts/serve.mjs ./地图.html --port 8800
 *   node scripts/serve.mjs ./地图.html --all      # 整目录都放行（会暴露同目录其他文件，慎用）
 *
 *   **默认是白名单**：只发入口文件与 vendor/、assets/ 子目录，其余一律 403。
 *   早前版本把输出文件所在目录整个 serve 出去（挡了 ../ 但同目录的 .env、客户数据都可读），
 *   而 SKILL.md 教的输出位置就是工作区根目录 —— 等于把整个工作区敞开在 127.0.0.1 上。
 *
 *   然后把打印出的 URL 交给 present_files 打开（会进内置浏览器面板）。
 *
 * ── 注意 ──────────────────────────────────────────────────
 *   · 进程退出后页面即失效；会话级临时预览用，长期看请用 Chrome 直接开本地文件
 *   · 端口被占用会自动往后找可用端口，以打印出的 URL 为准
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

// 位置参数：要服务的 html 文件（可多个，须同目录）或目录
const positionals = process.argv.slice(2).filter((a) => !a.startsWith("--") && !/^\d+$/.test(a));

let rootDir = process.cwd();
let entryFiles = [];

if (positionals.length) {
  const resolved = positionals.map((a) => path.resolve(a));
  const dirs = resolved.filter((p) => fs.statSync(p).isDirectory());
  // 目录模式只能单独用；多入口必须是同目录下的多个 html 文件（rootDir 唯一才能把白名单对准）
  if (dirs.length && resolved.length > 1) {
    console.error("目录只能单独作为位置参数；多入口请传同目录下的多个 html 文件");
    process.exit(1);
  }
  if (dirs.length) {
    rootDir = dirs[0];
    if (fs.existsSync(path.join(rootDir, "index.html"))) entryFiles = ["index.html"];
  } else {
    for (const p of resolved) {
      if (!fs.existsSync(p)) {
        console.error("路径不存在：" + p);
        process.exit(1);
      }
      const dir = path.dirname(p);
      if (rootDir !== process.cwd() && rootDir !== dir) {
        console.error("多入口文件必须在同一目录：「" + path.basename(p) + "」在 " + dir + "，之前的入口在 " + rootDir);
        process.exit(1);
      }
      rootDir = dir;
      entryFiles.push(path.basename(p));
    }
  }
} else if (fs.existsSync(path.join(rootDir, "index.html"))) {
  entryFiles = ["index.html"];
}

const basePort = Number(arg("port", 8777));
// 默认只放行入口文件 + vendor/ + assets/；--all 才整目录（会暴露同目录全部文件，慎用）
const serveAll = !!arg("all", false);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".geojson": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".pdf": "application/pdf",
};

// 启动时解析一次根目录的真实路径：之后每个请求都拿它当「是否越界」的基准。
// 不能用 path.resolve(rootDir) —— 那只是字符串规范化，跟不过符号链接。
const REAL_ROOT = fs.realpathSync(rootDir);

/**
 * 请求路径 → rootDir 内的相对 posix 路径；越界返回 null。
 *
 * 必须先归一化再比对白名单。旧实现拿原始 target 去 match /^(vendor|assets)\//，
 * 于是 "vendor/../secret.txt" 因为「以 vendor/ 开头」被判成白名单内，
 * path.join 之后落到根目录的 secret.txt —— 白名单形同虚设（2026-12 安全审查检出）。
 * 另外 Windows 上 \ 也是分隔符，不统一成 / 就能绕过「含 ..」的字面判断。
 */
function safeRel(rawPath) {
  const unified = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (unified.includes("\0")) return null;
  const norm = path.posix.normalize(unified);
  if (norm === "." || norm === "") return entryFiles[0] || "index.html";
  if (norm === ".." || norm.startsWith("../") || path.posix.isAbsolute(norm)) return null;
  return norm;
}

/** 相对路径 → 磁盘真实路径；越出 REAL_ROOT 或不存在返回 null（realpath 会展开符号链接） */
function safeFile(rel) {
  let real;
  try {
    real = fs.realpathSync(path.join(rootDir, rel));
  } catch {
    return null;
  }
  const back = path.relative(REAL_ROOT, real);
  if (back.startsWith("..") || path.isAbsolute(back)) return null;
  return real;
}

const server = http.createServer((req, res) => {
  const deny = (code, msg) => {
    res.writeHead(code, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(msg);
  };

  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  } catch {
    return deny(400, "400");
  }

  // ① 先归一化：.. 在这一步被消掉，剩下的越界形态直接拒；白名单比对的是归一化结果。
  const rel = safeRel(urlPath);
  if (!rel) return deny(403, "403 非法路径");

  // ② 白名单：默认只放行「入口文件（可多个）」和页面自己要用的 vendor/ 、assets/ 子目录。
  // 早期版本直接把「输出文件所在目录」整个 serve 出去 —— 挡了 ../ 但同目录的
  // .env / 客户数据 / 其他项目文件全都能被 http://127.0.0.1:<port>/xxx 取到。
  // 需要整目录时显式加 --all。
  const allowed =
    serveAll ||
    entryFiles.includes(rel) ||
    /^(vendor|assets)\//.test(rel);
  if (!allowed) {
    return deny(403, "403 只提供入口文件与 vendor/、assets/（需要整目录请加 --all）");
  }

  // ③ 落盘路径必须是 REAL_ROOT 的真实子路径：realpath 展开符号链接后再比一次，
  //    防止根目录里放一个指向外部的链接被当作合法资源读出去。
  let file = safeFile(rel);
  if (!file) return deny(404, "404 " + urlPath);

  let st;
  try {
    st = fs.statSync(file);
  } catch {
    return deny(404, "404 " + urlPath);
  }
  if (st.isDirectory()) {
    file = safeFile(path.posix.join(rel, "index.html"));
    if (!file) return deny(404, "404 " + urlPath);
    try {
      if (!fs.statSync(file).isFile()) return deny(404, "404 " + urlPath);
    } catch {
      return deny(404, "404 " + urlPath);
    }
  } else if (!st.isFile()) {
    return deny(403, "403 不是普通文件");
  }

  // 关键：不发 Content-Security-Policy
  res.writeHead(200, {
    "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
    "Cache-Control": "no-store",
  });
  fs.createReadStream(file).pipe(res);
});

let port = basePort;
function listen(p, attempt = 0) {
  server.once("error", (e) => {
    if (e.code === "EADDRINUSE" && attempt < 20) {
      listen(p + 1, attempt + 1);
    } else {
      console.error("无法监听端口：" + e.message);
      process.exit(1);
    }
  });
  server.listen(p, "127.0.0.1", () => {
    const base = "http://127.0.0.1:" + p + "/";
    console.log("serving " + rootDir);
    console.log("CSP: 未设置（GeoScene SDK 可用）");
    if (entryFiles.length) {
      for (const f of entryFiles) {
        console.log("打开：" + base + encodeURIComponent(f).replace(/%2F/g, "/"));
      }
    } else {
      console.log("打开：" + base);
    }
  });
}
listen(port);
