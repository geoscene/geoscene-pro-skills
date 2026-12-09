#!/usr/bin/env node
/**
 * 生成地图页面。
 *
 * 用法：
 *   node build.mjs --data <文件> [--name 显示名] [--fields a,b] [--style color] [--studio] [--out <路径>]
 *
 *   --data    数据文件（.zip/.shp 压缩包 / .geojson / .csv / .kml / .kmz / .xlsx 导出前的 csv）
 *   --name    图层显示名，默认取文件名
 *   --fields  预选字段，逗号分隔（如 pop2020,pop2010）
 *   --style   预设样式 key（15 种，与 references/styles.md 的 --style 表一致）：
 *             simple|size|color|colorsize|type|typesize|density|heatmap|ratio|relationship|
 *             relationshipSize|predominance|predominanceSize|pieChart|pieChartSize
 *   --coerce  「数字存成了文本」的字段强转为数值，逗号分隔（如 pop2020,total）。inspect.mjs 会给出提示
 *   --legend-unit 图例数值缩写：wan（7,336 万）| yi（2.19 亿）。人口/产值这类大数图例用
 *   --symbol-color <#RRGGBB>   符号主色（仅单色样式有效；颜色由色带编码时会忽略并提示）
 *   --symbol-size  <12 | 6-20> 点大小：单值＝固定大小；范围＝大小变量重新取上下限
 *   --line-width   <2>         线宽（线要素的 width / 面要素的描边宽）
 *   --opacity      <0~1>       透明度，同时作用于符号与色带
 *   --ramp         <yellow-red | "#FFEE82,#FFB028,#EB501E,#A81212">
 *                              色带，支持命名色带或 2 个以上 #RRGGBB；黄→红＝低值黄、高值红
 *   --label        <字段名>    图上标注该字段；可配 --label-size / --label-color / --label-where
 *   --basemap      <vector|imagery|terrain[4490]>  预置底图（默认矢量墨卡托）
 *   --heat-max     <50>        热点图的密度上限 maxDensity。不填时页面先用估算值保证首帧不出空图层，
 *              图层统计就绪后自动按 SDK 统计重算替换（实测 10.6 万点 + 权重字段 → 45.4）。
 *              填了就以填的为准：值越小越快饱和成纯色，越大越淡。
 *              背景：createRenderer 在启动阶段（统计未就绪）返回的 maxDensity 是 null，
 *              没有它首帧栅格化一个像素都不画（图例照常出）；官方文档把「最佳值」留给开发者按数据调。
 *   --heat-switch  <25000>     仅热点图：放大到该比例尺（分母）以内就换回原始点符号，缩回去又是热力。
 *              不填按数据自动估（平均点间距在屏幕上约 14px 时切换）。官方同款做法见
 *              visualization/heat-density-data/heatmap「热力图的缩放」。
 *   --after-style <js>  样式落地后执行的符号改写片段，回调参数 ctx = {layer, rec, renderer}。
 *             改颜色 / 线宽 / 大小 / 透明度优先用上面的一等参数；需要更复杂的改动才写片段。
 *             片段在微调参数之后执行，可覆盖它们的效果。写法见 references/quick-edit.md §0
 *   --studio  出【完整工作台】（侧栏+样式面板可自行切换渲染器）。**不加此参数即默认轻量页面**，
 *             只有用户明确说"想自己调 / 想切换样式看看"时才加。
 *             兼容别名：--full；旧的 --light 仍可用但已是默认行为（等同不写）。
 *   --out     输出路径，默认 ./map.html
 *
 * 输出：单个 HTML（数据以 base64 内嵌），双击即可打开，不需要服务器。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 不要用 new URL(import.meta.url).pathname —— 它不解码，路径里带空格会残留 %20
// （例：C:\Program Files\… → /C:/Program%20Files/…），后续 readFileSync 直接 ENOENT。
// 实测：技能装在带空格/中文的目录下时，模板与 vendor 全部找不到。
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.join(HERE, "..", "assets", "studio.html");

// 版本号唯一来源：SKILL.md frontmatter 的 version 字段。
// 不要在脚本里再写一份常量 —— 两份版本号必然漂移。
const VERSION = (() => {
  try {
    const md = fs.readFileSync(path.join(HERE, "..", "SKILL.md"), "utf8");
    const m = md.match(/^version:\s*"?([^"\n]+?)"?\s*$/m);
    return m ? m[1].trim() : "dev";
  } catch (e) {
    return "dev";
  }
})();

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : true;
}

const dataPath = arg("data");
if (!dataPath || dataPath === true) {
  console.error("缺少 --data <数据文件>");
  process.exit(1);
}
if (!fs.existsSync(dataPath)) {
  console.error("数据文件不存在：" + dataPath);
  process.exit(1);
}

const outPath = String(arg("out", "map.html"));
// name 参与解析分支判断（靠扩展名区分 zip / csv / geojson），必须带扩展名；
// title 只用于显示，默认取不含扩展名的文件名 —— 否则图层名会写成「cn.csv」这种样子。
const dataBase = path.basename(dataPath);
const dataStem = path.basename(dataPath, path.extname(dataPath));
const name = String(arg("name", dataBase));
const title = String(arg("name", dataStem));
const fieldsRaw = arg("fields", "");
const style = arg("style", "");
// 默认轻量页面（只留地图）；只有显式 --studio / --full 才出完整工作台。
// 这样即使漏写参数，交付物也落在安全的默认上（用户拿到的是能直接看的地图，不是复杂界面）。
const studio = !!arg("studio", false) || !!arg("full", false);
const light = !studio; // 旧参数 --light 仍然接受，但已是默认行为，不再需要书写
const coerceRaw = arg("coerce", "");

// 符号改写片段（可选）：一个 js 文件，内容在样式落地后执行，ctx = { layer, rec, renderer }。
// 改颜色 / 线宽 / 大小 / 透明度都走这里——直接改默认渲染器会被样式引擎覆盖。
const afterStylePath = arg("after-style", "") === true ? "" : String(arg("after-style", "") || "");

const fields = fieldsRaw && fieldsRaw !== true
  ? String(fieldsRaw).split(",").map((s) => s.trim()).filter(Boolean)
  : [];

// 把「数字存成了文本」的字段强转为数值（DBF 的 C 类型常见）
const coerce = coerceRaw && coerceRaw !== true
  ? String(coerceRaw).split(",").map((s) => s.trim()).filter(Boolean)
  : [];

const buf = fs.readFileSync(dataPath);

// ── 「数据为空」护栏 ─────────────────────────────────────────
// 空文件 / 只有表头 / 无要素，build 照样能出一张页面，但用户打开的是一张白底图：
// 他分不清是数据本身空、还是技能坏了，只会怀疑工具。这类输入一律在写文件之前拒绝。
// 判据按格式取最可靠的那个，不做内容级深解析（深解析在浏览器里，node 端做等于写两遍）。
function die(lines) {
  for (const l of lines) console.error(l);
  process.exit(1);
}

if (buf.length === 0) {
  die([
    "数据文件是空的（0 字节），生成出来只会是一张空白地图，已中止。",
    "  文件：" + dataBase,
    "  确认上传/拷贝是否完整；空文件、占位文件请换真实数据再跑。",
  ]);
}

// Excel 必须先排除：xlsx 就是 zip 容器，会被当成 shapefile 去解包，
// 解出来 0 个图层，页面却照样生成 900KB —— 用户打开是空白地图，只会怀疑数据或工具坏了。
if (/\.(xlsx|xls|xlsm|xlsb)$/i.test(dataPath)) {
  die([
    "Excel 文件不能直接上图，已中止。",
    "  文件：" + dataBase,
    "  先另存为 CSV（UTF-8）再加 --data；表格第一行是表头，且要有经纬度列",
    "    （lat/latitude/纬度 + lon/lng/longitude/经度）。",
    "  多工作表只能导出一张；只有地址没有坐标的，先做地理编码。",
  ]);
}

// CSV 必须自带经纬度列，否则页面能生成、地图全空。表头顺带当作字段白名单复用。
let csvCols = null;
if (/\.(csv|tsv|txt)$/i.test(dataPath)) {
  const text = buf.toString("utf8").replace(/^\uFEFF/, "");
  const head = text.split(/\r?\n/)[0] || "";
  const delim = (head.match(/\t/g) || []).length > (head.match(/,/g) || []).length ? "\t" : ",";
  const cols = head.split(delim).map((s) => s.trim().replace(/^"|"$/g, "")).filter(Boolean);
  csvCols = cols;
  const rows = text.split(/\r?\n/).filter((l) => l.trim().length).length - 1;
  if (rows < 1) {
    die([
      "CSV 只有表头、没有数据行，生成出来只会是一张空白地图，已中止。",
      "  表头（前 12 列）：" + cols.slice(0, 12).join(", ") + (cols.length > 12 ? " …" : ""),
    ]);
  }
  const isLat = (h) => /^(lat|latitude|纬度|y|ycoord)$/i.test(h);
  const isLon = (h) => /^(lon|lng|longitude|经度|x|xcoord)$/i.test(h);
  const hasLat = cols.some(isLat);
  const hasLon = cols.some(isLon);
  if (!hasLat || !hasLon) {
    die([
      "数据里没有经纬度列，生成出来只会是一张空白地图，已中止。",
      "  表头（前 12 列）：" + cols.slice(0, 12).join(", ") + (cols.length > 12 ? " …" : ""),
      "  缺失：" + [!hasLat && "纬度", !hasLon && "经度"].filter(Boolean).join("、") + "列",
      "  可用列名：lat/latitude/纬度/y/ycoord + lon/lng/longitude/经度/x/xcoord",
      "  只有地址文本的表格，先做地理编码再上图，不要直接喂给制图",
    ]);
  }
}

// GeoJSON：解析得动 + 至少一个要素。顺带把 properties 的键当作字段白名单。
let gjFields = null;
let gjGeom = null;
if (/\.(geojson|json)$/i.test(dataPath)) {
  let gj;
  try {
    gj = JSON.parse(buf.toString("utf8").replace(/^\uFEFF/, ""));
  } catch (e) {
    die(["GeoJSON 解析失败（不是合法 JSON），已中止。", "  " + (e && e.message ? e.message : String(e))]);
  }
  const feats = Array.isArray(gj.features) ? gj.features
    : gj.type === "Feature" ? [gj]
    : gj.type === "GeometryCollection" && Array.isArray(gj.geometries) ? gj.geometries : [];
  if (!feats.length) {
    die([
      "GeoJSON 里没有要素（features 为空），生成出来只会是一张空白地图，已中止。",
      "  type=" + (gj.type || "?") + "，检查数据是否被过滤空了。",
    ]);
  }
  const keys = new Set();
  // 扫全部要素而不是只看第一个：异质 GeoJSON 很常见（某些字段只在部分要素上有），
  // 只按第一个要素的键做白名单会把合法字段判成「不存在」。
  for (const f of feats.slice(0, 200000)) {
    for (const k of Object.keys((f && f.properties) || {})) keys.add(k);
  }
  gjFields = [...keys];

  // 几何类型：决定 --style 能不能用（heatmap 只能点、density 只能面、饼图不能线）。
  // 看前 20 个要素、取第一个能认的 —— 异质 GeoJSON 极少，真异质时页面也只能按一种几何渲染。
  for (const f of feats.slice(0, 20)) {
    const t = (f && f.geometry && f.geometry.type) || "";
    if (/Point/i.test(t)) { gjGeom = "point"; break; }
    if (/LineString/i.test(t)) { gjGeom = "polyline"; break; }
    if (/Polygon/i.test(t)) { gjGeom = "polygon"; break; }
  }
}

// KML：没有 <Placemark> 就等于没有要素。KMZ 是 zip 容器，node 端不解包（解包在浏览器里），
// 只能靠 0 字节那道关；所以这里只查 .kml 本体。
if (/\.kml$/i.test(dataPath)) {
  const text = buf.toString("utf8");
  if (!/<Placemark[\s>]/i.test(text)) {
    die([
      "KML 里没有任何 <Placemark> 要素，生成出来只会是一张空白地图，已中止。",
      "  文件：" + dataBase + "（" + (buf.length / 1024).toFixed(1) + " KB）",
      "  纯样式/图层的 KML（<Document> 里只有 Style、Folder）不含要素，不能直接上图。",
    ]);
  }
}

// ── 字段名校验（只对能白名单化的格式）─────────────────────
// 以前 --fields 写错一个字母，build 照样成功、preset 里也照样存了这个名字，
// 页面按不存在的字段算样式 → 静默退回单符号，报错信息一个字都没有。
// 这类「名字写错」的错误恰恰是最常见的，必须在构建期挡住。
// zip（shapefile）/ KML 的字段只能由浏览器解析，node 端拿不到 → 跳过校验并如实说明。
const labelArgRaw = arg("label", "");
const labelField0 = labelArgRaw === true || labelArgRaw == null ? "" : String(labelArgRaw).trim();
const knownFields = csvCols || gjFields || null;
if (knownFields) {
  const lower = new Map(knownFields.map((f) => [String(f).toLowerCase(), f]));
  const avail = "  可用字段：" + knownFields.slice(0, 12).join(", ")
    + (knownFields.length > 12 ? " …（共 " + knownFields.length + " 个）" : "");
  const find = (nm) => {
    if (knownFields.includes(nm)) return { ok: true };
    const ci = lower.get(String(nm).toLowerCase());
    if (ci) return { ok: false, hint: "大小写不一致：" + nm + " → " + ci };
    return { ok: false, hint: null };
  };
  const bad = [];
  for (const f of fields) {
    const r = find(f);
    if (!r.ok) bad.push({ flag: "--fields", name: f, hint: r.hint });
  }
  if (labelField0) {
    const r = find(labelField0);
    if (!r.ok) bad.push({ flag: "--label", name: labelField0, hint: r.hint });
  }
  if (bad.length) {
    die([
      bad.map((b) => b.flag + " 指定的字段不存在：" + b.name + (b.hint ? "（" + b.hint + "）" : "")).join("\n"),
      avail,
      "  字段名区分大小写，直接抄 inspect.mjs 输出的字段名。",
    ]);
  }
  // --coerce 写错只让「数字存成文本」的修正落空，图还能画 → 警告而非中止
  for (const f of coerce) {
    const r = find(f);
    if (!r.ok) {
      console.warn("⚠ --coerce 指定的字段不存在，已忽略：" + f + (r.hint ? "（" + r.hint + "）" : ""));
      console.warn(avail);
    }
  }
} else if (fields.length || coerce.length) {
  // 说清楚「没校验」比让人误以为校验过了强
  console.log("  提示：" + path.extname(dataPath) + " 的字段名在浏览器里才解析，构建期未校验 --fields");
}

const b64 = buf.toString("base64");

const preset = { data: b64, name, title, fields, skillVersion: VERSION };
// 样式 key 白名单（与 references/styles.md 的 --style 表一致）。
// 不校验的话，写错一个字母就是「页面正常打开、但只有默认单符号」，没有任何报错 ——
// 用户会以为是数据问题。
const STYLE_KEYS = [
  "simple", "color", "size", "colorsize", "type", "typesize",
  "predominance", "predominanceSize", "pieChart", "pieChartSize",
  "relationship", "relationshipSize", "ratio", "density", "heatmap"
];
if (style && style !== true) {
  if (!STYLE_KEYS.includes(String(style))) {
    console.warn("⚠ 未知 --style：" + style + "（页面会退回默认单符号）");
    console.warn("  可用值：" + STYLE_KEYS.join(" | "));
  }
  preset.style = String(style);
}

// ── 样式与几何的兼容性 ────────────────────────────────────────
// 与 references/styles.md 的「适用几何」一列一致。这几组不匹配时页面**不会报错**：
// heatmap 用于线/面会画出一张空白图（图例却正常显示「高/低」），
// density / pieChart 用错几何会静默退回单符号 —— 用户只会以为样式没生效。
// 能判几何的格式（CSV 恒为点、GeoJSON 读 geometry）在构建期就拒绝，不留给页面兜。
const GEOM_STYLE = {
  heatmap: ["point"],
  density: ["polygon"],
  pieChart: ["point", "polygon"],
  pieChartSize: ["point", "polygon"]
};
const GEOM_LABEL = { point: "点", polyline: "线", polygon: "面" };
const dataGeom = /\.(csv|tsv|txt)$/i.test(dataPath) ? "point" : gjGeom;
const styleKey = style && style !== true ? String(style) : "";
if (styleKey && GEOM_STYLE[styleKey] && dataGeom && !GEOM_STYLE[styleKey].includes(dataGeom)) {
  die([
    "样式与几何不匹配，已中止：" + styleKey + " 只能用于"
      + GEOM_STYLE[styleKey].map((g) => GEOM_LABEL[g]).join("、")
      + "，当前数据是" + GEOM_LABEL[dataGeom],
    "  该几何可用的样式：" + STYLE_KEYS.filter((k) => !GEOM_STYLE[k] || GEOM_STYLE[k].includes(dataGeom)).join(" | "),
    "  页面端有兜底（退回单符号并提示），这里提前拦是为了直接给出该几何可用的样式",
  ]);
}
if (styleKey && GEOM_STYLE[styleKey] && !dataGeom) {
  // zip / KML 的几何类型在浏览器里才解析 → 如实说明没校验（与 --fields 同口径）
  console.log("  提示：" + path.extname(dataPath) + " 的几何类型在浏览器里才解析，构建期未校验 --style 与几何是否匹配");
}
if (light) preset.light = true;
if (coerce.length) preset.coerce = coerce;
// 图例数值缩写：人口、产值这类七八位数的图例，中文图面上读不动（73,362,191 不如 7,336 万）。
// 单位只有调用方知道（人 / 万元 / 公顷），所以不自动猜，由 --legend-unit 显式指定。
const legendUnit = arg("legend-unit", "");
if (legendUnit && legendUnit !== true) {
  const u = String(legendUnit).toLowerCase();
  if (u === "wan" || u === "yi") preset.legendUnit = u;
  else console.warn("⚠ --legend-unit 只接受 wan 或 yi，已忽略：" + legendUnit);
}

// 热点图密度上限：官方文档把「最佳值」明确留给开发者（数据规模/权重决定），
// 而 smartMapping 返回的渲染器 maxDensity 是 null —— 不设就是一个像素都不画。
// 这里把值写进 preset，页面 heatmap 分支优先用它，否则退回 hmAutoMax 估算。
const heatMax = arg("heat-max", "");
if (heatMax !== "" && heatMax !== true) {
  const v = Number(heatMax);
  if (isFinite(v) && v > 0) preset.heatMax = v;
  else console.warn("⚠ --heat-max 只接受正数，已忽略：" + heatMax);
}

// 热力图放大到多少比例尺时换回原始点（官方 visualization-heatmap-scale 的做法）。
// 不填按数据自动估：平均点间距在屏幕上约 14px 时切换。
const heatSwitch = arg("heat-switch", "");
if (heatSwitch !== "" && heatSwitch !== true) {
  const v = Number(heatSwitch);
  if (isFinite(v) && v > 0) preset.heatSwitch = Math.round(v);
  else console.warn("⚠ --heat-switch 只接受正数（比例尺分母，如 25000），已忽略：" + heatSwitch);
}

// ── 一等微调参数（颜色 / 大小 / 线宽 / 透明度 / 色带 / 标注 / 底图）──────────
// 以前这些只能让调用方手写 --after-style 片段：写法每次不一样，还容易漏改
// classBreakInfos / uniqueValueInfos 里的符号，做出「只变了一半」的图。
// 现在收敛成参数，交给 tweak-runtime.js 统一处理三种渲染器结构。
const NAMED_RAMPS = {
  "yellow-red": ["#FFEE82", "#FFB028", "#EB501E", "#A81212"],
  "red-yellow": ["#A81212", "#EB501E", "#FFB028", "#FFEE82"],
  "blue-red": ["#2C7BB6", "#ABD9E9", "#FDAE61", "#D7191C"],
  "green-red": ["#1A9850", "#D9EF8B", "#FEE08B", "#D73027"],
  "gray-red": ["#E8E8E8", "#FCAE91", "#FB6A4A", "#CB181D"]
};
const strArg = (k) => {
  const v = arg(k, "");
  return v === true || v === undefined || v === null ? "" : String(v).trim();
};
const numArg = (k) => {
  const v = strArg(k);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const hexArg = (v) => {
  let s = String(v || "").trim().replace(/^#/, "");
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16), 255];
};

const tweak = {};

// 主色
const colorRaw = strArg("symbol-color");
if (colorRaw) {
  const c = hexArg(colorRaw);
  if (c) tweak.color = c;
  else console.warn("⚠ --symbol-color 需要 #RRGGBB，已忽略：" + colorRaw);
}

// 大小：单值（12）或范围（6-20）
const sizeRaw = strArg("symbol-size");
if (sizeRaw) {
  const m = /^(\d+(?:\.\d+)?)\s*(?:[-~,]\s*(\d+(?:\.\d+)?))?$/.exec(sizeRaw);
  if (m) {
    if (m[2] != null) {
      const a = Number(m[1]), b = Number(m[2]);
      tweak.size = { min: Math.min(a, b), max: Math.max(a, b) };
    } else {
      const a = Number(m[1]);
      tweak.size = { value: a, min: Math.max(3, Math.round(a * 0.35)), max: a };
    }
  } else {
    console.warn("⚠ --symbol-size 只接受「12」或「6-20」，已忽略：" + sizeRaw);
  }
}

const lineWidth = numArg("line-width");
if (lineWidth != null) {
  if (lineWidth > 0) tweak.lineWidth = lineWidth;
  else console.warn("⚠ --line-width 必须大于 0，已忽略：" + lineWidth);
}

let opacity = numArg("opacity");
if (opacity != null) {
  if (opacity > 1 && opacity <= 100) opacity = opacity / 100;
  if (opacity >= 0 && opacity <= 1) tweak.opacity = opacity;
  else console.warn("⚠ --opacity 取 0~1（或 0~100），已忽略：" + opacity);
}

// 色带：命名色带（yellow-red）或逗号分隔的 #hex 列表
const rampRaw = strArg("ramp");
if (rampRaw) {
  const named = NAMED_RAMPS[rampRaw.toLowerCase()];
  // 命名色带里存的是 "#RRGGBB" 字符串，必须统一转成 [r,g,b,a]；
  // 直接把字符串交给插值会算出 NaN，渲染器拿到的颜色变成白色（图例空白，实测踩过）。
  const rawList = named || rampRaw.split(",");
  const list = rawList.map((x) => hexArg(x));
  if (list && list.length >= 2 && list.every(Boolean)) {
    tweak.ramp = list;
  } else if (named === undefined) {
    console.warn("⚠ --ramp 需要 2 个以上 #RRGGBB，或这些命名色带：" +
      Object.keys(NAMED_RAMPS).join(" | ") + "；已忽略：" + rampRaw);
  }
}

// 标注
const labelField = labelField0;
if (labelField) {
  const labelSizeRaw = numArg("label-size");
  tweak.label = {
    field: labelField,
    size: labelSizeRaw != null ? labelSizeRaw : 10,
    color: hexArg(strArg("label-color")) || [40, 50, 65, 255]
  };
  const labelWhere = strArg("label-where");
  if (labelWhere) tweak.label.where = labelWhere;
}

// 底图：友好名 → 模板里的 BM_REG key
// 写法有三种，都要认：短名（img）、全名（imagery）、全名/短名 + 坐标系后缀（imagery4490 / img4490）。
// 早先只登记了 img4490 这类短名组合，而帮助文本正是拿 imagery4490 当例子 —— 照着文档写反而被忽略，
// 页面悄悄用了默认矢量底图。改成「词根 + 可选后缀」解析，避免别名表继续手工配对。
const BM_BASE = {
  vector: "vec", vec: "vec", 矢量: "vec",
  imagery: "img", img: "img", 影像: "img",
  terrain: "ter", ter: "ter", 地形: "ter"
};
function resolveBasemap(raw) {
  const s = String(raw).trim().toLowerCase();
  if (s === "none") return "none";
  const m = /^([a-z\u4e00-\u9fa5]+?)(3857|4490)?$/.exec(s);
  if (!m) return null;
  const pre = BM_BASE[m[1]];
  if (!pre) return null;
  // 不带后缀或写 3857 都按墨卡托（模板的默认底图），只有显式 4490 才切坐标系
  return m[2] === "4490" ? pre + "4490" : pre + "3857";
}
const bmRaw = strArg("basemap");
if (bmRaw) {
  const key = resolveBasemap(bmRaw);
  if (key) preset.basemap = key;
  else console.warn("⚠ --basemap 只接受 vector / imagery / terrain（可加 4490 后缀，如 imagery4490 / img4490），已忽略：" + bmRaw);
}

let html = fs.readFileSync(TEMPLATE, "utf8");

// 模板里的 ./vendor/*.js 是相对路径，只有模板留在 assets/ 下才解析得到。
// 生成物落在任意目录（甚至被静态服务器托管）时必然 404 → shpjs 未加载 → 数据解析失败。
// 这里统一把 vendor 脚本内联进 HTML，保证单文件可移植。
function inlineVendor(html) {
  const dir = path.join(HERE, "..", "assets", "vendor");
  return html.replace(/<script\s+src="\.\/vendor\/([^"]+\.js)"\s*><\/script>/g, (m, file) => {
    // 样式缩略图（vendor/thumbs.js）是 280KB 的 data URI 表，只有完整工作台的样式面板才用得上，
    // 轻量页整段丢掉，别白背着。
    if (light && file === "thumbs.js") return "";
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) {
      console.warn("⚠ 找不到 vendor 脚本，跳过内联：" + file);
      return m;
    }
    const code = fs.readFileSync(p, "utf8").replace(/<\/script/gi, "<\\/script");
    console.log("  内联 vendor：" + file + "（" + (Buffer.byteLength(code) / 1024).toFixed(0) + " KB）");
    return "<script>\n/* inlined " + file + " */\n" + code + "\n</script>";
  });
}
html = inlineVendor(html);

// favicon 现在是模板里直接写死的 data: URI（包里不再有 png，平台只收文本），下面这段是兜底：
// 万一有人把图标改回 <link rel="icon" href="./xxx.png">，仍然会在构建时内联成 data: URI，
// 免得生成物落在别处时相对路径 404、标签页变成空白图标。已是 data: 的直接跳过。
// CSP 侧无风险：img-src 白名单本就含 data:。
function inlineFavicon(html) {
  const dir = path.join(HERE, "..", "assets");
  const re = /<link\b[^>]*\brel="(?:shortcut )?icon"[^>]*>/gi;
  return html.replace(re, (tag) => {
    const hrefM = tag.match(/href="([^"]+)"/);
    if (!hrefM) return tag;
    const href = hrefM[1];
    if (/^data:|^https?:/i.test(href)) return tag; // 已是内联或外链，不动
    const file = href.replace(/^\.\//, "").split("?")[0];
    const p = path.join(dir, file);
    if (!fs.existsSync(p)) {
      console.warn("⚠ 找不到 favicon 文件，标签页图标可能为空：" + file);
      return tag;
    }
    const b = fs.readFileSync(p);
    const mime = file.endsWith(".svg") ? "image/svg+xml"
      : file.endsWith(".ico") ? "image/x-icon" : "image/png";
    const dataUri = "data:" + mime + ";base64," + b.toString("base64");
    console.log("  内联 favicon：" + file + "（" + (b.length / 1024).toFixed(1) + " KB）");
    return tag.replace(href, dataUri);
  });
}
html = inlineFavicon(html);

// 样式卡片缩略图不再是外部图片：原图在构建期压成 WebP data URI，存进 vendor/thumbs.js
// （纯文本），随 vendor 一起内联 —— 生成物依旧是单文件，也不用再往输出目录同步图片。
// 这么做是因为技能平台拒收二进制文件，包内不能出现 png/jpg。

// 符号改写片段：样式引擎（smartMapping）会在数据就绪后整体替换 layer.renderer，
// 所以颜色 / 线宽 / 大小这类改动不能改默认渲染器，必须挂到 afterStyle 钩子上，等样式落地再执行。
// 注入的脚本比页面代码先跑，所以往 window.__SM_AFTER_STYLE 里塞函数即可，页面会接管这个数组。
let afterStyleJs = "";
if (afterStylePath) {
  const p = path.resolve(String(afterStylePath));
  if (!fs.existsSync(p)) {
    console.error("--after-style 文件不存在：" + p);
    process.exit(1);
  }
  const code = fs.readFileSync(p, "utf8").replace(/<\/script/gi, "<\\/script");
  afterStyleJs = "<script>/* afterStyle: " + path.basename(p) + " */\n(function () {\n"
    + "  var q = (window.__SM_AFTER_STYLE = window.__SM_AFTER_STYLE || []);\n"
    + "  q.push(function (ctx) {\n" + code + "\n  });\n})();\n</script>\n";
  console.log("  挂载 afterStyle 片段：" + path.basename(p) + "（" + (Buffer.byteLength(code) / 1024).toFixed(1) + " KB）");
}

// 一等微调参数 → 注入 tweak-runtime.js。顺序上先于 --after-style，
// 这样调用方手写的片段跑在最后，可以覆盖参数产生的效果。
let tweakJs = "";
if (Object.keys(tweak).length) {
  const rtPath = path.join(HERE, "tweak-runtime.js");
  if (!fs.existsSync(rtPath)) {
    console.error("缺少 scripts/tweak-runtime.js，微调参数无法生效");
    process.exit(1);
  }
  const rt = fs.readFileSync(rtPath, "utf8").replace(/<\/script/gi, "<\\/script");
  tweakJs = "<script>/* tweak: 一等微调参数 */\n(function () {\n"
    + "  var CFG = " + JSON.stringify(tweak) + ";\n"
    + rt
    + "\n  var q = (window.__SM_AFTER_STYLE = window.__SM_AFTER_STYLE || []);\n"
    + "  q.push(function (ctx) { tweakRenderer(ctx, CFG); });\n})();\n</script>\n";
}

const inject = tweakJs + afterStyleJs + `<script>window.__PRESET = ${JSON.stringify(preset)};</script>\n</head>`;
html = html.replace("</head>", inject);

fs.writeFileSync(outPath, html);
const sizeMB = (Buffer.byteLength(html) / 1024 / 1024).toFixed(2);
const dataSize = buf.length < 1024 ? buf.length + " B" : (buf.length / 1024).toFixed(0) + " KB";
console.log("已生成（skill v" + VERSION + "）：" + path.resolve(outPath));
console.log("  图层名：" + title);
console.log("  数据：" + dataSize + " → 内嵌 base64 后页面共 " + sizeMB + " MB");
console.log("  预选字段：" + (fields.length ? fields.join(", ") : "无"));
console.log("  预设样式：" + (preset.style || "无（默认单符号）"));
if (coerce.length) console.log("  强制转数值：" + coerce.join(", "));
const tweakBits = [];
if (tweak.color) tweakBits.push("主色 #" + tweak.color.slice(0, 3).map((n) => n.toString(16).padStart(2, "0")).join(""));
if (tweak.size) tweakBits.push("大小 " + (tweak.size.value != null ? tweak.size.value : tweak.size.min + "-" + tweak.size.max));
if (tweak.lineWidth) tweakBits.push("线宽 " + tweak.lineWidth);
if (tweak.opacity != null) tweakBits.push("透明度 " + tweak.opacity);
if (tweak.ramp) tweakBits.push("色带 " + tweak.ramp.length + " 档");
if (tweak.label) tweakBits.push("标注 " + tweak.label.field);
if (preset.basemap) tweakBits.push("底图 " + preset.basemap);
if (tweakBits.length) console.log("  微调：" + tweakBits.join(" · "));
console.log("  模式：" + (light ? "轻量页面（默认，只留地图）" : "完整工作台（--studio）"));
console.log("");
if (light) {
  console.log("提示：用户若明确要「自己切换渲染器 / 调参数再看」，改用 --studio 重新生成完整工作台。");
}
console.log("⚠ 本页依赖 GeoScene JS API，直接交给面板托管会被 CSP 拦（t9n / 门户底图全废）。");
console.log("  下一步：node scripts/serve.mjs \"" + path.resolve(outPath) + "\"");
console.log("  抓 serve 打印的「打开：」行（含实际端口，别假设 8777），把 URL 交给 present_files 打开。");
